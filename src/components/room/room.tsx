"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Logo } from "@/components/logo";
import { api, message, RequestError } from "@/lib/api";
import type { JoinResult, RoomInfo } from "@/lib/types";
import { Prejoin, type Choice } from "./prejoin";
import { Stage } from "./stage";
import { mo } from "@/components/data-saver";
import { useRoom, type Ending } from "./use-room";
import { t } from "@/lib/i18n";

const END: Record<Ending, [string, string]> = {
  left: ["Vous avez quitté la réunion", "Vous pouvez y revenir tant qu'elle est ouverte."], removed: ["Vous avez été retiré de la réunion", "L'hôte a mis fin à votre participation."], ended: ["La réunion est terminée", "Merci d'avoir participé."],
  duplicate: ["Réunion ouverte ailleurs", "Vous l'avez rejointe depuis un autre onglet ou appareil."], lost: ["Connexion perdue", "Le réseau n'est pas revenu à temps. Réessayez, en audio seul si besoin."],
};
export function RoomScreen({ code, initial, logo }: { code: string; initial: RoomInfo; logo: string | null }) {
  const [info, setInfo] = useState(initial), [step, setStep] = useState<"ready" | "waiting" | "in" | Ending>("ready"), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const choice = useRef<Choice | null>(null);
  const r = useRoom(code, useCallback((why: Ending) => setStep(why), []));
  const refresh = useCallback(async () => { try { const i = await api<RoomInfo>(`/rooms/${code}`); setInfo(i); return i; } catch { return null; } }, [code]);
  const enter = useCallback(async (c: Choice) => {
    choice.current = c; setBusy(true); setError("");
    try {
      const j = await api<JoinResult>(`/rooms/${code}`, "POST", { name: c.name || undefined });
      if (j.state === "waiting") setStep("waiting"); else { await r.connect(j.url, j.token, c); setStep("in"); void refresh(); }
    } catch (e) { setError(e instanceof RequestError ? message(e) : t("Connexion au service vidéo impossible. Votre réseau bloque peut-être les appels.")); setStep("ready"); }
    setBusy(false);
  }, [code, r, refresh]);
  const entry = useRef(enter); entry.current = enter;

  useEffect(() => {
    if (step !== "waiting" && step !== "in") return;
    const timer = setInterval(async () => {
      const i = await refresh(); if (!i || step !== "waiting") return;
      if (i.me.attendee === "ADMITTED") { clearInterval(timer); void entry.current(choice.current!); }
      else if (i.state === "ENDED" || i.state === "CANCELED") setStep("ended");
      else if (i.me.attendee === "DENIED") { setError(t("L'hôte n'a pas accepté votre demande.")); setStep("ready"); }
    }, step === "waiting" ? 2500 : 4000);
    return () => clearInterval(timer);
  }, [step, refresh]);

  if (step === "in") return <Stage r={r} info={info} code={code} refresh={refresh} />;
  if (step === "ready" && info.state !== "ENDED" && info.state !== "CANCELED") return <Prejoin info={info} logo={logo} busy={busy} error={error} onJoin={enter} />;
  const [title, text] = step === "waiting" ? [t("L'hôte va vous faire entrer"), t`« ${info.title} » · Gardez cette page ouverte.`] : info.state === "CANCELED" ? [t("Réunion annulée"), t("L'organisateur a annulé cette réunion.")] : step === "ready" ? END.ended.map((x) => t(x)) : END[step].map((x) => t(x));
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center"><div className="max-w-sm"><Logo />
      <h1 className="mt-8 font-display text-2xl font-bold" role="status">{title}</h1><p className="mt-2 text-ink-muted">{text}</p>
      {step !== "waiting" && r.megabytes >= 0.1 && <p className="mt-2 text-sm text-ink-muted">{t("Données utilisées dans cette réunion :")}{" "}{t("environ")}{" "}{mo(r.megabytes)}{" "}{t("Mo")}</p>}
      <div className="mt-6 flex justify-center gap-2">{(step === "left" || step === "lost" || step === "duplicate") && info.state !== "ENDED" && <button className="btn-primary" onClick={() => location.reload()}>{t("Revenir")}</button>}{info.me.memberName && <a className="btn-soft" href="/">{t("Aller à l'accueil")}</a>}{step === "waiting" && <button className="btn-soft" onClick={() => location.reload()}>{t("Annuler")}</button>}</div>
    </div></main>
  );
}
