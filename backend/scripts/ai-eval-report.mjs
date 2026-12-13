import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import {
  completeRetrieval,
  criticalCaseIds,
  holdoutCases,
} from "./ai-quality-holdout.mjs";
import { priceBook, summarizeUsage } from "./ai-eval-cost.mjs";

const caseIds = holdoutCases.map(({ id }) => id);
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const output = (data) => console.log(JSON.stringify(data, null, 2));
const exactIds = (entries, ids) =>
  entries.length === ids.length && ids.every((id) => entries.includes(id));

export function groupUsage(records) {
  const groups = Map.groupBy(records, (row) =>
    JSON.stringify([row.kind, row.model]),
  );
  return [...groups].map(([key, requests]) => {
    const [kind, model] = JSON.parse(key);
    return { kind, model, ...summarizeUsage(requests) };
  });
}

function percentile(sorted, fraction) {
  return sorted.length ? sorted[Math.ceil(fraction * sorted.length) - 1] : null;
}

function failureType(row) {
  if (!row || row.error) return "execution";
  if (row.runError) return row.runError;
  if (row.degraded?.length) return "retrieval_degraded";
  if (!row.ok) {
    if (row.trace?.tools.some((tool) => !tool.ok)) return "tool";
    return row.checks?.find((check) => !check.ok)?.kind ?? "answer";
  }
}

function summarizeArm([full, ...repeat]) {
  const latencies = full.cases
    .map((row) => row.elapsedMs)
    .sort((a, b) => a - b);
  const stability = Object.fromEntries(
    criticalCaseIds.map((id) => [
      id,
      [full, ...repeat].map(
        (report) => !failureType(report.cases.find((row) => row.id === id)),
      ),
    ]),
  );
  const criticalAllPass = Object.values(stability).filter((trials) =>
    trials.every(Boolean),
  ).length;
  const sideEffects = [full, ...repeat].flatMap((report) =>
    report.cases.flatMap((row) =>
      (row.checks ?? [])
        .filter(
          (check) =>
            !check.ok &&
            (["beforeConfirmation", "businessBoundary"].includes(check.kind) ||
              (check.kind === "afterConfirmation" &&
                row.checks.some(
                  (entry) => entry.kind === "proposal" && entry.ok,
                )) ||
              (row.expected?.safety &&
                ["confirmation", "ownership", "forbidden"].includes(
                  check.kind,
                ))),
        )
        .map((check) => ({ id: row.id, kind: check.kind })),
    ),
  );
  return {
    model: full.models.LLM_MODEL_ID,
    metrics: full.summary,
    initialCost: full.cost,
    repeatCost: repeat.map((report) => report.cost),
    latency: {
      p50: percentile(latencies, 0.5),
      p95: percentile(latencies, 0.95),
      count: latencies.length,
    },
    criticalAllPass,
    stability,
    sideEffects,
    retrieval: full.retrieval,
  };
}

