import { computed, ref } from "vue";
import { productionApi } from "./production";

const mode = ref<"demo" | "production" | null>(null);
const production = computed(() => mode.value === "production");
const loaded = computed(() => mode.value !== null);
const error = ref("");
let loading: Promise<void> | undefined;

function retry() {
  if (loading || loaded.value) return loading;
  error.value = "";
  loading = productionApi
    .capabilities()
    .then((value) => {
      mode.value = value.mode;
    })
    .catch((cause) => {
      error.value =
        cause instanceof Error ? cause.message : "无法读取商城运行模式";
    })
    .finally(() => {
      loading = undefined;
    });
  return loading;
}

export function useCommerceMode() {
  if (!error.value) void retry();
  return { mode, production, loaded, error, retry };
}
