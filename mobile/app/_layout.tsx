import { useEffect } from "react";
import { setAudioModeAsync } from "expo-audio";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { useFieldSync } from "@/field";
import { NotificationOpener } from "@/notify-open";
import { PhotosProvider } from "@/photos";
import { ChooseSpace } from "@/space";
import { SessionProvider, useSession } from "@/session";
import { BRAND, Button, NAVY, T, useColors } from "@/ui";
import { lang, t } from "@/i18n";

/** Rapports en attente : repris où que l'on soit dans l'application. */
function FieldSync() { useFieldSync(); return null; }
function Root() {
  const { me, ready, offline, choosing, reload } = useSession(), c = useColors();
  if (!ready) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: NAVY }}><ActivityIndicator color="#fff" size="large" /></View>;
  if (!me && offline) return <View style={{ flex: 1, justifyContent: "center", padding: 32, gap: 16, backgroundColor: c.canvas }}><T size={22} bold>{t("Pas de connexion")}</T><T soft>{t("Votre compte reste enregistré. Réessayez dès que le réseau revient.")}</T><Button title={t("Réessayer")} onPress={() => void reload()} /></View>;
  if (me && choosing) return <ChooseSpace />;
  const stack = (
    <Stack key={lang()} screenOptions={{ headerStyle: { backgroundColor: c.surface }, headerTintColor: BRAND, headerTitleStyle: { color: c.ink }, contentStyle: { backgroundColor: c.canvas }, headerBackButtonDisplayMode: "minimal" }}>
      <Stack.Protected guard={!!me}><Stack.Screen name="(onglets)" options={{ headerShown: false }} /><Stack.Screen name="conversation/[id]" options={{ title: "" }} /><Stack.Screen name="planifier" options={{ title: t("Planifier une réunion") }} /><Stack.Screen name="sondage" options={{ title: t("Créer un sondage") }} /><Stack.Screen name="terrain" options={{ title: t("Terrain") }} /><Stack.Screen name="rapport" options={{ title: t("Nouveau rapport") }} /><Stack.Screen name="programmer" options={{ title: t("Programmer l'envoi") }} /><Stack.Screen name="reunions" options={{ title: t("Réunions passées") }} /><Stack.Screen name="notifications" options={{ title: t("Notifications") }} /><Stack.Screen name="reunion/[id]" options={{ title: t("Réunion") }} /></Stack.Protected>
      <Stack.Protected guard={!me}><Stack.Screen name="connexion" options={{ headerShown: false }} /></Stack.Protected>
      {/* En dernier : le premier écran permis sert d'accueil quand personne n'est connecté. */}
      <Stack.Screen name="kudi" options={{ headerShown: false }} />
    </Stack>
  );
  return me ? <PhotosProvider key={me.membershipId}><FieldSync /><NotificationOpener />{stack}</PhotosProvider> : stack;
}
export default function Layout() {
  // Une écoute demandée s'entend même si le téléphone est en silencieux.
  useEffect(() => { void setAudioModeAsync({ playsInSilentMode: true }).catch(() => {}); }, []);
  return <SessionProvider><StatusBar style="auto" /><Root /></SessionProvider>;
}
