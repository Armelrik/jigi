"use client";
import { Dices } from "lucide-react";
import { useState } from "react";
import { AvatarLook, COLORS, SKINS } from "@/components/avatar-look";
import { ErrorNote, Modal } from "@/components/ui";
import { PARTS, randomAvatar, readAvatar, writeAvatar, type Part } from "@/domain/avatar";
import { api, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

const KEY = "jigi-avatar", TITLES: Record<Part, string> = { skin: "Peau", hair: "Coiffure", face: "Visage", outfit: "Tenue", color: "Couleur" };
/** Invité sans compte : le choix reste dans son navigateur. */
export const guestAvatar = () => { try { return readAvatar(localStorage.getItem(KEY)) ? localStorage.getItem(KEY) : null; } catch { return null; } };
async function save(code: string | null, member: boolean) {
  if (member) return void (await api("/me", "PATCH", { avatar: code }));
  try { if (code) localStorage.setItem(KEY, code); else localStorage.removeItem(KEY); } catch { /* stockage refusé */ }
}
export function AvatarPicker({ value, member, onClose, onDone }: { value: string | null; member: boolean; onClose: () => void; onDone: (code: string | null) => void }) {
  const [code, setCode] = useState(() => (readAvatar(value) ? value! : randomAvatar())), [busy, setBusy] = useState(false), [error, setError] = useState(""), look = readAvatar(code)!;
  const done = async (v: string | null) => { setBusy(true); setError(""); try { await save(v, member); onDone(v); } catch (e) { setError(message(e)); setBusy(false); } };
  return <Modal title={t("Mon avatar")} onClose={onClose}><div className="space-y-4">
    <div className="sticky -top-5 z-10 -mx-5 -mt-2 flex items-center gap-4 border-b border-line bg-surface px-5 py-3"><AvatarLook code={code} speaking className="h-28 w-28 shrink-0" /><div className="space-y-3"><p className="text-sm text-ink-muted">{t("Affiché quand votre caméra est coupée. Il s'anime quand vous parlez.")}</p><button type="button" className="btn-soft py-1.5" onClick={() => setCode(randomAvatar())}><Dices className="h-4 w-4" />{t("Au hasard")}</button></div></div>
    {(Object.keys(PARTS) as Part[]).map((k) => <fieldset key={k}><legend className="mb-1.5 text-sm font-medium">{t(TITLES[k])}</legend><div className="flex flex-wrap gap-2">{Array.from({ length: PARTS[k] }, (_, i) => {
      const on = look[k] === i, tone = k === "skin" ? SKINS[i]![0] : k === "color" ? COLORS[i]![0] : null;
      return <button key={i} type="button" aria-pressed={on} aria-label={`${t(TITLES[k])} ${i + 1}`} onClick={() => setCode(writeAvatar({ ...look, [k]: i }))} className={cn("rounded-full border border-line p-0.5 outline-offset-2", on && "ring-2 ring-brand-500")}>{tone ? <span className="block h-9 w-9 rounded-full" style={{ background: tone }} /> : <AvatarLook plain code={writeAvatar({ ...look, [k]: i })} className="h-12 w-12" />}</button>; })}</div></fieldset>)}
    <ErrorNote>{error}</ErrorNote><button type="button" className="btn-primary w-full" disabled={busy} onClick={() => void done(code)}>{t("Utiliser cet avatar")}</button>
    {value && <button type="button" className="btn-soft w-full" disabled={busy} onClick={() => void done(null)}>{t("Revenir à ma photo ou à mes initiales")}</button>}
  </div></Modal>;
}
