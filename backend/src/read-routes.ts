import { dashboard } from "./dashboard";
import { shopMode } from "./production/config";
import type { Express, Request } from "express";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import type {
  Database,
  Product,
  Order,
  AfterSale,
  Session,
  CartItem,
} from "../../shared/domain/types";
import { readDatabase, queryPage, queryRecord } from "./database";
import { findSession, HttpError } from "./auth";
import {
  canReadOrderDelivery,
  collectionPermission,
  demand,
  permits,
  projectOrderForStaff,
} from "./permissions";
import {
  availableStock,
  calculateDelivery,
  reservedStock,
} from "./commerce-rules";
import { createReconciliationReader } from "./reconciliation/reconciliation-reader";
import type {
  DeliveryEstimate,
  Promotion,
  PurchaseOrder,
} from "../../shared/domain/operations";
import { queryMemberSummary, type PageOptions } from "./storage";
import {
  stockAvailabilityFrom,
  stockAvailabilityQuery,
  availableStockSql,
} from "./stock-availability";
import { releaseSnapshot } from "./storage";
import type {
  CustomerPaymentState,
  Refund,
} from "../../shared/domain/production";
import { taskQueue } from "./task-wait";
import {
  includesWarehouseOrder,
  pendingStock,
  warehouseScope,
} from "./warehouse-stock";
import { defaultWarehouseId } from "../../shared/domain/warehouses";

const meta = (sql: DatabaseSync) =>
  sql.prepare("SELECT version,revision FROM storage_meta WHERE id=1").get() as {
    version: number;
    revision: number;
  };