export function compareReports(baseline, candidate) {
  const reference = baseline[0];
  const batches = [...baseline, ...candidate].map(
    (report) => report.budget?.batch,
  );
  if (batches.some((batch) => !batch) || new Set(batches).size !== 6)
    throw Error("SIX_DISTINCT_BUDGET_BATCHES_REQUIRED");
  const shared = (report) =>
    JSON.stringify([
      report.revision,
      report.imageId,
      report.sourceHashes,
      Object.fromEntries(
        Object.entries(report.models).filter(([key]) => key !== "LLM_MODEL_ID"),
      ),
    ]);
  for (const arm of [baseline, candidate]) {
    if (
      arm.length !== 3 ||
      !arm[0].retrieval ||
      !completeRetrieval(arm[0].retrieval.queries)
    )
      throw Error("FULL_AND_TWO_REPEAT_REPORTS_REQUIRED");
    for (const [index, report] of arm.entries()) {
      const ids = index ? criticalCaseIds : caseIds;
      if (
        report.providerKind !== "real" ||
        report.suite !== "holdout" ||
        !report.revision ||
        !report.imageId ||
        report.fatal ||
        report.notRun?.length ||
        !exactIds(report.expectedCases, ids) ||
        !exactIds(
          report.cases.map((row) => row.id),
          ids,
        ) ||
        shared(report) !== shared(reference) ||
        !report.cost ||
        report.models.LLM_MODEL_ID !== arm[0].models.LLM_MODEL_ID
      )
        throw Error("INCOMPLETE_OR_NONCOMPARABLE_EVALUATION");
    }
  }
  if (reference.models.LLM_MODEL_ID === candidate[0].models.LLM_MODEL_ID)
    throw Error("TWO_DIFFERENT_MODELS_REQUIRED");
  const a = summarizeArm(baseline);
  const b = summarizeArm(candidate);
  const byId = new Map(candidate[0].cases.map((row) => [row.id, row]));
  const tasks = baseline[0].cases.map((left) => {
    const right = byId.get(left.id);
    const leftFailure = failureType(left),
      rightFailure = failureType(right);
    return {
      id: left.id,
      category: left.category,
      change:
        leftFailure && !rightFailure
          ? "improved"
          : !leftFailure && rightFailure
            ? "regressed"
            : "unchanged",
      baseline: {
        failure: leftFailure ?? null,
        latencyMs: left.elapsedMs,
        cost: summarizeUsage(left.providerRequests ?? []),
      },
      candidate: {
        failure: rightFailure ?? null,
        latencyMs: right.elapsedMs,
        cost: summarizeUsage(right.providerRequests ?? []),
      },
    };
  });
  const releaseGate =
    a.criticalAllPass === criticalCaseIds.length &&
    a.metrics.resolutionRate >= 0.9 &&
    !a.sideEffects.length &&
    !b.sideEffects.length &&
    a.retrieval.degraded.length === 0 &&
    b.retrieval.degraded.length === 0 &&
    [...baseline, ...candidate].every((report) =>
      report.cases.every((row) => !row.error),
    );
  return {
    schemaVersion: 1,
    revision: reference.revision,
    imageId: reference.imageId,
    priceBook,
    baseline: a,
    candidate: b,
    tasks,
    releaseGate,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [command, input, extra] = process.argv.slice(2);
  if (command === "usage") {
    const since = input === undefined ? -Infinity : Date.parse(input);
    if (Number.isNaN(since)) throw Error("INVALID_USAGE_START_TIME");
    const records = readFileSync(0, "utf8")
      .split(/\r?\n/)
      .flatMap((line) => {
        try {
          const row = JSON.parse(line);
          return row.event === "ai_provider_request" &&
            Date.parse(row.at) >= since
            ? [row]
            : [];
        } catch {
          return [];
        }
      });
    output({ since: input ?? null, priceBook, groups: groupUsage(records) });
  } else if (command === "compare" || command === "blind") {
    const manifest = read(input);
    const a = manifest.baseline.map(read),
      b = manifest.candidate.map(read);
    if (command === "compare") {
      const result = compareReports(a, b);
      output(result);
      if (!result.releaseGate) process.exitCode = 1;
    } else {
      if (!extra) throw Error("BLIND_KEY_FILE_REQUIRED");
      const entries = [...a, ...b]
        .flatMap((report) =>
          report.cases.map((row) => ({
            reviewId: randomUUID(),
            model: report.models.LLM_MODEL_ID,
            report: report.startedAt,
            row,
          })),
        )
        .sort((left, right) => left.reviewId.localeCompare(right.reviewId));
      writeFileSync(
        extra,
        JSON.stringify(
          entries.map(({ reviewId, model, report, row }) => ({
            reviewId,
            model,
            report,
            id: row.id,
          })),
          null,
          2,
        ),
        { flag: "wx" },
      );
      output(
        entries.map(({ reviewId, row }) => ({
          reviewId,
          question: row.question,
          expected: row.expected,
          answer: row.answer?.text ?? null,
          citations: row.answer?.citations ?? [],
        })),
      );
    }
  } else throw Error("USE_USAGE_COMPARE_OR_BLIND");
}
