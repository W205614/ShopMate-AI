<script setup lang="ts">
import { useCommerceMode } from "../../services/commerceMode";
const { production, loaded } = useCommerceMode();
import { defaultWarehouseId } from "../../../../shared/domain/warehouses";
import { computed, ref, watch, onUnmounted } from "vue";
import { RouterLink } from "vue-router";
import { useShop } from "../../stores/shop";
import { money, orderLabels, dateTime } from "../../domain/types";
import type { Order } from "../../domain/types";
import { request } from "../../services/repository";
import { waitAge } from "./useAdminList";
interface Dashboard {
  orders: number | null;
  activeProducts: number;
  income: string | null;
  refund: string | null;
  purchase: string | null;
  net: string | null;
  queues: Record<
    "paid" | "requested" | "waiting",
    {
      total: number;
      oldest: string | null;
      overdue: number;
      soon: number;
    } | null
  >;
  trend: { label: string; total: string }[];
  ranking: {
    id?: string;
    productId?: string;
    name: string;
    images?: string[];
    count?: number;
    quantity?: number;
  }[];
  lowStock: {
    warehouseId?: string;
    warehouseName?: string;
    productId: string;
    name: string;
    skuId: string;
    skuName: string;
    stock: number;
    available: number;
  }[];
  recentOrders: Order[];
}
const shop = useShop(),
  data = ref<Dashboard>(),
  error = ref("");
let sequence = 0;
async function load() {
  const current = ++sequence,
    actor = shop.adminSession?.id;
  try {
    const result = await request<Dashboard>("/api/admin/dashboard");
    if (current !== sequence || actor !== shop.adminSession?.id) return;
    data.value = result;
    error.value = "";
  } catch (cause) {
    if (current === sequence)
      error.value = cause instanceof Error ? cause.message : "读取经营汇总失败";
  }
}
watch(
  () => shop.db.revision,
  () => {
    void load();
  },
  { immediate: true },
);
watch(
  [
    () => shop.adminSession?.id,
    () => shop.adminSession?.permissions?.join(","),
  ],
  () => {
    sequence++;
    data.value = undefined;
    error.value = "";
    void load();
  },
  { flush: "sync" },
);
const refreshTimer = window.setInterval(() => {
  if (document.visibilityState === "visible" && shop.adminSession) void load();
}, 30_000);
onUnmounted(() => {
  window.clearInterval(refreshTimer);
  sequence++;
});
const permitted = (permission: string) =>
  shop.adminSession?.permissions?.includes(permission);
const income = computed(() => BigInt(data.value?.income ?? "0")),
  refund = computed(() => BigInt(data.value?.refund ?? "0"));
const lowStock = computed(() => data.value?.lowStock ?? []);
const branchStock = computed(() =>
  lowStock.value.find(
    (row) => row.warehouseId && row.warehouseId !== defaultWarehouseId,
  ),
);
const tasks = computed(() =>
  [
    {
      name: "待发货订单",
      queue: data.value?.queues.paid,
      link: "/admin/orders?status=paid&wait=all",
      permission: "warehouse",
    },
    {
      name: "待审核售后",
      queue: data.value?.queues.requested,
      link: "/admin/after-sales?status=requested&wait=all",
      permission: "support",
    },
    {
      name: "等待人工接入",
      queue: data.value?.queues.waiting,
      link: "/admin/support?status=waiting&wait=all",
      permission: "support",
    },
  ].filter((task) => permitted(task.permission)),
);
const trend = computed(() =>
  (data.value?.trend ?? []).map((row) => ({
    label: row.label,
    total: BigInt(row.total),
  })),
);
const max = computed(() =>
  trend.value.reduce(
    (value, row) => (row.total > value ? row.total : value),
    0n,
  ),
);
const chartY = (total: bigint) =>
  180 - Number((total * 150000n) / (max.value || 1n)) / 1000;