const empty = (sql: DatabaseSync): Database => ({
  ...meta(sql),
  users: [],
  categories: [],
  products: [],
  carts: [],
  addresses: [],
  favorites: {},
  orders: [],
  afterSales: [],
  inventory: [],
  ledger: [],
  conversations: [],
  faqs: [],
  settings: { name: "", slogan: "", notice: "" },
  coupons: [],
  couponClaims: [],
  reviews: [],
  checkoutQuotes: [],
  orderRequests: [],
  inventoryRequests: [],
  shippingRules: [],
  promotions: [],
  pointsEntries: [],
  suppliers: [],
  purchaseOrders: [],
  returnInspections: [],
  notifications: [],
  auditEntries: [],
});
const pageNumber = z.coerce.number().int().min(1).max(1_000_000);
const pageSize = z.coerce.number().int().min(1).max(100);
const privateCollections = new Set([
  "users",
  "carts",
  "addresses",
  "orders",
  "afterSales",
  "conversations",
  "couponClaims",
  "reviews",
  "checkoutQuotes",
  "orderRequests",
  "pointsEntries",
  "notifications",
]);
const publicCollections = new Set([
  "products",
  "categories",
  "coupons",
  "faqs",
  "promotions",
]);
const hiddenCollections = new Set([
  "inventoryRequests",
  "orderRequests",
  "checkoutQuotes",
]);
function signed(sql: DatabaseSync, req: Request, role: "user" | "admin") {
  const session = findSession(sql, req, role);
  if (!session) throw new HttpError(401, "登录已失效，请重新登录");
  return session;
}
function projectedProducts(
  sql: DatabaseSync,
  products: Product[],
  warehouse = false,
  warehouseIds?: string[],
) {
  const db = readDatabase(sql, { pendingOnly: true });
  try {
    const stocks = new Map<
      string,
      { stock: number; reserved: number; available: number }
    >();
    if (warehouseIds) {
      const pending = pendingStock(db);
      for (const row of db.warehouseStocks!) {
        if (!warehouseIds.includes(row.warehouseId)) continue;
        const total = stocks.get(row.skuId) ?? {
          stock: 0,
          reserved: 0,
          available: 0,
        };
        const reserved = pending.get(row.id) ?? 0;
        total.stock += row.onHand;
        total.reserved += reserved;
        total.available +=
          row.onHand - row.committed - row.transferLocked - reserved;
        stocks.set(row.skuId, total);
      }
    }
    return products.map((p) => ({
      ...p,
      skus: p.skus.map((s) => ({
        ...s,
        stock: warehouseIds
          ? (stocks.get(s.id)?.stock ?? 0)
          : warehouse
            ? s.stock
            : availableStock(db, p.id, s.id),
        reserved: warehouseIds
          ? (stocks.get(s.id)?.reserved ?? 0)
          : reservedStock(db, p.id, s.id),
        ...(warehouseIds
          ? { available: stocks.get(s.id)?.available ?? 0 }
          : {}),
      })),
    }));
  } finally {
    releaseSnapshot(db);
  }
}
function projectWarehouseSale(
  sql: DatabaseSync,
  sale: AfterSale,
  warehouseIds: string[],
) {
  const order = queryRecord<Order>(sql, "orders", sale.orderId);
  if (!order?.allocations) return sale;
  const allowed = new Set(
    order.allocations
      .filter((line) => warehouseIds.includes(line.warehouseId))
      .map((line) => line.id),
  );
  const returnParcels = sale.returnParcels?.filter((parcel) =>
    warehouseIds.includes(parcel.warehouseId),
  );
  const lines = sale.lines.flatMap((line) => {
    const fulfillments =
      line.fulfillments?.filter((entry) => allowed.has(entry.allocationId)) ??
      [];
    const quantity = fulfillments.reduce(
      (sum, entry) => sum + entry.quantity,
      0,
    );
    return quantity ? [{ ...line, fulfillments, quantity }] : [];
  });
  return {
    ...sale,
    returnParcels,
    returnTracking: returnParcels?.find((parcel) => parcel.tracking)?.tracking,
    returnCarrier: returnParcels?.find((parcel) => parcel.tracking)?.carrier,
    returnAddress: returnParcels?.[0]?.address,
    events: sale.events.filter((event) => event.action !== "returning"),
    lines,
  };
}
/** Related review/claim context carries eligibility only when this employee cannot read orders. */
function orderEligibility(order: Order): Order {
  return {
    id: order.id,
    userId: order.userId,
    status: order.status,
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      quantity: item.quantity,
      refundedQuantity: item.refundedQuantity,
    })),
  } as Order;
}
function relatedRecords(
  sql: DatabaseSync,
  collection: string,
  items: unknown[],
  session: Session | null,
  role: "user" | "admin",
): Omit<Partial<Database>, "orders"> & {
  orders?: ReturnType<typeof projectOrderForStaff>[];
} {
  const related: Omit<Partial<Database>, "orders"> & {
      orders?: ReturnType<typeof projectOrderForStaff>[];
    } = {},
    productIds = new Set<string>(),
    orderIds = new Set<string>();
  if (collection === "couponClaims") {
    const couponIds = new Set(
      (items as Database["couponClaims"]).map((c) => c.couponId),
    );
    related.coupons = [...couponIds]
      .map((key) =>
        queryRecord<Database["coupons"][number]>(sql, "coupons", key),
      )
      .filter((c): c is Database["coupons"][number] => !!c);
  }
  if (collection === "coupons" && role === "user" && session && items.length) {
    const ids = (items as Database["coupons"]).map((c) => c.id);
    related.couponClaims = (
      sql
        .prepare(
          `SELECT data FROM biz_coupon_claims WHERE user_id=? AND json_extract(data,'$.couponId') IN (${ids.map(() => "?").join(",")})`,
        )
        .all(session.id, ...ids) as { data: string }[]
    ).map((row) => JSON.parse(row.data));
  }
  if (collection === "ledger" && role === "admin") {
    const entries = items as Database["ledger"];
    if (
      collectionPermission("orders").some((permission) =>
        permits(session, permission),
      )
    ) {
      for (const entry of entries)
        if (entry.type === "payment" || entry.type === "refund")
          orderIds.add(entry.reference);
    }
    if (
      collectionPermission("inventory").some((permission) =>
        permits(session, permission),
      )
    ) {
      const movementIds = new Set(
        entries
          .map((entry) => entry.inventoryMovementId)
          .filter((id): id is string => !!id),
      );
      related.inventory = [...movementIds]
        .map((id) =>
          queryRecord<Database["inventory"][number]>(sql, "inventory", id),
        )
        .filter(
          (movement): movement is Database["inventory"][number] => !!movement,
        );
      for (const movement of related.inventory)
        productIds.add(movement.productId);
      if (
        collectionPermission("purchaseOrders").some((permission) =>
          permits(session, permission),
        )
      ) {
        const realMovementIds = new Set(
            related.inventory.map((movement) => movement.id),
          ),
          purchases = new Map<string, PurchaseOrder>();
        const matchingPurchase =
          sql.prepare(`SELECT p.data FROM biz_purchase_orders p WHERE EXISTS(
          SELECT 1 FROM json_each(p.data,'$.receipts') receipt WHERE json_extract(receipt.value,'$.id')=?
          AND EXISTS(SELECT 1 FROM json_each(receipt.value,'$.movementIds') movement WHERE movement.value=?))`);
        for (const entry of entries) {
          if (
            entry.type !== "purchase" ||
            !entry.inventoryMovementId ||
            !realMovementIds.has(entry.inventoryMovementId)
          )
            continue;
          for (const row of matchingPurchase.all(
            entry.reference,
            entry.inventoryMovementId,
          ) as { data: string }[]) {
            const purchase = JSON.parse(row.data) as PurchaseOrder;
            purchases.set(purchase.id, purchase);
          }
        }
        related.purchaseOrders = [...purchases.values()];
        for (const purchase of related.purchaseOrders)
          for (const line of purchase.lines) productIds.add(line.productId);
      }
    }
  }
  for (const value of items) {
    const row = value as Record<string, unknown>;
    if (row.productId) productIds.add(String(row.productId));
    if (row.orderId) orderIds.add(String(row.orderId));
    for (const line of (row.items ?? row.lines ?? []) as {
      productId?: string;
    }[])
      if (line.productId) productIds.add(line.productId);
    if (collection === "conversations" && Array.isArray(row.messages)) {
      for (const value of row.messages) {
        if (!value || typeof value !== "object") continue;
        const message = value as { productIds?: unknown; orderId?: unknown };
        if (typeof message.orderId === "string") orderIds.add(message.orderId);
        if (Array.isArray(message.productIds))
          for (const productId of message.productIds)
            if (typeof productId === "string") productIds.add(productId);
      }
    }
  }
  if (collection === "orders") {
    const ids = (items as Order[]).map((order) => order.id);
    if (ids.length)
      related.afterSales = (
        sql
          .prepare(
            `SELECT data FROM biz_after_sales WHERE order_id IN (${ids.map(() => "?").join(",")}) ${role === "user" ? "AND user_id=?" : ""}`,
          )
          .all(...ids, ...(role === "user" ? [session!.id] : [])) as {
          data: string;
        }[]
      ).map((row) => JSON.parse(row.data) as AfterSale);
    if (
      ids.length &&
      (role === "user" ||
        collectionPermission("reviews").some((permission) =>
          permits(session, permission),
        ))
    ) {
      related.reviews = (
        sql
          .prepare(
            `SELECT data FROM biz_reviews WHERE order_id IN (${ids.map(() => "?").join(",")}) ${role === "user" ? "AND user_id=?" : ""}`,
          )
          .all(...ids, ...(role === "user" ? [session!.id] : [])) as {
          data: string;
        }[]
      ).map((row) => JSON.parse(row.data));
    }
  }
  if (orderIds.size)
    related.orders = [...orderIds]
      .slice(0, 100)
      .map((key) => queryRecord<Order>(sql, "orders", key))
      .filter(
        (o): o is Order =>
          !!o &&
          (role === "admin" || o.userId === session?.id) &&
          (role !== "admin" ||
            warehouseScope(sql, session) === undefined ||
            includesWarehouseOrder(o, warehouseScope(sql, session)!)),
      )
      .map((order) => {
        if (role === "user") return order;
        if (
          !collectionPermission("orders").some((permission) =>
            permits(session, permission),
          )
        )
          return orderEligibility(order);
        return projectOrderForStaff(
          order,
          session,
          warehouseScope(sql, session),
        );
      });
  for (const order of related.orders ?? [])
    for (const item of order.items) productIds.add(item.productId);
  if (productIds.size)
    related.products = projectedProducts(
      sql,
      [...productIds]
        .slice(0, 100)
        .map((key) => queryRecord<Product>(sql, "products", key))
        .filter((p): p is Product => !!p),
      role === "admin",
      role === "admin" ? warehouseScope(sql, session) : undefined,
    );
  const warehouseIds =
    role === "admin" ? warehouseScope(sql, session) : undefined;
  if (warehouseIds && related.afterSales)
    related.afterSales = related.afterSales.map((sale) =>
      projectWarehouseSale(sql, sale, warehouseIds),
    );
  if (
    role === "admin" &&
    session &&
    collectionPermission(collection).some((p) => permits(session, p))
  ) {
    const ids = new Set(
      (items as { userId?: string }[]).map((r) => r.userId).filter(Boolean),
    );
    related.users = [...ids]
      .slice(0, 100)
      .map((key) => queryRecord<Database["users"][number]>(sql, "users", key!))
      .filter((u): u is Database["users"][number] => !!u);
  }
  return related;
}
/** Warehouse rows are SKUs, so page SKUs before grouping them back into product snapshots. */
function stockPage(sql: DatabaseSync, req: Request, options: PageOptions) {
  const scope = options.warehouseIds
    ? options.warehouseIds.filter((id) => id === defaultWarehouseId)
    : [defaultWarehouseId];
  const from = stockAvailabilityQuery(true);
  const where = ["stocks.sku_id IS NOT NULL"],
    args: (string | number)[] = [
      new Date().toISOString(),
      JSON.stringify(scope),
    ];
  if (options.search) {
    where.push(
      "instr(lower(p.key||' '||s.id||' '||p.name||' '||json_extract(s.data,'$.name')),lower(?))>0",
    );
    args.push(options.search);
  }
  if (req.query.low === "1") where.push(`${availableStockSql}<=5`);
  if (options.ids) {
    where.push(
      options.ids.length
        ? `p.key IN (${options.ids.map(() => "?").join(",")})`
        : "0",
    );
    args.push(...options.ids);
  }
  const predicate = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (
    sql
      .prepare(`SELECT count(*) AS total ${from} ${predicate}`)
      .get(...args) as { total: number }
  ).total;
  const pageSize = options.pageSize ?? 10,
    pages = Math.max(1, Math.ceil(total / pageSize)),
    page = Math.min(options.page ?? 1, pages);
  const sort =
    options.sort === "asc" || options.sort === "desc"
      ? `${availableStockSql} ${options.sort === "asc" ? "ASC" : "DESC"},p.position,s.id`
      : "p.position,s.id";
  const rows = sql
    .prepare(
      `SELECT p.data AS product,s.data AS sku,stocks.on_hand AS stock,stocks.reserved,${availableStockSql} AS available ${from} ${predicate} ORDER BY ${sort} LIMIT ? OFFSET ?`,
    )
    .all(...args, pageSize, (page - 1) * pageSize) as {
    product: string;
    sku: string;
    stock: number;
    reserved: number;
    available: number;
  }[];
  const products = new Map<string, Product>();
  for (const row of rows) {
    const product = JSON.parse(row.product) as Product;
    if (!products.has(product.id))
      products.set(product.id, { ...product, skus: [] });
    products.get(product.id)!.skus.push({
      ...JSON.parse(row.sku),
      stock: row.stock,
      reserved: row.reserved,
      available: row.available,
    } as Product["skus"][number]);
  }
  return {
    items: [...products.values()] as unknown[],
    total,
    page,
    pageSize,
    pages,
  };
}
export function registerReadRoutes(app: Express, sql: DatabaseSync) {
  app.get("/api/admin/warehouses", (req, res) => {
    const actor = signed(sql, req, "admin");
    demand(actor, "warehouse");
    const scope = warehouseScope(sql, actor);
    const canRead = (warehouseId: string) =>
      scope?.includes(warehouseId) ?? true;
    const db = readDatabase(sql, { pendingOnly: true });
    try {
      const pending = pendingStock(db);
      const catalog = new Map(
        db.products.flatMap((product) =>
          product.skus.map(
            (sku) =>
              [sku.id, { product: product.name, sku: sku.name }] as const,
          ),
        ),
      );
      const warehouse = z
        .string()
        .max(100)
        .optional()
        .parse(req.query.warehouse);
      res.json({
        warehouses: db.warehouses!.filter((record) => canRead(record.id)),
        destinations: db.warehouses!.map(({ id, name }) => ({ id, name })),
        stocks: db
          .warehouseStocks!.filter(
            (stock) =>
              canRead(stock.warehouseId) &&
              (!warehouse || stock.warehouseId === warehouse),
          )
          .map((stock) => ({
            ...stock,
            ...catalog.get(stock.skuId),
            reserved: pending.get(stock.id) ?? 0,
            available:
              stock.onHand -
              stock.committed -
              stock.transferLocked -
              (pending.get(stock.id) ?? 0),
          })),
        transfers: db
          .stockTransfers!.filter(
            (transfer) =>
              canRead(transfer.toWarehouseId) ||
              canRead(transfer.fromWarehouseId),
          )
          .map((transfer) => ({
            ...transfer,
            lines: transfer.lines.map((line) => ({
              ...line,
              ...catalog.get(line.skuId),
            })),
          })),
        assignments: scope === undefined ? db.warehouseAssignments : [],
      });
    } finally {
      releaseSnapshot(db);
    }
  });
  app.get("/api/products/:id/delivery-estimate", (req, res) => {
    const { sku, province, quantity } = z
      .object({
        sku: z.string().min(1).max(100),
        province: z.string().trim().min(1).max(30),
        quantity: z.coerce.number().int().positive(),
      })
      .strict()
      .parse(req.query);
    const item = sql
      .prepare(
        `SELECT s.price, ${availableStockSql} AS available ${stockAvailabilityFrom}
       WHERE p.active=1 AND p.key=? AND s.id=?`,
      )
      .get(new Date().toISOString(), req.params.id, sku) as
      { price: number; available: number } | undefined;
    if (!item) throw new HttpError(404, "商品规格不可用");
    if (quantity > item.available)
      throw new HttpError(409, "该规格可售库存不足，请调整数量");
    const subtotal = item.price * quantity;
    if (!Number.isSafeInteger(subtotal))
      throw new HttpError(400, "商品金额无效");
    const db = readDatabase(sql);
    try {
      if (
        quantity >
        availableStock(db, String(req.params.id), sku, undefined, {
          region: province,
        })
      )
        throw new HttpError(409, "该地区可配送库存不足，请调整数量");
      const { rule, fee } = calculateDelivery(
        db.shippingRules ?? [],
        province,
        subtotal,
      );
      const estimate: DeliveryEstimate = {
        deliverable: rule?.enabled ?? true,
        ruleName: rule?.name ?? "默认免运费",
        freeAbove: rule?.freeAbove ?? 0,
        fee,
        freeShippingGap:
          rule?.enabled && fee > 0 ? Math.max(0, rule.freeAbove - subtotal) : 0,
      };
      res.json(estimate);
    } finally {
      releaseSnapshot(db);
    }
  });
  app.get("/api/member/notifications/unread", (req, res) => {
    const session = signed(sql, req, "user");
    const unread = sql
      .prepare(
        "SELECT count(*) AS n FROM biz_notifications WHERE user_id=? AND json_extract(data,'$.read')=0",
      )
      .get(session.id)!.n;
    res.json({ unread });
  });
  app.get("/api/bootstrap", (req, res) => {
    const sessions = {
        user: findSession(sql, req, "user"),
        admin: findSession(sql, req, "admin"),
      },
      db = empty(sql);
    db.categories = queryPage<Database["categories"][number]>(
      sql,
      "categories",
      { pageSize: 100, sort: "position" },
    ).items;
    db.categories = db.categories.map((c) => ({
      ...c,
      productCount: (
        sql
          .prepare(
            "SELECT count(*) AS n FROM biz_products WHERE category_id=? AND active=1",
          )
          .get(c.id) as { n: number }
      ).n,
    }));
    db.products = projectedProducts(
      sql,
      queryPage<Product>(sql, "products", {
        pageSize: 24,
        active: true,
        sort: "position",
      }).items,
    );
    db.faqs = queryPage<Database["faqs"][number]>(sql, "faqs", {
      pageSize: 100,
      active: true,
    }).items;
    db.settings = queryRecord(sql, "settings", "singleton") ?? db.settings;
    db.coupons = queryPage<Database["coupons"][number]>(sql, "coupons", {
      pageSize: 100,
    }).items;
    db.promotions = queryPage<Promotion>(sql, "promotions", {
      pageSize: 100,
      active: true,
    }).items;
    if (sessions.user) {
      const uid = sessions.user.id,
        options = { userId: uid, pageSize: 100 };
      db.users = [
        queryRecord<Database["users"][number]>(sql, "users", uid)!,
      ].filter(Boolean);
      db.carts = queryPage<CartItem>(sql, "carts", options).items;
      db.addresses = queryPage<Database["addresses"][number]>(
        sql,
        "addresses",
        options,
      ).items;
      db.couponClaims = queryPage<Database["couponClaims"][number]>(
        sql,
        "couponClaims",
        options,
      ).items;
      const couponTemplates = new Map(db.coupons.map((c) => [c.id, c]));
      for (const claim of db.couponClaims) {
        if (!couponTemplates.has(claim.couponId)) {
          const coupon = queryRecord<Database["coupons"][number]>(
            sql,
            "coupons",
            claim.couponId,
          );
          if (coupon) couponTemplates.set(coupon.id, coupon);
        }
      }
      db.coupons = [...couponTemplates.values()];
      db.favorites = {
        [uid]: queryRecord<string[]>(sql, "favorites", uid) ?? [],
      };
      const known = new Set(db.products.map((product) => product.id));
      const missing = [
        ...new Set(db.carts.map((cart) => cart.productId)),
      ].filter((id) => !known.has(id));
      db.products.push(
        ...projectedProducts(
          sql,
          missing
            .map((id) => queryRecord<Product>(sql, "products", id))
            .filter((product): product is Product => !!product),
        ),
      );
    }
    const memberSummary = sessions.user
      ? queryMemberSummary(sql, sessions.user.id)
      : null;
    res.json({ db, sessions, memberSummary });
  });
  app.get("/api/collections/:collection", (req, res) => {
    const collection = String(req.params.collection) as keyof Database;
    if (hiddenCollections.has(collection))
      throw new HttpError(404, "此集合不支持公开查询");
    const role = z.enum(["user", "admin"]).parse(req.query.role ?? "user");
    const session =
      role === "admin"
        ? signed(sql, req, "admin")
        : findSession(sql, req, "user");
    if (
      !publicCollections.has(collection) ||
      (role === "admin" && collection === "coupons")
    ) {
      if (!session) throw new HttpError(401, "请先登录");
      if (role === "admin") {
        const permissions = collectionPermission(collection);
        if (
          !permissions.length ||
          !permissions.some((p) => permits(session, p))
        )
          throw new HttpError(403, "当前员工没有此查询权限");
      } else if (!privateCollections.has(collection))
        throw new HttpError(403, "不允许查询此集合");
    }
    const page = pageNumber.parse(req.query.page ?? 1),
      size = pageSize.parse(req.query.pageSize ?? 20);
    if (collection === "auditEntries") {
      const total = (
        sql.prepare("SELECT count(*) AS n FROM operation_audit").get() as {
          n: number;
        }
      ).n;
      const items = sql
        .prepare(
          "SELECT id,actor_id AS actorId,action,request_id AS requestId,object_id AS objectId,result,created_at AS createdAt FROM operation_audit ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?",
        )
        .all(size, (page - 1) * size);
      return void res.json({
        items,
        total,
        page,
        pageSize: size,
        pages: Math.max(1, Math.ceil(total / size)),
        revision: meta(sql).revision,
      });
    }
    if (
      !sql
        .prepare("SELECT 1 FROM storage_domains WHERE name=? AND kind='array'")
        .get(collection)
    )
      throw new HttpError(404, "集合不存在");
    const options: Parameters<typeof queryPage>[2] = {
      page,
      pageSize: size,
      sort: "newest",
    };
    if (role === "admin") options.warehouseIds = warehouseScope(sql, session);
    if (role === "user" && privateCollections.has(collection))
      options.userId = session!.id;
    if (collection === "users" && role === "user") {
      const item = queryRecord(sql, "users", session!.id);
      return void res.json({
        items: item ? [item] : [],
        total: item ? 1 : 0,
        page: 1,
        pageSize: size,
        pages: 1,
        revision: meta(sql).revision,
      });
    }
    if (req.query.status) {
      const status = z.string().max(60).parse(req.query.status);
      if (collection === "products" && ["true", "false"].includes(status))
        options.active = status === "true";
      else if (
        ["coupons", "faqs", "promotions", "suppliers"].includes(collection) &&
        ["active", "inactive"].includes(status)
      )
        options.active = status === "active";
      else options.status = status;
    }
    if (req.query.productId)
      options.productId = z.string().max(100).parse(req.query.productId);
    if (role === "admin" && req.query.wait) {
      const queue = taskQueue(collection, options.status);
      if (queue) {
        demand(session, queue.permission);
        options.wait = z.enum(["all", "soon", "overdue"]).parse(req.query.wait);
      }
    }
    if (req.query.category)
      options.categoryId = z.string().max(100).parse(req.query.category);
    if (collection === "orders" && role === "admin")
      options.searchRecipient = canReadOrderDelivery(session);
    if (req.query.search || req.query.q)
      options.search = z
        .string()
        .trim()
        .max(100)
        .parse(req.query.search ?? req.query.q);
    if (collection === "conversations" && req.query.locate !== undefined)
      options.locateId = z.string().min(1).max(100).parse(req.query.locate);
    if (req.query.sort)
      options.sort = z
        .enum([
          "newest",
          "oldest",
          "position",
          "price-asc",
          "price-desc",
          "priceAsc",
          "priceDesc",
          "sales",
          "featured",
          "asc",
          "desc",
        ])
        .parse(req.query.sort);
    if (req.query.type)
      options.type = z
        .enum(["payment", "refund", "purchase"])
        .parse(req.query.type);
    if (collection === "ledger")
      options.transactionMode =
        req.query.transactionMode === undefined
          ? shopMode() === "production"
            ? "production"
            : undefined
          : z.enum(["production", "demo"]).parse(req.query.transactionMode);
    for (const field of ["from", "to"] as const)
      if (req.query[field])
        options[field] = z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .refine(
            (value) =>
              Number.isFinite(Date.parse(`${value}T12:00:00Z`)) &&
              new Date(`${value}T12:00:00Z`).toISOString().startsWith(value),
          )
          .parse(req.query[field]);
    if (req.query.min)
      options.min =
        z.coerce.number().finite().nonnegative().parse(req.query.min) * 100;
    if (req.query.max)
      options.max =
        z.coerce.number().finite().nonnegative().parse(req.query.max) * 100;
    if (req.query.stock === "1") options.inStock = true;
    if (req.query.id)
      options.ids = z
        .string()
        .max(10100)
        .parse(req.query.id)
        .split(",")
        .slice(0, 100);
    if (req.query.favorites === "1") {
      if (collection !== "products" || role !== "user" || !session)
        throw new HttpError(401, "请先登录用户账号");
      options.favoriteUserId = session.id;
    }
    if (req.query.orderId)
      options.orderId = z.string().max(100).parse(req.query.orderId);
    if (collection === "products") {
      if (role === "user" && !options.ids && !options.favoriteUserId)
        options.active = true;
      if (!req.query.sort) options.sort = "position";
    }
    if (collection === "faqs" && role === "user") options.active = true;
    if (collection === "coupons" && role === "user") {
      options.active = true;
      options.claimEndsAfter = new Date().toISOString();
    }
    if (!req.query.sort && collection === "categories") options.sort = "asc";
    if (!req.query.sort && collection === "faqs") options.sort = "position";
    const inventoryView =
      collection === "products" &&
      req.query.view === "inventory" &&
      role === "admin";
    const result = inventoryView
      ? (demand(session, "warehouse"), stockPage(sql, req, options))
      : queryPage<unknown>(sql, collection, options);
    if (collection === "products" && !inventoryView)
      result.items = projectedProducts(
        sql,
        result.items as Product[],
        role === "admin",
        options.warehouseIds,
      );
    if (collection === "orders" && role === "admin")
      result.items = (result.items as Order[]).map((order) =>
        projectOrderForStaff(order, session, options.warehouseIds),
      );
    if (collection === "afterSales" && options.warehouseIds)
      result.items = (result.items as AfterSale[]).map((sale) =>
        projectWarehouseSale(sql, sale, options.warehouseIds!),
      );
    if (collection === "orders" && role === "user") {
      const paymentForOrder = sql.prepare(
        `SELECT status, json_extract(data,'$.createdAt') AS createdAt,
          json_extract(data,'$.closeRequested') AS closing
        FROM production_payments WHERE order_id=? AND user_id=?
        ORDER BY status IN ('closed','failed'), rowid DESC LIMIT 1`,
      );
      result.items = (result.items as Order[]).map((order) => {
        if (
          order.status !== "pending" ||
          order.transactionMode !== "production"
        )
          return order;
        const row = paymentForOrder.get(order.id, session!.id) as
          | (Omit<CustomerPaymentState, "closeRequested"> & { closing: number })
          | undefined;
        if (!row) return order;
        return {
          ...order,
          channelPayment: {
            status: row.status,
            createdAt: row.createdAt,
            closeRequested: !!row.closing,
          },
        };
      });
    }
    if (collection === "afterSales" && role === "user") {
      const refundForSale = sql.prepare(
        `SELECT r.data FROM production_refunds r
         JOIN production_payments p ON p.id=r.payment_id
         WHERE r.after_sale_id=? AND p.user_id=? ORDER BY r.rowid DESC LIMIT 1`,
      );
      result.items = (result.items as AfterSale[]).map((sale) => {
        const row = refundForSale.get(sale.id, session!.id);
        if (!row) return sale;
        const { provider, amount, status, noTransfer } = JSON.parse(
          String(row.data),
        ) as Refund;
        return {
          ...sale,
          channelRefund: { provider, amount, status, noTransfer },
        };
      });
    }
    if (collection === "categories")
      result.items = result.items.map((value) => {
        const c = value as { id: string };
        return {
          ...c,
          productCount: (
            sql
              .prepare(
                `SELECT count(*) AS n FROM biz_products WHERE category_id=?${role === "user" ? " AND active=1" : ""}`,
              )
              .get(c.id) as { n: number }
          ).n,
        };
      });
    if (collection === "coupons")
      result.items = result.items.map((value) => {
        const c = value as { id: string };
        return {
          ...c,
          claimedCount: (
            sql
              .prepare(
                "SELECT count(*) AS n FROM biz_coupon_claims WHERE json_extract(data,'$.couponId')=?",
              )
              .get(c.id) as { n: number }
          ).n,
        };
      });
    res.json({
      ...result,
      revision: meta(sql).revision,
      related: relatedRecords(sql, collection, result.items, session, role),
    });
  });
  app.get("/api/member/points", (req, res) => {
    const session = signed(sql, req, "user");
    const balance = (
      sql
        .prepare(
          "SELECT coalesce(sum(json_extract(data,'$.delta')),0) AS balance FROM biz_points_entries WHERE user_id=?",
        )
        .get(session.id) as { balance: number }
    ).balance;
    res.json({ balance });
  });
  app.get("/api/requests/:id", (req, res) => {
    const method = z.string().min(1).max(100).parse(req.query.method),
      requestId = z.string().min(1).max(128).parse(req.params.id);
    const sessions = [
      findSession(sql, req, "user"),
      findSession(sql, req, "admin"),
    ].filter((s): s is Session => !!s);
    if (!sessions.length) throw new HttpError(401, "请先登录");
    const result = sessions
      .map(
        (s) =>
          sql
            .prepare(
              "SELECT result FROM command_results WHERE actor_id=? AND method=? AND request_id=?",
            )
            .get(s.id, method, requestId) as { result: string } | undefined,
      )
      .find(Boolean);
    res.json(
      result
        ? { found: true, result: JSON.parse(result.result) }
        : { found: false },
    );
  });
  app.get("/api/admin/staff", (req, res) => {
    demand(signed(sql, req, "admin"), "staff");
    res.json({
      items: sql
        .prepare(
          "SELECT a.id,a.username,a.name,s.staff_role AS staffRole,s.active FROM accounts a JOIN staff_access s ON s.account_id=a.id WHERE a.role='admin' ORDER BY a.created_at LIMIT 100",
        )
        .all()
        .map((v) => ({ ...v, active: !!v.active })),
    });
  });
  app.get("/api/admin/jobs", (req, res) => {
    demand(signed(sql, req, "admin"), "settings");
    const status = z
      .enum(["all", "pending", "failed", "done"])
      .parse(req.query.status ?? "all");
    const size = pageSize.parse(req.query.pageSize ?? 20);
    const requested = pageNumber.parse(req.query.page ?? 1);
    const where = status === "all" ? "" : " WHERE status=?";
    const parameters = status === "all" ? [] : [status];
    const total = Number(
      sql
        .prepare(`SELECT count(*) total FROM job_queue${where}`)
        .get(...parameters)!.total,
    );
    const pages = Math.max(1, Math.ceil(total / size)),
      page = Math.min(requested, pages);
    res.json({
      items: sql
        .prepare(
          `SELECT id,kind,status,attempts,run_after AS runAfter,last_error AS lastError,retry_version AS retryVersion FROM job_queue${where} ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?`,
        )
        .all(...parameters, size, (page - 1) * size),
      total,
      page,
      pageSize: size,
      pages,
    });
  });
  const reconciliation = createReconciliationReader(sql);
  app.get("/api/admin/reconciliation", async (req, res) => {
    demand(signed(sql, req, "admin"), "finance");
    const result = await reconciliation();
    demand(signed(sql, req, "admin"), "finance");
    res.json(result);
  });
  app.get("/api/admin/dashboard", (req, res) => {
    res.json(dashboard(sql, signed(sql, req, "admin")));
  });
}
