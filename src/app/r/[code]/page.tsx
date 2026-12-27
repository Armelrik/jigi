import { RoomScreen } from "@/components/room/room";
import { LangSwitch } from "@/components/auth/lang";
import { Logo } from "@/components/logo";
import { roomInfo, roomLogo } from "@/server/meetings";
import { currentSession } from "@/server/session";
import { i18n, pageTitle } from "@/server/i18n";
export const generateMetadata = pageTitle("Réunion");
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { t } = await i18n();
  const { code } = await params;
  const info = await roomInfo(code, await currentSession()).catch((e: { status?: number }) => { if (e.status === 404) return null; throw e; });
  if (!info) return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><Logo /><h1 className="mt-8 font-display text-2xl font-bold">{t("Réunion introuvable")}</h1><p className="mt-2 text-ink-muted">{t("Vérifiez le lien reçu, ou demandez-en un nouveau.")}</p><div className="flex justify-center"><LangSwitch /></div></div></main>;
  return <RoomScreen code={code} initial={info} logo={await roomLogo(code)} />;
}
