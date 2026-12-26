import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? "https://jigi.erpkudi.com").replace(/\/$/, "");
const KEY = "jigi-session";
let token: string | null = null, onExpired = () => {};

export const setExpiredHandler = (fn: () => void) => { onExpired = fn; };
export async function restoreToken() { token = await SecureStore.getItemAsync(KEY); return !!token; }
/** Jeton conservé dans le trousseau chiffré du téléphone. */
export async function storeToken(t: string | null) { token = t; if (t) await SecureStore.setItemAsync(KEY, t); else await SecureStore.deleteItemAsync(KEY); }

export class RequestError extends Error { constructor(public status: number, message: string, public code = "error") { super(message); } }
export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20_000);
  try {
    const r = await fetch(`${API_URL}/api/v1${path}`, { method, signal: ctl.signal, headers: { accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = (await r.json().catch(() => null)) as { message?: string; code?: string } | null;
    if (r.status === 401 && token) onExpired();
    if (!r.ok) throw new RequestError(r.status, data?.message ?? "Une erreur est survenue. Réessayez.", data?.code);
    return data as T;
  } catch (e) {
    if (e instanceof RequestError) throw e;
    throw new RequestError(0, "Pas de connexion. Vérifiez votre réseau.");
  } finally { clearTimeout(timer); }
}
