<script setup lang="ts">
import { useCommerceMode } from "../../services/commerceMode";
const { production, loaded } = useCommerceMode();
import { computed, reactive, ref, watch } from "vue";
import { useShop } from "../../stores/shop";
import { api, refreshState } from "../../services/api";
import type { Settings } from "../../domain/types";
import {
  defaultTaskWaitMinutes,
  type TaskWaitKey,
} from "../../../../shared/domain/operations";
import { useAdminAction } from "./useAdmin";
const shop = useShop(),
  { busy, pending, run } = useAdminAction(),
  baseline = ref({ ...shop.db.settings }),
  baselineRevision = ref(shop.db.revision),
  form = reactive({ ...shop.db.settings });
const queueSettings = [
  ["shipWaitMinutes", "待发货"],
  ["reviewWaitMinutes", "待审核售后"],
  ["supportWaitMinutes", "等待人工接入"],
] as const;
const keys = [
  "name",
  "slogan",
  "notice",
  ...queueSettings.map(([key]) => key),
] as const;
function setTaskWait(key: TaskWaitKey, value?: number) {
  form[key] = value ?? defaultTaskWaitMinutes[key];
}
const dirty = computed(() =>
  keys.some((key) => form[key] !== baseline.value[key]),
);
const conflict = computed(
  () =>
    shop.db.revision >= baselineRevision.value &&
    keys.some((key) => shop.db.settings[key] !== baseline.value[key]),
);
function loadLatest(
  settings: Settings = shop.db.settings,
  revision = shop.db.revision,
) {
  baseline.value = { ...settings };
  baselineRevision.value = revision;
  Object.assign(form, baseline.value);
  for (const [key] of queueSettings) form[key] = settings[key];
}
async function reloadLatest() {
  await run(async () => {
    const value = await refreshState("admin");
    if (!value.sessions.admin) throw Error("登录已失效，请重新登录");
    loadLatest(value.db.settings, value.db.revision);
  }, "已加载最新设置，请重新编辑");
}
watch(
  () => shop.db.settings,
  () => {
    if (!dirty.value && shop.db.revision >= baselineRevision.value)
      loadLatest();
  },
);
async function save() {
  if (!form.name.trim() || !form.slogan.trim())
    return void run(async () => {
      throw Error("请填写商城名称和标语");
    });
  await run(async () => {
    const value = await api.saveSettings(
      { ...form, version: baseline.value.version ?? 1 },
      { ...baseline.value },
    );
    loadLatest(value.settings, value.revision);
  }, "商城信息已保存");
}
</script>
<template>
  <div class="admin-page-head">
    <div>
      <h1>商城设置</h1>
      <p>维护店铺信息、服务提醒和运营时限。</p>
    </div>
    <el-tag effect="plain">数据版本 {{ shop.db.version }}</el-tag>
  </div>
  <section class="admin-panel admin-settings-panel">
    <h2>商城基础信息</h2>
    <el-alert
      v-if="dirty && conflict"
      title="其他页面已更新设置，本地草稿已保留。请加载最新设置后重新编辑。"
      type="warning"
      :closable="false"
      show-icon
      role="alert"
    />
    <p v-if="dirty" class="admin-note">有尚未保存的修改。</p>
    <el-form
      class="admin-settings-form"
      label-position="top"
      @submit.prevent="save"
      ><el-form-item label="商城名称" required
        ><el-input
          v-model="form.name"
          maxlength="40"
          :disabled="busy" /></el-form-item
      ><el-form-item label="品牌标语" required
        ><el-input
          v-model="form.slogan"
          maxlength="80"
          :disabled="busy" /></el-form-item
      ><el-form-item label="商城公告"
        ><el-input
          v-model="form.notice"
          type="textarea"
          :rows="3"
          :disabled="busy"
          maxlength="200"
      /></el-form-item>
      <h3>待办提醒时限</h3>
      <el-form-item
        v-for="[key, label] in queueSettings"
        :key="key"
        :label="`${label}（分钟）`"
      >
        <el-input-number
          :model-value="form[key] ?? defaultTaskWaitMinutes[key]"
          :aria-label="`${label}（分钟）`"
          :min="1"
          :max="43200"
          :precision="0"
          :disabled="busy"
          @update:model-value="setTaskWait(key, $event)"
        />
      </el-form-item>
      <el-button
        type="primary"
        :loading="pending"
        :disabled="busy"
        @click="save"
        >保存信息</el-button
      ><el-button
        :disabled="busy || (!dirty && !conflict)"
        @click="reloadLatest"
        >加载最新设置</el-button
      ></el-form
    >
  </section>
  <section class="admin-panel admin-settings-panel">
    <h2>运行说明</h2>
    <dl class="admin-detail-list">
      <dt>数据保存</dt>
      <dd>
        账号、商品、订单、库存和客服数据保存在服务端 SQLite
        数据库，刷新或重建容器后保留。
      </dd>
      <dt>账号边界</dt>
      <dd>
        用户与管理员使用独立服务端会话，接口验证身份、角色和数据归属。管理员不开放公开注册。
      </dd>
      <dt>交易流程</dt>
      <dd>
        {{
          !loaded
            ? "正在核对商城运行模式。"
            : production
              ? "支付、退款与物流接入状态请前往生产接入页面核对。采购支出为人工记账，不会自动转账。"
              : "付款、退款、物流和采购支出均为模拟操作，不产生真实扣款或物流运单。"
        }}
      </dd>
      <dt>客服能力</dt>
      <dd>
        AI
        开启时支持多轮咨询、知识来源及待确认操作；关闭时提供规则回复。人工回复可在另一商城标签页查看。
      </dd>
      <dt>设备范围</dt>
      <dd>同一服务端支持跨浏览器访问，需各自登录。页面定期同步服务端数据。</dd>
    </dl>
  </section>
</template>
