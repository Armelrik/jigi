import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { finishKudi } from "@/kudi";
import { useSession } from "@/session";
import { Button, Notice, T, useColors } from "@/ui";
import { t } from "@/i18n";

/** Un code ne sert qu'une fois, alors que l'écran se remonte quand la session change : un seul échange par code. */
const runs = new Map<string, Promise<void>>();
/** Retour de Kudi : jigi://kudi?code=… */
export default function KudiReturn() {
  const { code } = useLocalSearchParams<{ code?: string }>(), { enter, me } = useSession(), home = me ? "/" as const : "/connexion" as const, router = useRouter(), c = useColors(), [error, setError] = useState(""), [tries, setTries] = useState(0);
  useEffect(() => {
    if (!code) { router.replace(home); return; }
    let stale = false; setError("");
    const run = runs.get(code) ?? finishKudi(code).then(enter); runs.set(code, run);
    void run.then(() => { if (!stale) router.replace("/"); }, (e: Error) => { runs.delete(code); if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [code, tries, enter, router, home]);
  return <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 14, backgroundColor: c.canvas }}>
    {error ? <><Notice>{error}</Notice><Button title={t("Réessayer")} onPress={() => setTries(tries + 1)} /><Button tone="soft" title={t("Retour")} onPress={() => router.replace(home)} /></> : <><ActivityIndicator size="large" color={c.link} /><T soft style={{ textAlign: "center" }}>{t("Connexion…")}</T></>}
  </View>;
}
