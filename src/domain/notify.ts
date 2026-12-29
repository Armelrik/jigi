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
