import { describe, expect, test } from "bun:test";
import { foldLlmUsage, ALLOWED_LLM_PRICES, LLM_TOKEN_PATTERN, llmCostNanoUsd, llmModelOf, llmReserveNanoUsd, NO_LLM_USAGE } from "./llm";

describe("the model allow-list", () => {
  test("a priced model and its dated snapshot are allowed; anything else is not", () => {
    expect(llmModelOf("deepseek-chat")).toBe("deepseek-chat");
    expect(llmModelOf("deepseek-chat-20251001")).toBe("deepseek-chat");
    expect(llmModelOf("deepseek-chat-fast")).toBeNull();
    expect(llmModelOf("gpt-5")).toBeNull();
    expect(llmModelOf("toString")).toBeNull();
  });

  test("every price is a whole number of nano-dollars per token", () => {
    for (const price of Object.values(ALLOWED_LLM_PRICES)) {
      for (const r of [price.standard]) for (const v of [r.input, r.output, r.cacheRead, r.input * 1.25]) expect(Number.isInteger(v)).toBe(true);
    }
  });
});

describe("usage from a stream", () => {
  test("message_delta counts replace message_start's, field by field, and are never added", () => {
    const start = foldLlmUsage(NO_LLM_USAGE, { input_tokens: 1_000, output_tokens: 1, cache_read_input_tokens: 50_000, cache_creation_input_tokens: 0 });
    const delta = foldLlmUsage(start, { output_tokens: 700 });
    const again = foldLlmUsage(delta, { output_tokens: 900, input_tokens: 1_000 });
    expect(again).toEqual({ ...NO_LLM_USAGE, input: 1_000, output: 900, cacheRead: 50_000 });
  });

  test("a cache write without the 5m/1h split is charged at the 1h rate", () => {
    expect(foldLlmUsage(NO_LLM_USAGE, { cache_creation_input_tokens: 10 })).toMatchObject({ cacheWrite5m: 0, cacheWrite1h: 10 });
    expect(foldLlmUsage(NO_LLM_USAGE, { cache_creation_input_tokens: 10, cache_creation: { ephemeral_5m_input_tokens: 7, ephemeral_1h_input_tokens: 3 } })).toMatchObject({
      cacheWrite5m: 7,
      cacheWrite1h: 3,
    });
  });

  test("a malformed usage object changes nothing", () => {
    const seen = { ...NO_LLM_USAGE, input: 5 };
    expect(foldLlmUsage(seen, { input_tokens: -1 })).toBe(seen);
    expect(foldLlmUsage(seen, "nope")).toBe(seen);
  });
});

describe("cost", () => {
  test("deepseek-chat: input, cache writes, cache reads, output and web searches at list price", () => {
    const usage = { input: 1_000_000, output: 1_000_000, cacheWrite5m: 1_000_000, cacheWrite1h: 1_000_000, cacheRead: 1_000_000, webSearches: 3, fast: false, geoPinned: false };
    // perMTok(0.28,0.42,0.028) => input 280, output 420, cacheRead 28 (nano per token)
    // input: 1M*280=280M, cacheWrite5m:1M*280*1.25=350M, cacheWrite1h:1M*280*2=560M, cacheRead:1M*28=28M, output:1M*420=420M => 1_638_000_000
    // web searches: 3*10_000_000=30_000_000 => total 1_668_000_000
    expect(llmCostNanoUsd("deepseek-chat", usage)).toBe(1_668_000_000);
  });

  test("fast mode doubles the token price", () => {
    expect(llmCostNanoUsd("deepseek-chat", { ...NO_LLM_USAGE, output: 1_000, fast: true })).toBe(2 * llmCostNanoUsd("deepseek-chat", { ...NO_LLM_USAGE, output: 1_000 }));
  });

  test("inference in one geography bills 1.1x the tokens, also with fast mode, and global bills list price", () => {
    const usage = { ...NO_LLM_USAGE, input: 1_000, output: 1_000, cacheRead: 3_000 };
    const list = llmCostNanoUsd("deepseek-chat", usage);
    expect(llmCostNanoUsd("deepseek-chat", { ...usage, geoPinned: true })).toBe((list * 11) / 10);
    expect(llmCostNanoUsd("deepseek-chat", { ...usage, geoPinned: true, fast: true })).toBe((list * 22) / 10);
    expect(foldLlmUsage(NO_LLM_USAGE, { output_tokens: 1, inference_geo: "us" }).geoPinned).toBe(true);
    expect(foldLlmUsage(NO_LLM_USAGE, { output_tokens: 1, inference_geo: "global" }).geoPinned).toBe(false);
    expect(foldLlmUsage({ ...NO_LLM_USAGE, geoPinned: true }, { output_tokens: 2 }).geoPinned, "a delta without inference_geo keeps message_start's").toBe(true);
  });

  const TEXT_ONLY = { bodyBytes: 0, maxTokens: 0, fast: false, images: 0, documents: 0 };
  const writtenToCache = (model: "deepseek-chat" | "deepseek-reasoner", tokens: number, output = 1) => llmCostNanoUsd(model, { ...NO_LLM_USAGE, cacheWrite1h: tokens, output });

  test("the reserve covers the call it reserves for", () => {
    const reserve = llmReserveNanoUsd("deepseek-chat", { ...TEXT_ONLY, bodyBytes: 48_000, maxTokens: 128_000 });
    const billed = llmCostNanoUsd("deepseek-chat", { ...NO_LLM_USAGE, input: 16_000, output: 128_000 });
    expect(reserve).toBeGreaterThan(billed);
  });

  test("a base64 image reserves the most an image costs after the resize, however few bytes it is", () => {
    const reserve = llmReserveNanoUsd("deepseek-chat", { ...TEXT_ONLY, bodyBytes: 200, maxTokens: 1, images: 2 });
    expect(reserve).toBeGreaterThanOrEqual(writtenToCache("deepseek-chat", 2 * 5_000));
  });

  test("a base64 document reserves the whole context window, as a few hundred bytes can hold hundreds of pages", () => {
    expect(llmReserveNanoUsd("deepseek-chat", { ...TEXT_ONLY, bodyBytes: 300, maxTokens: 1, documents: 1 })).toBe(writtenToCache("deepseek-chat", 128_000));
    expect(llmReserveNanoUsd("deepseek-reasoner", { ...TEXT_ONLY, bodyBytes: 300, maxTokens: 1, documents: 3 })).toBe(writtenToCache("deepseek-reasoner", 128_000));
  });

  test("the prompt side of the reserve stops at the model's context window, which no call's input can pass", () => {
    expect(llmReserveNanoUsd("deepseek-chat", { ...TEXT_ONLY, bodyBytes: 32 * 1024 * 1024, maxTokens: 1, images: 100 })).toBe(writtenToCache("deepseek-chat", 128_000));
  });
});

test("the token pattern finds a token inside other text", () => {
  const token = `sft1.am9iOjEjdDE.${"A".repeat(43)}`;
  expect(`leaked: ${token}!`.match(LLM_TOKEN_PATTERN)?.[0]).toBe(token);
});