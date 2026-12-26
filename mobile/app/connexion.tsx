import { useState } from "react";
import { Image, KeyboardAvoidingView, Linking, Platform, ScrollView, TextInput, View } from "react-native";
import { API_URL, RequestError } from "@/api";
import { useSession } from "@/session";
import { Button, Notice, T, useColors } from "@/ui";
import { t } from "@/i18n";

export default function Login() {
  const { login } = useSession(), c = useColors(), [email, setEmail] = useState(""), [password, setPassword] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false), [mfa, setMfa] = useState(false), [code, setCode] = useState("");
  const field = { borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, color: c.ink, borderRadius: 12, padding: 14, fontSize: 16 } as const;
  const go = async () => { setBusy(true); setError(""); try { await login(email, password, code.trim()); } catch (e) { setBusy(false); if (e instanceof RequestError && e.code === "mfa_required" && !mfa) setMfa(true); else setError((e as Error).message); } };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.canvas }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Image source={require("../assets/icon.png")} style={{ width: 84, height: 84, borderRadius: 20 }} accessibilityLabel="Jigi" />
        <T size={28} bold>{t("Se connecter à Jigi")}</T>
        <TextInput style={field} value={email} onChangeText={setEmail} placeholder={t("Adresse e-mail")} placeholderTextColor={c.soft} accessibilityLabel={t("Adresse e-mail")} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
        <TextInput style={field} value={password} onChangeText={setPassword} placeholder={t("Mot de passe")} placeholderTextColor={c.soft} accessibilityLabel={t("Mot de passe")} secureTextEntry autoComplete="current-password" onSubmitEditing={go} />
        {mfa && <><T soft size={13}>{t("Entrez le code de votre application d’authentification, ou un code de secours.")}</T><TextInput style={field} value={code} onChangeText={setCode} placeholder={t("Code de vérification")} placeholderTextColor={c.soft} accessibilityLabel={t("Code de vérification")} autoCapitalize="none" autoComplete="one-time-code" autoFocus onSubmitEditing={go} /></>}
        {!!error && <Notice>{error}</Notice>}
        <Button title={busy ? t("Connexion…") : t("Se connecter")} onPress={go} disabled={busy || !email || !password || (mfa && !code)} />
        <View style={{ gap: 10, marginTop: 6 }}><T style={{ color: c.link }} onPress={() => void Linking.openURL(`${API_URL}/mot-de-passe-oublie`)}>{t("Mot de passe oublié ?")}</T><T soft size={13}>{t("Vous entrez d’habitude par Kudi ? Choisissez d’abord un mot de passe Jigi avec « Mot de passe oublié ».")}</T></View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
