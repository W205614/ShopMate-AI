export interface ProviderUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  cached_input_tokens?: number;
  cache_write_input_tokens?: number;
  reasoning_tokens?: number;
}

function count(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
    return value;
}

export function normalizeProviderUsage(
  data: unknown,
): ProviderUsage | undefined {
  const raw = (data as { usage?: Record<string, unknown> } | null)?.usage;
  if (!raw) return;
  const inputDetails = raw.prompt_tokens_details as Record<
    string,
    unknown
  > | null;
  const outputDetails = raw.completion_tokens_details as Record<
    string,
    unknown
  > | null;
  const input = count(raw.prompt_tokens);
  const hit = count(inputDetails?.cached_tokens ?? raw.prompt_cache_hit_tokens);
  const write = count(
    inputDetails?.cache_write_tokens ?? inputDetails?.ttl_30m_tokens,
  );
  const usage: ProviderUsage = {};
  const fields = {
    prompt_tokens: input,
    completion_tokens: count(raw.completion_tokens),
    total_tokens: count(raw.total_tokens),
    cached_input_tokens:
      input !== undefined && hit !== undefined && hit <= input
        ? hit
        : undefined,
    cache_write_input_tokens:
      input !== undefined && write !== undefined && write + (hit ?? 0) <= input
        ? write
        : undefined,
    reasoning_tokens: count(outputDetails?.reasoning_tokens),
  };
  for (const key of Object.keys(fields) as (keyof ProviderUsage)[]) {
    if (fields[key] !== undefined) usage[key] = fields[key];
  }
  return Object.keys(usage).length ? usage : undefined;
}
