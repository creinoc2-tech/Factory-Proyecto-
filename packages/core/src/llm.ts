import { z } from "zod";

interface NanoUsdPerToken {
  input: number;
  output: number;
  cacheRead: number;
}

interface ModelPrice {
  contextTokens: number;
  standard: NanoUsdPerToken;
  longPrompt?: { aboveTokens: number; rate: NanoUsdPerToken };
}

const perMTok = (input: number, output: number, cacheRead = input / 10): NanoUsdPerToken => ({ input: input * 1_000, output: output * 1_000, cacheRead: cacheRead * 1_000 });

const MILLION = 1_000_000;

/** DeepSeek's list prices in USD per million tokens and context windows (Anthropic-compatible endpoint). */
export const ALLOWED_LLM_PRICES = {
  "deepseek-chat": { contextTokens: 128_000, standard: perMTok(0.28, 0.42, 0.028) },
  "deepseek-reasoner": { contextTokens: 128_000, standard: perMTok(0.28, 0.42, 0.028) },
  "deepseek-flash": { contextTokens: MILLION, standard: perMTok(0.14, 0.28, 0.014) },
  "deepseek-v4-pro": { contextTokens: MILLION, standard: perMTok(1, 3, 0.1) },
} as const satisfies Record<string, ModelPrice>;

export type LlmModel = keyof typeof ALLOWED_LLM_PRICES;

const WEB_SEARCH_NANO_USD = 10_000_000;
const FAST_MULTIPLIER = 2;
const GEO_PINNED_PERCENT = 110;
const CACHE_WRITE_5M = 1.25;
const CACHE_WRITE_1H = 2;
const ESTIMATED_TEXT_BYTES_PER_TOKEN = 3;
/** The most an image costs after Anthropic's resize: 3.75 MP at 750 px per token, above the 4784 documented for the high-res models. */
const IMAGE_TOKENS = 5_000;

/** A dated snapshot id such as `claude-haiku-4-5-20251001` prices as its model. */
export function llmModelOf(model: string): LlmModel | null {
  const bare = model.replace(/-\d{8}$/, "");
  return Object.hasOwn(ALLOWED_LLM_PRICES, bare) ? (bare as LlmModel) : null;
}

/** What one Messages call bills. Each field is the last value Anthropic reported, never a sum. */
export interface LlmUsage {
  input: number;
  output: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
  webSearches: number;
  fast: boolean;
  geoPinned: boolean;
}

export const NO_LLM_USAGE: LlmUsage = { input: 0, output: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0, webSearches: 0, fast: false, geoPinned: false };

const count = z.number().int().nonnegative();
const WireUsage = z.looseObject({
  input_tokens: count.nullish(),
  output_tokens: count.nullish(),
  cache_creation_input_tokens: count.nullish(),
  cache_read_input_tokens: count.nullish(),
  cache_creation: z.looseObject({ ephemeral_5m_input_tokens: count.nullish(), ephemeral_1h_input_tokens: count.nullish() }).nullish(),
  server_tool_use: z.looseObject({ web_search_requests: count.nullish() }).nullish(),
  speed: z.string().nullish(),
  inference_geo: z.string().nullish(),
});

/**
 * Folds one usage object (a response's `usage`, `message_start.message.usage` or `message_delta.usage`) over what
 * was seen before. A stream reports cumulative counts, so a present field replaces the earlier value. A cache write
 * without the 5 min / 1 h split is charged at the 1 h rate: over-count rather than under-count.
 */
export function foldLlmUsage(seen: LlmUsage, raw: unknown): LlmUsage {
  const parsed = WireUsage.safeParse(raw);
  if (!parsed.success) return seen;
  const u = parsed.data;
  const split = u.cache_creation;
  const written = u.cache_creation_input_tokens;
  let cacheWrite5m = seen.cacheWrite5m;
  let cacheWrite1h = seen.cacheWrite1h;
  if (split && (split.ephemeral_5m_input_tokens != null || split.ephemeral_1h_input_tokens != null)) {
    cacheWrite5m = split.ephemeral_5m_input_tokens ?? 0;
    cacheWrite1h = split.ephemeral_1h_input_tokens ?? 0;
  } else if (written != null) {
    cacheWrite5m = 0;
    cacheWrite1h = written;
  }
  return {
    input: u.input_tokens ?? seen.input,
    output: u.output_tokens ?? seen.output,
    cacheWrite5m,
    cacheWrite1h,
    cacheRead: u.cache_read_input_tokens ?? seen.cacheRead,
    webSearches: u.server_tool_use?.web_search_requests ?? seen.webSearches,
    fast: u.speed != null ? u.speed === "fast" : seen.fast,
    geoPinned: u.inference_geo != null ? u.inference_geo !== "global" : seen.geoPinned,
  };
}

const rateFor = (model: LlmModel, promptTokens: number): NanoUsdPerToken => {
  const price: ModelPrice = ALLOWED_LLM_PRICES[model];
  return price.longPrompt && promptTokens > price.longPrompt.aboveTokens ? price.longPrompt.rate : price.standard;
};

function tokensNanoUsd(r: NanoUsdPerToken, usage: LlmUsage): number {
  const tokens = usage.input * r.input + usage.cacheWrite5m * r.input * CACHE_WRITE_5M + usage.cacheWrite1h * r.input * CACHE_WRITE_1H + usage.cacheRead * r.cacheRead + usage.output * r.output;
  return Math.ceil((tokens * (usage.fast ? FAST_MULTIPLIER : 1) * (usage.geoPinned ? GEO_PINNED_PERCENT : 100)) / 100);
}

export function llmCostNanoUsd(model: LlmModel, usage: LlmUsage): number {
  return tokensNanoUsd(rateFor(model, usage.input + usage.cacheWrite5m + usage.cacheWrite1h + usage.cacheRead), usage) + usage.webSearches * WEB_SEARCH_NANO_USD;
}

export interface LlmCallShape {
  bodyBytes: number;
  maxTokens: number;
  fast: boolean;
  images: number;
  documents: number;
}

export function llmReserveNanoUsd(model: LlmModel, call: LlmCallShape): number {
  const price: ModelPrice = ALLOWED_LLM_PRICES[model];
  const prompt = Math.ceil(call.bodyBytes / ESTIMATED_TEXT_BYTES_PER_TOKEN) + call.images * IMAGE_TOKENS + call.documents * price.contextTokens;
  const usage = { ...NO_LLM_USAGE, cacheWrite1h: Math.min(prompt, price.contextTokens), output: call.maxTokens, fast: call.fast };
  return Math.max(...[price.standard, ...(price.longPrompt ? [price.longPrompt.rate] : [])].map((rate) => tokensNanoUsd(rate, usage)));
}

export const nanoUsdToUsd = (nano: number): number => nano / 1e9;

/** The shape of a per-turn LLM token (`sft1.<turn id, base64url>.<HMAC-SHA256, base64url>`), for scans that look for one. */
export const LLM_TOKEN_PATTERN = /sft1\.[A-Za-z0-9_-]{1,270}\.[A-Za-z0-9_-]{43}/;
