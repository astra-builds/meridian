/* Any OpenAI-compatible chat endpoint. Without all three settings there is no
   model and every task uses its template. */
export type Llm = {
  model: string;
  complete: (system: string, user: string) => Promise<string>;
  /** Reads a photo. Its own model: the text model invented Bangla figures. */
  see?: { model: string; read: (system: string, user: string, image: string) => Promise<string> };
};

export function llmFromEnv(env = process.env, send: typeof fetch = fetch): Llm | null {
  const { LLM_BASE_URL: base, LLM_API_KEY: key, LLM_MODEL: model } = env;
  if (!base || !key || !model) return null;
  /* Both tasks are short rewording. On OpenRouter, hidden reasoning is switched
     off so free models answer inside the timeout. */
  const extra = new URL(base).hostname === "openrouter.ai" ? { reasoning: { enabled: false } } : {};
  const ask = async (body: object, system: string, content: unknown, timeout: number) => {
    const response = await send(`${base.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, messages: [{ role: "system", content: system }, { role: "user", content }] }),
      signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok) throw new Error(`Model request failed with ${response.status}`);
    const reply = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    return reply.choices?.[0]?.message?.content ?? "";
  };
  const eyes = env.LLM_VISION_MODEL;
  return {
    model,
    complete: (system, user) => ask({ model, ...extra, temperature: 0.3, max_tokens: 1500 }, system, user, 15_000),
    ...(eyes
      ? {
          see: {
            model: eyes,
            /* The photo model needs some reasoning, and more time. */
            read: (system: string, user: string, image: string) =>
              ask({ model: eyes, ...(new URL(base).hostname === "openrouter.ai" ? { reasoning: { effort: "low" } } : {}), temperature: 0, max_tokens: 4000 }, system, [{ type: "text", text: user }, { type: "image_url", image_url: { url: image } }], 40_000),
          },
        }
      : {}),
  };
}
