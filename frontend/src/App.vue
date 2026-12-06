<script setup lang="ts">
import { computed, ref, watch, onErrorCaptured } from "vue";
import { useRoute, useRouter } from "vue-router";
import { canOpenAdminPath } from "./router";
import { useShop } from "./stores/shop";
import {
  hasPasswordChangeNotice,
  refreshState,
  hasConfirmedLogout,
  getPendingCommandState,
  resolvePendingCommand,
} from "./services/api";
const shop = useShop();
const route = useRoute(),
  router = useRouter();
const expectedRole = computed(() =>
  route.path.startsWith("/admin") ? "admin" : "user",
);
const adminForbidden = computed(
  () =>
    route.meta.auth === "admin" &&
    shop.adminSession &&
    !canOpenAdminPath(route.path, shop.adminSession.permissions ?? []),
);
let redirecting = false;
let automaticLogin: {
  role: "user" | "admin";
  target: string;
  login: string;
} | null = null;
function restoreAutomaticLogin() {
  const pending = automaticLogin;
  if (!pending || redirecting) return false;
  if (
    route.fullPath !== pending.login ||
    hasConfirmedLogout(pending.role) ||
    (pending.role === "user" && hasPasswordChangeNotice())
  ) {
    automaticLogin = null;
    return false;
  }
  if (
    shop.syncStatus.phase !== "ready" ||
    shop.syncStatus.role !== pending.role ||
    !(pending.role === "user" ? shop.userSession : shop.adminSession)
  )
    return false;
  automaticLogin = null;
  void router.replace(pending.target);
  return true;
}
watch(
  () => [
    shop.userSession,
    shop.adminSession,
    shop.syncStatus.phase,
    route.fullPath,
  ],
  () => {
    if (restoreAutomaticLogin()) return;
    const role = route.meta.auth;
    if (shop.syncStatus.role !== expectedRole.value) return;
    if (
      shop.syncStatus.phase !== "ready" &&
      !((role === "user" || role === "admin") && hasConfirmedLogout(role))
    )
      return;
    if (adminForbidden.value) {
      void router.replace("/forbidden");
      return;
    }
    if (
      (role === "user" && !shop.userSession) ||
      (role === "admin" && !shop.adminSession)
    ) {
      if (redirecting) return;
      redirecting = true;
      const changed = role === "user" && hasPasswordChangeNotice();
      const location = {
        path: role === "admin" ? "/admin/login" : "/login",
        query: {
          redirect: route.fullPath,
          ...(changed ? { changed: "1" } : {}),
        },
      };
      // A revoked cookie can yield a late anonymous snapshot during another tab's login.
      // Only undo our own redirect; explicit logout or navigation cancels this target.
      automaticLogin =
        hasConfirmedLogout(role) || changed
          ? null
          : {
              role,
              target: route.fullPath,
              login: router.resolve(location).fullPath,
            };
      void router.replace(location).finally(() => {
        redirecting = false;
        restoreAutomaticLogin();
      });
    }
  },
);
const error = ref("");
const reconnecting = ref(false);
const pendingVersion = ref(0),
  commandNotice = ref("");
const pendingState = computed(() => {
  void shop.db;
  void pendingVersion.value;
  return getPendingCommandState();
});
const pendingCommands = computed(() => pendingState.value.commands);
async function checkCommands() {
  if (reconnecting.value) return;
  reconnecting.value = true;
  try {
    let unresolved = 0;
    for (const command of pendingCommands.value)
      if (!(await resolvePendingCommand(command))) unresolved++;
    commandNotice.value = unresolved
      ? "部分请求尚无已完成记录。请回到原表单，用相同内容重试；不要修改内容后重复提交。"
      : "已核对已完成的请求，请查看最新业务记录。";
    pendingVersion.value++;
  } catch (cause) {
    commandNotice.value =
      cause instanceof Error ? cause.message : "暂时无法核对";
  } finally {
    reconnecting.value = false;
  }
}
const authPage = computed(
  () =>
    route.path === "/login" ||
    route.path === "/register" ||
    route.path === "/admin/login",
);
const unavailable = computed(
  () =>
    !authPage.value &&
    (shop.syncStatus.phase === "unavailable" ||
      shop.syncStatus.role !== expectedRole.value ||
      (shop.syncStatus.phase !== "ready" &&
        ((route.meta.auth === "user" && !shop.userSession) ||
          (route.meta.auth === "admin" && !shop.adminSession)))),
);
const unauthorized = computed(() => {
  const role = route.meta.auth;
  return (
    shop.syncStatus.phase === "ready" &&
    ((role === "user" && !shop.userSession) ||
      (role === "admin" && !shop.adminSession))
  );
});
async function reconnect() {
  if (reconnecting.value) return;
  reconnecting.value = true;
  try {
    await refreshState(shop.syncStatus.role);
  } catch {
    /* The repository keeps the visible connection error. */
  } finally {
    reconnecting.value = false;
  }
}
onErrorCaptured((cause) => {
  error.value = cause instanceof Error ? cause.message : "页面加载失败";
  return false;
});
</script>
<template>
  <aside v-if="pendingState.error" class="storage-warning" role="alert">
    {{ pendingState.error }}。<button @click="pendingVersion++">
      重新读取恢复记录
    </button>
  </aside>
  <aside
    v-else-if="pendingCommands.length"
    class="storage-warning"
    role="status"
  >
    有 {{ pendingCommands.length }} 个提交结果待核对。<button
      :disabled="reconnecting"
      @click="checkCommands"
    >
      核对上次提交</button
    >{{ commandNotice }}
  </aside>
  <aside
    v-if="shop.storageIssue && !unavailable"
    class="storage-warning"
    role="alert"
  >
    {{ shop.storageIssue }}
    <button :disabled="reconnecting" @click="reconnect">
      {{ reconnecting ? "正在连接…" : "重新连接" }}
    </button>
  </aside>
  <div v-if="unavailable" class="app-failure" role="alert">
    <h1>{{ shop.storageIssue ? "暂时无法连接服务" : "正在连接服务" }}</h1>
    <p>{{ shop.storageIssue || "正在确认服务端数据，请稍候。" }}</p>
    <button
      v-if="shop.storageIssue"
      :disabled="reconnecting"
      @click="reconnect"
    >
      {{ reconnecting ? "正在连接…" : "重新连接" }}
    </button>
  </div>
  <p
    v-else-if="unauthorized || adminForbidden"
    class="page-loading"
    role="status"
  >
    正在确认登录状态…
  </p>
  <div v-else-if="error" class="app-failure" role="alert">
    <h1>暂时无法打开页面</h1>
    <p>{{ error }}</p>
    <button @click="error = ''">重试</button
    ><a href="/admin/settings">前往演示设置</a>
  </div>
  <RouterView v-else v-slot="{ Component }">
    <component :is="Component" v-if="Component" />
    <p v-else class="page-loading" role="status">正在准备页面…</p>
  </RouterView>
</template>
