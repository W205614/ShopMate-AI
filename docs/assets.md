# 商品示意图与素材许可

本项目为单店电商演示，账号及业务数据由后端持久化。图片展示对应物品或使用场景，不代表 ShopMate-AI 实际经营、生产或获得品牌授权的商品；商品名称、价格、库存和规格为演示数据。画面中的品牌文字属于原图内容，未表达合作或背书关系。

所有 24 张图片保存在 `frontend/public/images/p01.jpg` 至 `p24.jpg`，运行时不请求外部图库。素材通过指定 design-taste-frontend skill 的 `scripts/assets.mjs` 查询 Commons 与 Openverse，后以 Openverse 元数据补充筛选。来源和许可元数据核对日期：2026-10-16。StockSnap 与 rawpixel 结果所标的 CC0 来自 Openverse 记录；原始来源未提供作者时如实标明，未推断作者。

## 图片来源

[图片署名清单](../frontend/public/images/credits.json)记录每张图片的演示用途、原始标题、作者、许可、来源链接和本地 JPEG 的 SHA-256。运行商城后可访问 `/credits` 逐项浏览，或访问 `/images/credits.json` 获取同一份记录。

## 使用与处理

- 仅进行等比缩小、JPEG 编码和文件重命名；没有更改主体、移除标识、重着色或合成。最长边至多 1000 像素；保留原始宽高比例，页面可通过 CSS 裁切显示。
- CC BY / CC BY-SA 的署名应保留标题、作者、源页和许可链接，站内“素材来源”页直接读取署名清单展示这些信息。
- CC BY-SA 图片的当前压缩版本继续按各自原许可提供；项目代码的许可不替代图片许可。
- 本批没有使用 AI 生成图片，没有热链图片，没有视频素材；商城可使用照片的轻微位移动效，并提供减少动态效果回退。

## 替换真实商品图片

上线真实商城前，将演示图片、商品信息及示例价格替换为对应商品的自有或已获授权资料，并同步维护来源清单。

## 版本运行截图

2026-12-13 在隔离环境用 v0.3.0 候选源码和前端构建采集[商城首页](screenshots/v030-storefront.jpg)、[商品对比](screenshots/v030-guide.jpg)、[加购确认](screenshots/v030-confirm.jpg)、[经营概览](screenshots/v030-dashboard.jpg)、[多仓履约](screenshots/v030-warehouse.jpg)和[客服知识库](screenshots/v030-knowledge.jpg)。浏览器直接截取演示商品和合成业务数据，客服消息由自动化测试服务提供。真实模型评测单独进行。

2026-11-10，使用公开 Linux/amd64 v0.1.4 API/Web 镜像（源码 Tag `v0.1.4`，提交 `355ba72d8dbe1ad1e7a6e3210114663e602eb7a0`）在独立 Compose 项目中新建演示数据，实际浏览器采集：

- [商城首页](screenshots/v014-storefront.jpg)：种子商品、分类与浏览入口。
- [商品管理](screenshots/v014-admin-products.jpg)：合成管理员登录后的演示商品、售价与库存；没有真实账号、凭据或业务数据。

截图未合成或改写业务状态；采集时采用减少动态效果设置并等待图片载入，仅编码为 JPEG。界面为项目代码生成；其中商品照片继续适用上面的独立署名与许可。旧版本截图继续保留，不能视为本次重新验收。

2026-11-22 使用公开 Linux/amd64 v0.1.6 API/Web 镜像，在独立 Compose 项目中采集[商品规格筛选](screenshots/v016-catalogue.jpg)。画面展示种子商品、最高价筛选、仅看有货及匹配规格，使用浏览器直接截图并编码为 JPEG。照片沿用上述署名与许可。