const points = computed(() =>
  trend.value
    .map((row, index) => `${20 + index * 100},${chartY(row.total)}`)
    .join(" "),
);
const ranking = computed(() =>
  (data.value?.ranking ?? []).map((row) => ({
    ...row,
    id: row.id ?? row.productId ?? row.name,
    images: row.images ?? [],
    count: row.count ?? row.quantity ?? 0,
  })),
);
</script>
<template>
  <el-alert
    v-if="error"
    :title="error"
    type="error"
    :closable="false"
  /><el-button v-if="error" @click="load">重新读取</el-button>
  <div class="admin-page-head">
    <div>
      <h1>经营概览</h1>
      <p>掌握生意进展，把每一笔订单照顾好。</p>
    </div>
    <el-tag v-if="loaded" effect="plain">{{
      production ? "生产流水汇总" : "模拟交易实时数据"
    }}</el-tag>
  </div>
  <div class="admin-kpis">
    <div v-if="permitted('finance')" class="admin-kpi">
      <div class="admin-kpi-label">
        {{
          !loaded ? "累计收款" : production ? "累计渠道收款" : "累计模拟收款"
        }}
      </div>
      <div class="admin-kpi-value">{{ money(income) }}</div>
      <span class="admin-kpi-note">来自支付流水，不含未付款订单</span>
    </div>
    <div class="admin-kpi">
      <div class="admin-kpi-label">全部订单</div>
      <div class="admin-kpi-value">
        {{ data?.orders ?? "—" }}<small> 笔</small>
      </div>
      <span class="admin-kpi-note">包含取消与已退款订单</span>
    </div>
    <div v-if="permitted('finance')" class="admin-kpi">
      <div class="admin-kpi-label">累计退款</div>
      <div class="admin-kpi-value">{{ money(refund) }}</div>
      <span class="admin-kpi-note">{{
        !loaded
          ? "已完成的退款"
          : production
            ? "渠道已确认的退款"
            : "已完成的模拟退款"
      }}</span>
    </div>
    <div class="admin-kpi">
      <div class="admin-kpi-label">在售商品</div>
      <div class="admin-kpi-value">
        {{ data?.activeProducts ?? "—" }}<small> 件</small>
      </div>
      <span
        class="admin-kpi-note"
        v-if="permitted('warehouse') || permitted('catalog')"
        >{{ lowStock.length
        }}{{ lowStock.length === 100 ? "+" : "" }} 条低库存提醒 · 可售 ≤ 5
        件</span
      >
    </div>
  </div>
  <p v-if="permitted('finance') && data" class="admin-note">
    净收支 {{ money(BigInt(data.net ?? "0")) }}，采购支出
    {{ money(BigInt(data.purchase ?? "0")) }}；净收支不代表利润。
  </p>
  <div class="admin-two-column">
    <section v-if="permitted('finance')" class="admin-panel">
      <div class="admin-panel-head">
        <h2>近七日收款趋势</h2>
        <span class="admin-note">单位：元 · 支付流水原额，退款另计</span>
      </div>
      <svg
        class="admin-chart"
        viewBox="0 0 640 210"
        role="img"
        :aria-label="
          '近七日收款：' +
          trend.map((t) => t.label + ' ' + money(t.total)).join('，')
        "
      >
        <path d="M20 180 H620" stroke="#e9edf4" />
        <polyline
          :points="points"
          fill="none"
          stroke="#1a4be0"
          stroke-width="3"
        />
        <circle
          v-for="(t, i) in trend"
          :key="i"
          :cx="20 + i * 100"
          :cy="chartY(t.total)"
          r="4"
          fill="#1a4be0"
        />
        <text x="20" y="15" fill="#7b8492" font-size="12">
          峰值 {{ money(max) }}
        </text>
      </svg>
      <div class="admin-chart-labels">
        <span v-for="t in trend" :key="t.label"
          >{{ t.label }}<br />{{ money(t.total) }}</span
        >
      </div>
    </section>
    <section class="admin-panel">
      <div class="admin-panel-head">
        <h2>需要你处理</h2>
        <span class="admin-note">实时待办</span>
      </div>
      <div v-for="task in tasks" :key="task.name">
        <RouterLink class="admin-task-row" :to="task.link">
          <span
            >{{ task.name }} ↗
            <small v-if="task.queue?.total" class="admin-note">
              · 最长等待 {{ waitAge(task.queue.oldest) }} · 超时
              {{ task.queue.overdue }}
            </small>
          </span>
          <strong>{{ task.queue?.total ?? 0 }}</strong>
        </RouterLink>
        <div v-if="task.queue?.total" class="button-row">
          <RouterLink
            v-if="task.queue.soon"
            :to="task.link.replace('wait=all', 'wait=soon')"
            class="text-link"
          >
            即将超时 {{ task.queue.soon }}
          </RouterLink>
          <RouterLink
            v-if="task.queue.overdue"
            :to="task.link.replace('wait=all', 'wait=overdue')"
            class="text-link"
          >
            已超时 {{ task.queue.overdue }}
          </RouterLink>
        </div>
      </div>
    </section>
  </div>
  <div class="admin-two-column">
    <section
      v-if="
        permitted('warehouse') || permitted('support') || permitted('finance')
      "
      class="admin-panel"
    >
      <div class="admin-panel-head">
        <h2>最近订单</h2>
        <RouterLink class="admin-text-button" to="/admin/orders"
          >查看全部 ↗</RouterLink
        >
      </div>
      <el-table :data="data?.recentOrders ?? []" empty-text="暂无订单"
        ><el-table-column label="订单号" min-width="140"
          ><template #default="{ row }"
            ><RouterLink
              :to="{ path: '/admin/orders', query: { detail: row.id } }"
              >{{ row.id }}</RouterLink
            ></template
          ></el-table-column
        ><el-table-column label="下单时间" min-width="155"
          ><template #default="{ row }">{{
            dateTime(row.createdAt)
          }}</template></el-table-column
        ><el-table-column label="订单金额" min-width="100"
          ><template #default="{ row }">{{
            money(row.total)
          }}</template></el-table-column
        ><el-table-column label="状态" width="95"
          ><template #default="{ row }"
            ><el-tag size="small" effect="plain">{{
              orderLabels[row.status as keyof typeof orderLabels]
            }}</el-tag></template
          ></el-table-column
        ></el-table
      >
    </section>
    <section class="admin-panel">
      <div class="admin-panel-head">
        <h2>热销商品</h2>
        <span class="admin-note">已支付件数，扣除实际退款数量</span>
      </div>
      <el-empty
        v-if="!ranking.length"
        description="暂无已支付且未退款的销量"
        :image-size="65"
      />
      <div class="admin-rank" v-for="p in ranking" :key="p.id">
        <img :src="p.images[0]" :alt="p.name" />
        <div>
          {{ p.name
          }}<small
            >{{ p.count }} 件
            <div class="admin-bar">
              <span
                :style="{
                  width:
                    (p.count / Math.max(ranking[0]?.count || 1, 1)) * 100 + '%',
                }"
              ></span></div
          ></small>
        </div>
      </div>
    </section>
  </div>
  <section
    v-if="permitted('warehouse') || permitted('catalog')"
    class="admin-panel"
  >
    <div class="admin-panel-head">
      <h2>低库存提醒</h2>
      <RouterLink
        v-if="permitted('warehouse') && branchStock"
        class="admin-text-button"
        :to="{
          path: '/admin/warehouses',
          query: { warehouseId: branchStock.warehouseId },
        }"
        >查看分仓库存 ↗</RouterLink
      >
      <RouterLink
        v-else-if="permitted('warehouse') && lowStock.length"
        class="admin-text-button"
        to="/admin/inventory?low=1"
        >前往补货 ↗</RouterLink
      >
    </div>
    <el-table :data="lowStock" empty-text="库存充足"
      ><el-table-column
        v-if="permitted('warehouse')"
        prop="warehouseName"
        label="仓库"
        min-width="105"
      />
      <el-table-column
        prop="name"
        label="商品"
        min-width="140"
      /><el-table-column
        prop="skuName"
        label="规格"
        min-width="120"
      /><el-table-column
        prop="stock"
        label="实物库存"
        min-width="100"
      /><el-table-column
        prop="available"
        label="可售库存"
        min-width="120"
        sortable
      /><el-table-column
        v-if="permitted('warehouse')"
        label="操作"
        min-width="110"
        ><template #default="{ row }"
          ><RouterLink
            v-if="row.warehouseId === defaultWarehouseId"
            :to="{
              path: '/admin/inventory',
              query: { tab: 'stock', q: row.skuId },
            }"
            >核对并补货</RouterLink
          >
          <RouterLink
            v-else
            :to="{
              path: '/admin/warehouses',
              query: { warehouseId: row.warehouseId, skuId: row.skuId },
            }"
            >核对分仓库存</RouterLink
          >
        </template></el-table-column
      ></el-table
    >
  </section>
</template>
