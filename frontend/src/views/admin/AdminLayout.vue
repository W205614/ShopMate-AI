<script setup lang="ts">
import { computed, ref, getCurrentInstance } from "vue";
import ElementPlus from "element-plus";
import zhCn from "element-plus/es/locale/lang/zh-cn";
import {
  LayoutDashboard,
  Package,
  Shapes,
  Boxes,
  ShoppingBag,
  RotateCcw,
  Receipt,
  Ticket,
  Star,
  MessagesSquare,
  BookOpen,
  Settings2,
  Warehouse,
  BriefcaseBusiness,
  Plug,
  Menu,
} from "lucide-vue-next";
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";
import "element-plus/dist/index.css";
import "../../styles/admin.css";
import { useShop } from "../../stores/shop";
import { canOpenAdminPath } from "../../router";
import { useCommerceMode } from "../../services/commerceMode";
const shop = useShop(),
  route = useRoute(),
  router = useRouter();
getCurrentInstance()!.appContext.app.use(ElementPlus, { locale: zhCn });
const expanded = ref(false);
const { mode, error: modeError, retry } = useCommerceMode();
const navigation = [
  {
    name: "",
    links: [
      ["/admin", "经营概览", LayoutDashboard],
      ["/admin/operations", "经营工作台", BriefcaseBusiness],
    ],
  },
  {
    name: "商品运营",
    links: [
      ["/admin/products", "商品管理", Package],
      ["/admin/categories", "分类管理", Shapes],
      ["/admin/coupons", "优惠券管理", Ticket],
      ["/admin/reviews", "评价管理", Star],
    ],
  },
  {
    name: "交易管理",
    links: [
      ["/admin/orders", "订单管理", ShoppingBag],
      ["/admin/after-sales", "售后管理", RotateCcw],
      ["/admin/finance", "收支流水", Receipt],
    ],
  },
  {
    name: "仓储履约",
    links: [
      ["/admin/inventory", "库存管理", Boxes],
      ["/admin/warehouses", "多仓履约", Warehouse],
    ],
  },
  {
    name: "智能客服",
    links: [
      ["/admin/support", "客服工作台", MessagesSquare],
      ["/admin/knowledge", "客服知识库", BookOpen],
    ],
  },
  {
    name: "系统管理",
    links: [
      ["/admin/settings", "商城设置", Settings2],
      ["/admin/production", "生产接入", Plug],
    ],
  },
] as const;
const groups = computed(() =>
  navigation
    .map(({ name, links }) => ({
      name,
      links: links.filter(([path]) =>
        canOpenAdminPath(path, shop.adminSession?.permissions ?? []),
      ),
    }))
    .filter((group) => group.links.length),
);
async function logout() {
  await shop.logout("admin");
  await router.push("/admin/login");
}
</script>
<template>
  <div class="admin-app" data-ui @keydown.esc="expanded = false">
    <button
      v-if="expanded"
      class="admin-nav-scrim"
      aria-label="关闭导航"
      @click="expanded = false"
    />
    <aside class="admin-sidebar" :class="{ expanded }">
      <RouterLink class="admin-brand" to="/admin"
        >ShopMate<span>运营管理台</span></RouterLink
      >
      <nav id="admin-navigation" aria-label="管理导航">
        <template v-for="group in groups" :key="group.name">
          <span v-if="group.name" class="admin-nav-group">{{
            group.name
          }}</span>
          <RouterLink
            v-for="[path, label, icon] in group.links"
            :key="path"
            :to="path"
            :class="{ selected: route.path === path }"
            @click="expanded = false"
            ><component :is="icon" :size="17" aria-hidden="true" /><span>{{
              label
            }}</span></RouterLink
          >
        </template>
      </nav>
      <div class="admin-sidebar-bottom">
        <RouterLink to="/">前往商城 ↗</RouterLink>
        <p>
          {{
            mode === "production"
              ? "单店生产版"
              : mode === "demo"
                ? "业务体验版"
                : "单店管理"
          }}
          · 数据由服务端保存
        </p>
      </div>
    </aside>
    <div class="admin-workspace">
      <header class="admin-topbar">
        <div>
          <button
            class="admin-mobile-toggle"
            aria-label="切换导航"
            aria-controls="admin-navigation"
            :aria-expanded="expanded"
            @click="expanded = !expanded"
          >
            <Menu :size="20" /></button
          ><span>工作空间 /</span><b>{{ route.meta.title }}</b>
        </div>
        <div>
          <span class="admin-demo-dot">{{
            mode === "production"
              ? "生产环境"
              : mode === "demo"
                ? "演示环境"
                : "环境状态待核对"
          }}</span
          ><span>{{ shop.adminSession?.name }}</span
          ><button class="admin-text-button" @click="logout">退出</button>
        </div>
      </header>
      <main class="admin-main">
        <el-alert
          v-if="modeError"
          type="error"
          :closable="false"
          title="商城运行模式读取失败"
        >
          {{ modeError }}
          <el-button link type="primary" @click="retry()"
            >重新读取模式</el-button
          >
        </el-alert>
        <RouterView />
      </main>
      <footer class="admin-foot">
        ShopMate-AI · 单店自营
        <span>{{
          mode === "production"
            ? "渠道结果以验签通知与主动查询为准"
            : mode === "demo"
              ? "交易、物流和退款均为模拟"
              : "请核对当前运行配置"
        }}</span>
      </footer>
    </div>
  </div>
</template>
