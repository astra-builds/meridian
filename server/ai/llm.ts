/* Any OpenAI-compatible chat endpoint. Without all three settings there is no
   model and every task uses its template. */
export type Llm = { model: string; complete: (system: string, user: string) => Promise<string> };

export function llmFromEnv(env = process.env, send: typeof fetch = fetch): Llm | null {
  const { LLM_BASE_URL: base, LLM_API_KEY: key, LLM_MODEL: model } = env;
  if (!base || !key || !model) return null;
  /* Both tasks are short rewording. On OpenRouter, hidden reasoning is switched
     off so free models answer inside the timeout. */
  const extra = new URL(base).hostname === "openrouter.ai" ? { reasoning: { enabled: false } } : {};
  return {
    model,
    async complete(system, user) {
      const response = await send(`${base.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model, ...extra, temperature: 0.3, max_tokens: 1500, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`Model request failed with ${response.status}`);
      const body = (await response.json()) as { choices?: { message?: { content?: string } }[] };
      return body.choices?.[0]?.message?.content ?? "";
    },
  };
}
