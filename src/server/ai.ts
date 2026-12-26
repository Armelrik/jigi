import "server-only";

/** Fournisseur d'IA (API compatible OpenAI, Groq par défaut). Facultatif : sans clé, tout reste possible à la main. */
export const aiConfig = () => (process.env.GROQ_API_KEY ? { key: process.env.GROQ_API_KEY, url: "https://api.groq.com/openai/v1", model: process.env.GROQ_MODEL || "openai/gpt-oss-120b" } : null);

/** Limite de débit du fournisseur : le travail reprendra après ce délai. */
export class AiBusy extends Error { constructor(public seconds: number) { super("IA : débit limité"); } }
const wait = (r: Response) => new AiBusy(Math.min(3600, Math.max(5, Math.ceil(Number(r.headers.get("retry-after")) || 60))));
/** Transcrit un morceau de son, avec les horaires de chaque passage. La langue est reconnue automatiquement. */
export async function transcribe(audio: Uint8Array<ArrayBuffer>): Promise<unknown> {
  const c = aiConfig(); if (!c) throw new Error("IA non configurée.");
  const f = new FormData(); f.set("file", new Blob([audio], { type: "audio/mpeg" }), "reunion.mp3"); f.set("model", process.env.GROQ_AUDIO_MODEL || "whisper-large-v3-turbo"); f.set("response_format", "verbose_json"); f.set("temperature", "0");
  const r = await fetch(`${c.url}/audio/transcriptions`, { method: "POST", headers: { authorization: `Bearer ${c.key}` }, body: f, signal: AbortSignal.timeout(90_000) });
  if (r.status === 429) throw wait(r);
  if (!r.ok) throw new Error(`IA : HTTP ${r.status}`);
  return r.json();
}

export interface AiResult { json: unknown; tokensIn: number; tokensOut: number }
/** Réponse JSON conforme au schéma, ou une erreur. Une seule reprise, sur panne passagère. */
export async function askJson(p: { system: string; user: string; name: string; schema: object; maxTokens: number; busy?: boolean }): Promise<AiResult> {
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
    if (r?.status === 429 && p.busy) throw wait(r);
    if (last || (r && r.status < 500)) throw new Error(`IA : HTTP ${r?.status ?? 0}`);
  }
}
