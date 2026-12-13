import {
  test,
  expect,
  TEST_ADMIN_PASSWORD,
  TEST_USER_PASSWORD,
} from "./fixtures";

test("首页分类实时切换，列表和分类页保持数量一致", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "首页快捷分类" });
  await expect(page.locator(".sheet-frame")).toHaveCount(12);
  await expect(page.locator(".preview-more")).toContainText(
    "全店共 23 件，已展示 12 件",
  );
  await nav.getByRole("button", { name: "家居生活 4", exact: true }).click();
  await expect(
    nav.getByRole("button", { name: "家居生活 4", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".sheet-frame")).toHaveCount(4);
  await expect(page.locator(".sheet-frame").first()).toContainText(
    "陶瓷马克杯",
  );
  await page.getByRole("link", { name: "查看家居生活" }).click();
  await expect(page).toHaveURL(/category=c2/);
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(4);
  await page.goto("/categories");
  await expect(page.locator(".category-gallery > a")).toHaveCount(6);
  await page
    .locator(".category-gallery > a")
    .filter({ hasText: "运动户外" })
    .click();
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(3);
});

test("超过首页首批容量后可定位其他分类与商品", async ({ page }) => {
  test.skip(!!process.env.PLAYWRIGHT_BASE_URL, "只写隔离目录");
  const headers = { "X-ShopMate-Request": "1" };
  const response = await page.request.post("/api/auth/login", {
    headers,
    data: { role: "admin", username: "admin", password: TEST_ADMIN_PASSWORD },
  });
  expect(response.ok()).toBe(true);
  const bootstrap = async () =>
    (await (await page.request.get("/api/bootstrap?role=user")).json()).db;
  const original = (await bootstrap()).products[0];
  for (let i = 0; i < 25; i++) {
    const saved = await page.request.post("/api/actions/saveProduct", {
      headers,
      data: {
        args: [
          {
            ...original,
            id: undefined,
            name: `目录扩展商品${i}`,
            featured: false,
            skus: [{ id: "", name: "标准款", price: 19800, stock: 5 }],
          },
        ],
      },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
  }
  const initial = await bootstrap();
  expect(initial.products).toHaveLength(24);
  await page.goto("/");
  await expect(page.locator(".preview-more")).toContainText("全店共 48 件");
  await page.getByRole("button", { name: "家居生活 4", exact: true }).click();
  await expect(page.locator(".sheet-frame")).toHaveCount(4);
  const missing = "日常 陶瓷马克杯";
  expect(
    initial.products.some((p: { name: string }) => p.name === missing),
  ).toBe(false);
  await page.getByLabel("输入选购关键词").fill(missing);
  await page.getByRole("button", { name: "搜全店" }).click();
  await expect(page.locator(".catalogue-results .product-card")).toContainText(
    missing,
  );
});

test("AI 购物需求在登录后预填，不写入网址或自动发送", async ({ page }) => {
  await page.route("**/api/support/config", (route) =>
    route.fulfill({ json: { aiEnabled: true } }),
  );
  const message = "通勤选购需求 600 元以内";
  await page.goto("/");
  await page.getByLabel("你的购物需求").fill(message);
  await page.getByRole("button", { name: "问导购" }).click();
  await expect(page).toHaveURL(/\/login\?/);
  expect(decodeURIComponent(page.url())).not.toContain("通勤选购需求");
  await page.getByLabel("账号", { exact: true }).fill("lin");
  await page.getByLabel("密码", { exact: true }).fill(TEST_USER_PASSWORD);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByLabel("输入咨询内容")).toHaveValue(message);
  expect(decodeURIComponent(page.url())).not.toContain("通勤选购需求");
  await expect(page.locator(".message-user")).toHaveCount(0);
  await expect(page.locator("#support-provider-notice")).toBeVisible();
});

test("搜索覆盖分类材质规格和多关键词，顶部搜索可提交", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("textbox", { name: "搜索商品", exact: true })
    .fill("数码 茶轴");
  await page.getByRole("button", { name: "提交搜索" }).click();
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(1);
  await expect(page.locator(".catalogue-results")).toContainText("机械键盘");
  await page.getByRole("textbox", { name: "搜索商品关键词" }).fill("通勤 耳机");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(1);
  await expect(page.locator(".catalogue-results")).toContainText("头戴耳机");
});

