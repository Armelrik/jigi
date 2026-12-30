"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { useApp, useConversations, usePeople, useChatPath } from "@/components/shell/context";
import { Avatar, ErrorNote, Field, Modal } from "@/components/ui";
import { api, message } from "@/lib/api";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

type Tab = "DM" | "GROUP" | "CHANNEL";
/** `start` : personnes déjà choisies, quand on ouvre un groupe depuis une discussion privée. */
export function NewConversation({ onClose, start }: { onClose: () => void; start?: string[] }) {
  const { me } = useApp(), { data: people = [] } = usePeople(), { mutate } = useConversations(), router = useRouter();
  const [tab, setTab] = useState<Tab>(start ? "GROUP" : "DM"), [name, setName] = useState(""), [topic, setTopic] = useState(""), [priv, setPriv] = useState(false), [picked, setPicked] = useState<string[]>(start ?? []), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const to = useChatPath();
  const create = async (body: object) => { setBusy(true); setError(""); try { const { id } = await api<{ id: string }>("/conversations", "POST", body); await mutate(); onClose(); router.push(to.one(id)); } catch (e) { setError(message(e)); setBusy(false); } };
  const others = people.filter((p) => p.id !== me.membershipId);
  return (
    <Modal title={t("Nouvelle conversation")} onClose={onClose}>
      <div className="mb-4 grid grid-cols-3 gap-1 rounded-lg bg-surface-muted p-1 text-sm font-medium">{(["DM", "GROUP", "CHANNEL"] as const).map((k) => <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={cn("rounded-md py-2", tab === k && "bg-surface shadow-sm")}>{k === "DM" ? t("Discussion") : k === "GROUP" ? t("Groupe") : t("Canal")}</button>)}</div>
      {tab === "DM" ? (
        <div className="space-y-1">{others.map((p) => <button key={p.id} disabled={busy} onClick={() => create({ kind: "DM", memberId: p.id })} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-surface-muted"><Avatar name={p.name} id={p.id} presence={p.presence} size={36} /><span><b className="block font-semibold">{p.name}</b><span className="text-xs text-ink-muted">{p.title ?? p.email}</span></span></button>)}
          {!others.length && <p className="py-4 text-center text-sm text-ink-muted">{t("Vous êtes seul dans cet espace. Invitez vos collègues depuis Contacts.")}</p>}<ErrorNote>{error}</ErrorNote></div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void create(tab === "GROUP" ? { kind: "GROUP", name, memberIds: picked } : { kind: "CHANNEL", name, topic, visibility: priv ? "PRIVATE" : "PUBLIC", memberIds: picked }); }}>
          {tab === "GROUP" ? <Field label={t("Nom du groupe (facultatif)")} hint={t("Sans nom, le groupe affiche ses membres. Seuls ses membres le voient.")}><input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus /></Field> : <>
          <Field label={t("Nom du canal")}><input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("projet-lancement")} required autoFocus /></Field>
          <Field label={t("Sujet (facultatif)")}><input className="field" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} /></Field>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={priv} onChange={(e) => setPriv(e.target.checked)} /><span><b className="font-medium">{t("Canal privé")}</b><span className="block text-xs text-ink-muted">{t("Visible uniquement par les membres ajoutés.")}</span></span></label>
          </>}
          {others.length > 0 && <fieldset><legend className="mb-1.5 text-sm font-medium">{t("Ajouter des membres")}</legend><div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-line p-2">{others.map((p) => <label key={p.id} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-surface-muted"><input type="checkbox" className="h-4 w-4" checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />{p.name}</label>)}</div></fieldset>}
          {tab === "GROUP" && picked.length < 2 && <p className="text-xs text-ink-muted">{t("Choisissez au moins deux collègues.")}</p>}<ErrorNote>{error}</ErrorNote><button className="btn-primary w-full" disabled={busy || (tab === "GROUP" && picked.length < 2)}><MessageCircle className="h-4 w-4" />{tab === "GROUP" ? t("Créer le groupe") : t("Créer le canal")}</button>
        </form>
      )}
    </Modal>
  );
}
