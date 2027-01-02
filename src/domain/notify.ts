import { plainText } from "./text";

export type NotifyLevel = "ALL" | "DIRECT" | "NONE";
/** Faut-il alerter cette personne ? « Ne pas déranger » l'emporte sur tout, appels compris. */
export function wantsPush(p: { level: NotifyLevel; presence: "AUTO" | "BUSY" | "DND" }, e: { kind: "MESSAGE" | "CALL" | "MEETING"; dm?: boolean; mentioned?: boolean }): boolean {
  if (p.presence === "DND" || p.level === "NONE") return false;
  return p.level === "ALL" || e.kind !== "MESSAGE" || !!e.dm || !!e.mentioned;
}

export interface PushPayload { title: string; body: string; url: string; tag: string }
/** Le texte du message n'apparaît que si la personne l'a demandé : un écran verrouillé est lisible par d'autres. */
export function messagePush(m: { sender: string; channel: string | null; body: string; mentioned: boolean; /** Texte propre à une annonce ou à un problème signalé. */ label?: string; call: boolean; preview: boolean }, t: (s: string) => string = (s) => s): Pick<PushPayload, "title" | "body"> {
  const text = plainText(m.body);
  return {
    title: m.channel ? `${m.sender} · #${m.channel}` : m.sender,
    body: m.call ? `${t(text)} ${t("en cours")}` : m.preview ? (text.length > 140 ? `${text.slice(0, 139)}…` : text) : m.label ? t(m.label) : m.mentioned ? t("Vous a mentionné") : t("Nouveau message"),
  };
}

/** Services de notification des navigateurs. Le serveur n'écrit à aucune autre adresse, même fournie par un client. */
const HOSTS = [/^fcm\.googleapis\.com$/, /^([\w-]+\.)*push\.services\.mozilla\.com$/, /^([\w-]+\.)*notify\.windows\.com$/, /^([\w-]+\.)*push\.apple\.com$/];
export function allowedPushEndpoint(raw: string, testOrigin?: string): boolean {
  if (!URL.canParse(raw)) return false;
  const u = new URL(raw);
  if (testOrigin && u.origin === testOrigin) return true;
  return u.protocol === "https:" && !u.port && !u.username && !u.password && HOSTS.some((h) => h.test(u.hostname));
}

export type PushTarget = { org: string; to: "call" | "conversation" | "meeting"; id: string } | { org: string; to: "agenda" | "daily" | "messages" | "home" };
/** Adresse portée par une notification (/ouvrir?espace=…&vers=…), traduite en écran de l'application. */
export function pushTarget(url: string | undefined): PushTarget | null {
  const q = new Map((url?.split("?")[1] ?? "").split("&").map((x) => x.split("=").map(decodeURIComponent) as [string, string])), org = q.get("espace") ?? "", to = q.get("vers") ?? "";
  const hit = (re: RegExp) => re.exec(to)?.[1];
  const call = hit(/^\/r\/([\w-]{22})$/), conversation = hit(/^\/messages\/([0-9a-f-]{36})$/), meeting = hit(/^\/reunions\/([0-9a-f-]{36})$/);
  if (!org) return null;
  if (call) return { org, to: "call", id: call };
  if (conversation) return { org, to: "conversation", id: conversation };
  if (meeting) return { org, to: "meeting", id: meeting };
  return { org, to: to === "/reunions" ? "agenda" : to === "/daily" ? "daily" : to === "/messages" ? "messages" : "home" };
}
