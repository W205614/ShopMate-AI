<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Search,
  Sparkles,
  MessageCircle,
} from "lucide-vue-next";
import { useShop } from "../../stores/shop";
import {
  catalogueCategories,
  PAGE_SIZE,
  productPrice,
} from "../../domain/catalogue";
import { money, type Product } from "../../domain/types";
import { request } from "../../services/repository";
import { prepareGuide } from "../../services/support";
import { useCommerceMode } from "../../services/commerceMode";

const shop = useShop(),
  router = useRouter();
const { mode } = useCommerceMode();
const notice = computed(() => {
  const original = shop.db.settings.notice;
  return original === "业务体验版 · 商品、交易与客服回复均为模拟"
    ? mode.value === "demo"
      ? "业务体验版 · 支付、物流与退款均为模拟"
      : ""
    : original;
});
const aiEnabled = ref<boolean | null>(null),
  need = ref("");
const categoryId = ref(""),
  featuredIndex = ref(0);
const categories = computed(() =>
  catalogueCategories(shop.db.categories, shop.db.products),
);
const selected = computed(() =>
  categories.value.find((c) => c.id === categoryId.value),
);
const featured = computed(() =>
  shop.db.products
    .filter((p) => p.active && p.featured && p.skus.some((s) => s.stock > 0))
    .slice(0, 4),
);
const spotlight = computed(
  () => featured.value[featuredIndex.value] ?? featured.value[0],
);
const preview = ref<{ items: Product[]; total: number }>();
const error = ref(""),
  reload = ref(0);
const catalogue = computed(() => ({
  path: "/products",
  query: { category: selected.value?.id },
}));

watch(
  [() => selected.value?.id, () => shop.db.revision, reload],
  async ([category], _, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    preview.value = undefined;
    error.value = "";
    const query = new window.URLSearchParams({
      role: "user",
      pageSize: String(PAGE_SIZE),
      sort: "featured",
    });
    if (category) query.set("category", category);
    try {
      const result = await request<{ items: Product[]; total: number }>(
        `/api/collections/products?${query}`,
      );
      if (current) preview.value = result;
    } catch (cause) {
      if (current)
        error.value = cause instanceof Error ? cause.message : "商品读取失败";
    }
  },
  { immediate: true },
);

onMounted(async () => {
  try {
    aiEnabled.value = (
      await request<{ aiEnabled: boolean }>("/api/support/config")
    ).aiEnabled;
  } catch {
    // Keep the public catalogue available when the support service is unavailable.
    aiEnabled.value = null;
  }
});

function explore() {
  const q = need.value.trim();
  if (aiEnabled.value) {
    void router.push({
      path: "/support",
      query: { guide: prepareGuide(shop.userId, q) },
    });
  } else {
    void router.push({ path: "/products", query: { q: q || undefined } });
  }
}
</script>

