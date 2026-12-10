import { normalizeProviderUsage } from "../src/ai/ai-usage.ts";

// USD per million tokens also equals micro-USD per token.
export const priceBook = {
  verifiedAt: "2026-12-10",
  currency: "USD",
  models: {
    "gpt-6-luna": {
      kind: "chat",
      input: 0.1,
      hit: 0.01,
      write: 0.125,
      output: 0.5,
      source: "https://developers.openai.com/api/docs/models/gpt-6-luna",
    },
    "gpt-6-sol": {
      kind: "chat",
      input: 2,
      hit: 0.2,
      write: 2.5,
      output: 10,
      source: "https://developers.openai.com/api/docs/models/gpt-6-sol",
    },
    "text-embedding-3-large": {
      kind: "embedding",
      input: 0.13,
      source:
        "https://developers.openai.com/api/docs/models/text-embedding-3-large",
    },
    "BAAI/bge-reranker-v2-m3": {
      kind: "rerank",
      request: 0,
      source: "https://www.siliconflow.cn/pricing",
    },
  },
};

export function providerUsage(data) {
  return normalizeProviderUsage(data) ?? "unknown";
}

export function requestCost({ model, kind, usage }) {
  const rate = priceBook.models[model];
  if (
    !rate ||
    (rate.kind !== kind && !(kind === "vision" && rate.kind === "chat"))
  )
    return null;
  if (rate.request !== undefined) return rate.request;
  if (!Number.isSafeInteger(usage?.prompt_tokens)) return null;
  if (kind === "embedding") return Math.ceil(usage.prompt_tokens * rate.input);
  if (!Number.isSafeInteger(usage.completion_tokens)) return null;
  const hit = usage.cached_input_tokens ?? 0;
  const write = usage.cache_write_input_tokens ?? 0;
  const inputMultiplier = usage.prompt_tokens > 272000 ? 2 : 1;
  const outputMultiplier = usage.prompt_tokens > 272000 ? 1.5 : 1;
  return Math.ceil(
    inputMultiplier *
      ((usage.prompt_tokens - hit - write) * rate.input +
        hit * rate.hit +
        write * rate.write) +
      outputMultiplier * usage.completion_tokens * rate.output,
  );
}

export function reserveCost(kind, payload, bytes) {
  const rate = priceBook.models[payload.model];
  if (rate?.kind !== kind || bytes > 100000)
    throw Error("ACCEPTANCE_UNPRICED_REQUEST");
  if (rate.request !== undefined) return rate.request;
  if (kind === "embedding") {
    if (
      !Array.isArray(payload.input) ||
      payload.input.some((item) => typeof item !== "string")
    )
      throw Error("ACCEPTANCE_UNPRICED_REQUEST");
    return Math.ceil(bytes * rate.input);
  }
  const limit = payload.max_completion_tokens;
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 4096 ||
    payload.stream !== false ||
    !Array.isArray(payload.messages) ||
    payload.messages.some(
      (m) => typeof m?.content !== "string" && m?.content !== null,
    ) ||
    (payload.service_tier !== undefined &&
      payload.service_tier !== "default") ||
    payload.prompt_cache_retention !== undefined
  )
    throw Error("ACCEPTANCE_UNPRICED_REQUEST");
  // Count every request byte as an input token, including tool schemas. Add room
  // for provider message framing and charge at the undiscounted write rate.
  return Math.ceil((bytes + 8192) * rate.write + limit * rate.output);
}

export function summarizeUsage(requests) {
  const fields = [
    "prompt_tokens",
    "completion_tokens",
    "total_tokens",
    "cached_input_tokens",
    "cache_write_input_tokens",
    "reasoning_tokens",
  ];
  const counts = Object.fromEntries(
    fields.map((key) => [key, { known: 0, tokens: 0 }]),
  );
  let estimatedMicros = 0;
  let priced = 0;
  let failures = 0;
  for (const request of requests) {
    for (const key of fields) {
      const value = request.usage?.[key];
      if (Number.isSafeInteger(value)) {
        counts[key].known++;
        counts[key].tokens += value;
      }
    }
    const cost = requestCost(request);
    if (cost !== null) {
      estimatedMicros += cost;
      priced++;
    }
    if (
      !Number.isInteger(request.status) ||
      request.status < 200 ||
      request.status >= 300 ||
      request.errorCode
    )
      failures++;
  }
  return {
    requests: requests.length,
    failures,
    tokens: counts,
    priced,
    unpriced: requests.length - priced,
    estimatedMicros,
  };
}
