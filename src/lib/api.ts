import { t } from "@/lib/i18n";
export class RequestError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }
/** Appel de l'API. status 0 = pas de réseau : l'envoi peut être rejoué. */
export async function api<T = unknown>(path: string, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" = "GET", body?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(`/api/v1${path}`, { method, cache: "no-store", ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) }); }
  catch { throw new RequestError(0, "offline", t("Pas de connexion. Vérifiez votre réseau.")); }
  const j = await r.json().catch(() => null);
  if (r.status === 401 && j?.code === "unauthenticated" && typeof location !== "undefined" && !location.pathname.startsWith("/r/")) location.href = "/connexion";
  if (!r.ok) throw new RequestError(r.status, j?.code ?? "error", j?.message ?? t("Une erreur est survenue."));
  return j as T;
}
export const get = <T,>(path: string) => api<T>(path);
export const message = (e: unknown) => (e instanceof Error ? e.message : t("Une erreur est survenue."));