<template>
  <div class="home">
    <section class="shopping-guide" :class="{ 'without-photo': !spotlight }">
      <div class="guide-copy">
        <div class="guide-label">
          <Sparkles v-if="aiEnabled" :size="18" />
          <Search v-else :size="18" />
          {{ aiEnabled ? "AI 智能导购" : "好物搜索" }}
        </div>
        <h1>
          {{ shop.db.settings.slogan.replace(/。$/, "") || "找到适合你的好物" }}
        </h1>
        <p>
          {{
            aiEnabled
              ? "告诉我用途、预算和收货省份，帮你比较有货、可配送的规格。"
              : "从商品名称、材质或规格开始，找到适合你的那一款。"
          }}
        </p>
        <form class="guide-form" @submit.prevent="explore">
          <label class="sr-only" for="need">{{
            aiEnabled ? "你的购物需求" : "输入选购关键词"
          }}</label>
          <input
            id="need"
            v-model="need"
            :maxlength="aiEnabled ? 1000 : 100"
            :placeholder="aiEnabled ? '500 元内通勤耳机' : '例如，通勤 耳机'"
          />
          <button class="button" type="submit">
            {{ aiEnabled ? "问导购" : "搜全店" }} <ArrowRight :size="18" />
          </button>
        </form>
        <div class="guide-links">
          <span v-if="aiEnabled">进入客服后确认发送</span>
          <RouterLink v-else to="/support"
            ><MessageCircle :size="16" />咨询购物伙伴</RouterLink
          >
          <RouterLink to="/products"
            >浏览全部商品 <ArrowUpRight :size="16"
          /></RouterLink>
        </div>
      </div>
      <div v-if="spotlight" class="guide-feature">
        <RouterLink :to="`/products/${spotlight.id}`">
          <img
            :src="spotlight.images[0]"
            :alt="spotlight.name"
            fetchpriority="high"
          />
          <span aria-live="polite">
            <strong>{{ spotlight.name }}</strong>
            {{ money(productPrice(spotlight)) }} 起
            <ArrowUpRight :size="17" />
          </span>
        </RouterLink>
        <div v-if="featured.length > 1" class="guide-switch">
          <button
            aria-label="上一件精选商品"
            @click="
              featuredIndex =
                (featuredIndex + featured.length - 1) % featured.length
            "
          >
            <ChevronLeft :size="20" />
          </button>
          <button
            aria-label="下一件精选商品"
            @click="featuredIndex = (featuredIndex + 1) % featured.length"
          >
            <ChevronRight :size="20" />
          </button>
        </div>
      </div>
    </section>
    <p v-if="notice" class="catalogue-demo">{{ notice }}</p>
    <section class="catalogue-intro">
      <div class="sheet-heading">
        <h2>按类选购</h2>
        <RouterLink to="/categories"
          >全部分类 <ArrowUpRight :size="17"
        /></RouterLink>
      </div>
      <nav class="home-departments" aria-label="首页快捷分类">
        <button
          type="button"
          :aria-pressed="!selected"
          :class="{ selected: !selected }"
          @click="categoryId = ''"
        >
          全部商品
        </button>
        <button
          v-for="category in categories"
          :key="category.id"
          type="button"
          :aria-pressed="selected?.id === category.id"
          :class="{ selected: selected?.id === category.id }"
          @click="categoryId = category.id"
        >
          {{ category.name }} <span>{{ category.count }}</span>
        </button>
      </nav>
      <div v-if="error" role="alert" class="empty-inline">
        {{ error }}
        <button class="text-link" @click="reload++">重新读取商品</button>
      </div>
      <p v-else-if="!preview" class="empty-inline" role="status">
        正在读取商品…
      </p>
      <p v-else-if="!preview.items.length" class="empty-inline" role="status">
        {{
          selected
            ? "这个分类暂时没有上架商品，试试其他分类。"
            : "暂时没有上架商品，请稍后再来。"
        }}
      </p>
      <template v-else>
        <div class="contact-sheet">
          <RouterLink
            v-for="(p, i) in preview.items"
            :key="p.id"
            :to="`/products/${p.id}`"
            class="sheet-frame"
            :style="{ '--item-delay': `${i * 30}ms` }"
          >
            <img
              :src="p.images[0]"
              alt=""
              :loading="i < 4 ? 'eager' : 'lazy'"
            />
            <strong>{{ p.name }}</strong>
            <div>
              <span
                >{{ money(productPrice(p))
                }}<small v-if="p.skus.length > 1"> 起</small></span
              >
              <small>{{
                p.skus.some((s) => s.stock > 0)
                  ? `${p.skus.length} 种规格`
                  : "暂时售罄"
              }}</small>
            </div>
          </RouterLink>
        </div>
        <div class="preview-more">
          <span role="status"
            >{{ selected?.name ?? "全店" }}共 {{ preview.total }} 件，已展示
            {{ preview.items.length }} 件</span
          >
          <RouterLink :to="catalogue" class="button"
            >查看{{ selected?.name ?? "全部商品" }} <ArrowRight :size="17"
          /></RouterLink>
        </div>
      </template>
    </section>
    <nav class="shop-services" aria-label="购物服务">
      <RouterLink to="/orders"
        >订单与物流 <ArrowUpRight :size="18"
      /></RouterLink>
      <RouterLink to="/after-sales"
        >售后进度 <ArrowUpRight :size="18"
      /></RouterLink>
      <RouterLink to="/support"
        >客服中心 <ArrowUpRight :size="18"
      /></RouterLink>
    </nav>
  </div>
</template>
