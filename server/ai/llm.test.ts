import { expect, test } from "vitest";
import { llmFromEnv } from "./llm.js";

const env = { LLM_BASE_URL: "https://models.example/api/v1/", LLM_API_KEY: "k", LLM_MODEL: "m" };

test("no model without all three settings", () => {
  expect(llmFromEnv({ LLM_BASE_URL: "x", LLM_API_KEY: "k" })).toBeNull();
});

test("sends a chat completion and returns the reply, and a refusal throws", async () => {
  let sent: { url: string; init: RequestInit } | undefined;
  const ok = (async (url: string, init: RequestInit) => ((sent = { url, init }), Response.json({ choices: [{ message: { content: "hello" } }] }))) as typeof fetch;
  expect(await llmFromEnv(env, ok)!.complete("rules", "facts")).toBe("hello");
  expect(sent!.url).toBe("https://models.example/api/v1/chat/completions");
  expect(sent!.init.headers).toMatchObject({ Authorization: "Bearer k" });
  expect(JSON.parse(sent!.init.body as string)).toMatchObject({ model: "m", messages: [{ role: "system", content: "rules" }, { role: "user", content: "facts" }] });
  const limited = (async () => new Response("slow down", { status: 429 })) as typeof fetch;
  await expect(llmFromEnv(env, limited)!.complete("a", "b")).rejects.toThrow("429");
});
