import "server-only";

/** Fournisseur d'IA (API compatible OpenAI, Groq par défaut). Facultatif : sans clé, tout reste possible à la main. */
export const aiConfig = () => (process.env.GROQ_API_KEY ? { key: process.env.GROQ_API_KEY, url: "https://api.groq.com/openai/v1", model: process.env.GROQ_MODEL || "openai/gpt-oss-120b" } : null);

export interface AiResult { json: unknown; tokensIn: number; tokensOut: number }
/** Réponse JSON conforme au schéma, ou une erreur. Une seule reprise, sur panne passagère. */
export async function askJson(p: { system: string; user: string; name: string; schema: object; maxTokens: number }): Promise<AiResult> {
  const c = aiConfig();
  if (!c) throw new Error("IA non configurée.");
  for (let last = false; ; last = true) {
    const r = await fetch(`${c.url}/chat/completions`, {
      method: "POST", signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${c.key}`, "content-type": "application/json" },
      body: JSON.stringify({ model: c.model, temperature: 0.2, max_completion_tokens: p.maxTokens, ...(c.model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {}), messages: [{ role: "system", content: p.system }, { role: "user", content: p.user }], response_format: { type: "json_schema", json_schema: { name: p.name, strict: true, schema: p.schema } } }),
    }).catch((e: Error) => { if (last) throw e; return null; });
    if (r?.ok) {
      const d = (await r.json()) as { choices: { message: { content: string } }[]; usage?: { prompt_tokens: number; completion_tokens: number } };
      return { json: JSON.parse(d.choices[0]?.message.content ?? "null"), tokensIn: d.usage?.prompt_tokens ?? 0, tokensOut: d.usage?.completion_tokens ?? 0 };
    }
    if (last || (r && r.status < 500)) throw new Error(`IA : HTTP ${r?.status ?? 0}`);
  }
}
