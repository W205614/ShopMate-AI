import { catalogApi } from "../src/catalog";
import { openDatabase, readDatabase, writeDatabase } from "../src/database";
import { context } from "../src/repository";
import { warehouseApi } from "../src/warehouses";
import { defaultWarehouseId } from "../../shared/domain/warehouses";
import { availableStock } from "../src/commerce-rules";
import { retrieveKnowledge } from "../src/ai/ai-knowledge";
// @ts-expect-error Native mjs test data shared with the Node evaluation CLI.
import { retrievalProbes } from "./ai-quality-holdout.mjs";

if (
  process.env.SHOPMATE_ENV !== "acceptance" ||
  process.env.AI_ACCEPTANCE_ALLOWED !== "1"
)
  throw Error("ISOLATED_AI_FIXTURES_ONLY");

const sql = openDatabase(process.env.DATABASE_PATH ?? "data/shopmate.sqlite");
try {
  if (process.argv[2] === "warehouses") {
    const db = readDatabase(sql);
    const product = db.products.find((entry) => entry.id === "p01")!;
    const [deliverable, other] = product.skus;
    const parcelProduct = db.products.find((entry) => entry.id === "p02")!;
    const parcelSku = parcelProduct.skus[0]!;
    const first = db.warehouses!.find(
      (warehouse) => warehouse.id === defaultWarehouseId,
    )!;
    if (db.warehouses!.some((warehouse) => warehouse.name === "合成配送仓"))
      throw Error("WAREHOUSE_EVALUATION_REQUIRES_FRESH_DATA");
    product.name = "合成验收保温杯";
    product.description = "用于通勤的真空保温杯";
    product.material = "不锈钢";
    Object.assign(deliverable, { name: "浅蓝款", price: 6900 });
    Object.assign(other, { name: "灰色款", price: 5900 });
    writeDatabase(sql, db);
    const admin = {
      id: "quality-owner",
      name: "合成评测店主",
      role: "admin" as const,
      staffRole: "owner" as const,
    };
    await context.run({ sql, user: null, admin }, async () => {
      await warehouseApi.saveWarehouse({ ...first, provinces: ["上海市"] });
      const east = await warehouseApi.saveWarehouse({
        name: "合成配送仓",
        provinces: ["上海市", "广东省"],
        priority: 10,
        acceptsOrders: true,
      });
      await catalogApi.adjustStock(
        product.id,
        deliverable.id,
        2,
        0,
        "合成验收盘点",
        {
          mode: "count",
          requestId: "quality-model-fixture",
          expectedStock: deliverable.stock,
        },
      );
      await catalogApi.adjustStock(
        product.id,
        deliverable.id,
        2,
        0,
        "合成验收入库",
        {
          warehouseId: east.id,
          requestId: "quality-model-destination",
        },
      );
      await catalogApi.adjustStock(
        parcelProduct.id,
        parcelSku.id,
        1,
        0,
        "合成分包盘点",
        {
          mode: "count",
          requestId: "quality-parcel-fixture",
          expectedStock: parcelSku.stock,
        },
      );
      await catalogApi.adjustStock(
        parcelProduct.id,
        parcelSku.id,
        1,
        0,
        "合成分包入库",
        {
          warehouseId: east.id,
          requestId: "quality-parcel-destination",
        },
      );
    });
    const current = readDatabase(sql);
    if (
      availableStock(current, product.id, deliverable.id, undefined, {
        region: "广东省",
      }) !== 2 ||
      availableStock(current, product.id, other.id, undefined, {
        region: "广东省",
      }) !== 0
    )
      throw Error("WAREHOUSE_EVALUATION_FIXTURE_MISMATCH");
    console.log(
      JSON.stringify({ deliverable: deliverable.id, blocked: other.id }),
    );
  } else if (process.argv[2] === "rag") {
    const documents = JSON.parse(process.argv[3]!) as Record<
      string,
      { id: string; version: number }
    >;
    const chunks = sql.prepare(
      "SELECT id, text FROM ai_knowledge_chunks WHERE document_id=? AND version=?",
    );
    for (const [question, key, needle] of retrievalProbes) {
      const { id, version } = documents[key]!;
      const gold = chunks
        .all(id, version)
        .flatMap((chunk) =>
          String(chunk.text).includes(needle) ? [String(chunk.id)] : [],
        );
      if (!gold.length) throw Error("RAG_GOLD_CHUNK_MISSING");
      const result = await retrieveKnowledge(
        sql,
        question,
        undefined,
        (ranks) => {
          console.log(
            JSON.stringify({ evaluation: "rag", question, gold, ...ranks }),
          );
        },
      );
      if (result.degraded.length)
        console.log(
          JSON.stringify({
            evaluation: "rag_degraded",
            question,
            reasons: result.degraded,
          }),
        );
    }
  } else throw Error("UNKNOWN_AI_FIXTURE");
} finally {
  sql.close();
}