test("价格独立应用、校验小数与倒置范围，筛选可单独移除", async ({ page }) => {
  await page.goto("/products?category=c1&sort=price-asc");
  await page
    .getByRole("textbox", { name: "搜索商品关键词" })
    .fill("未提交关键词");
  await page.getByLabel("最低价格").fill("169.00");
  await page.getByLabel("最高价格").fill("289.00");
  await page.getByRole("button", { name: "应用价格" }).click();
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(3);
  expect(new URL(page.url()).searchParams.has("q")).toBe(false);
  await expect(
    page.locator(".catalogue-results .product-card").first(),
  ).toContainText("阅读灯");
  await page.getByLabel("最低价格").fill("300");
  await page.getByRole("button", { name: "应用价格" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "最低价格不能高于最高价格",
  );
  await page.getByLabel("最低价格").fill("0.001");
  await page.getByRole("button", { name: "应用价格" }).click();
  await expect(page.getByRole("alert")).toContainText("最多保留两位小数");
  await page.getByRole("button", { name: "移除最高 ¥289.00" }).click();
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(4);
  expect(new URL(page.url()).searchParams.get("sort")).toBe("price-asc");
});

test("搜索不提交价格草稿，有货筛选、刷新与前进后退保留状态", async ({
  page,
}) => {
  await page.goto("/products?category=c6");
  await page.getByLabel("最低价格").fill("999");
  await page.getByRole("textbox", { name: "搜索商品关键词" }).fill("运动");
  const firstSearch = (url: URL) =>
    url.pathname === "/api/collections/products" &&
    url.searchParams.get("search") === "运动" &&
    !url.searchParams.has("stock");
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    firstSearch,
    async (route) => {
      await gate;
      await route.continue();
    },
    { times: 1 },
  );
  const searching = page.waitForRequest((req) =>
    firstSearch(new URL(req.url())),
  );
  try {
    await page.getByRole("button", { name: "搜索", exact: true }).click();
    await searching;
    await page.getByLabel("仅看有货", { exact: true }).check();
  } finally {
    release();
  }
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("q") === "运动" &&
      url.searchParams.get("stock") === "1",
  );
  expect(new URL(page.url()).searchParams.has("min")).toBe(false);
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(2);
  await page.reload();
  await expect(page.getByLabel("仅看有货", { exact: true })).toBeChecked();
  await expect(
    page.getByRole("textbox", { name: "搜索商品关键词" }),
  ).toHaveValue("运动");
  await page.getByRole("button", { name: "移除仅看有货" }).click();
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(3);
  await page.goBack();
  await expect(page.getByLabel("仅看有货", { exact: true })).toBeChecked();
  await page.goForward();
  await expect(page.getByLabel("仅看有货", { exact: true })).not.toBeChecked();
});

test("分页边界、筛选后回首页、异常URL和空结果恢复", async ({ page }) => {
  await page.goto("/products?page=999&sort=price-asc");
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(
    11,
  );
  await expect(
    page.getByRole("navigation", { name: "商品分页" }),
  ).toContainText("2 / 2");
  await expect(page.getByRole("button", { name: "下一页" })).toBeDisabled();
  await page.getByRole("button", { name: "上一页" }).click();
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(
    12,
  );
  await page.getByRole("button", { name: "下一页" }).click();
  await page.getByRole("button", { name: "家居生活 4", exact: true }).click();
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(4);
  expect(new URL(page.url()).searchParams.has("page")).toBe(false);
  await page.goto("/products?page=Infinity&min=NaN&sort=invalid&q=数码&q=耳机");
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(4);
  await expect(page.getByLabel("排序")).toHaveValue("featured");
  await page.goto("/products?category=deleted");
  await expect(
    page.getByRole("heading", { name: "已失效分类", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "移除已失效分类" }).click();
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(
    12,
  );
  await page.goto("/products?min=100&max=10");
  await expect(page.locator(".empty-state")).toContainText(
    "最低价格不能高于最高价格",
  );
  await page.getByRole("link", { name: "查看全部商品", exact: true }).click();
  await expect(page.locator(".catalogue-results .product-card")).toHaveCount(
    12,
  );
});

test("手机分类、组合筛选和空结果页面没有横向溢出", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "首页快捷分类" })
    .getByRole("button", { name: "运动户外 3", exact: true })
    .click();
  await expect(page.locator(".sheet-frame")).toHaveCount(3);
  for (const path of [
    "/",
    "/categories",
    "/products?category=c2&min=0.01&max=100.50&stock=1",
    "/products?q=" + "不存在".repeat(25),
  ]) {
    await page.goto(path);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
});
