import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { API_URL, RequestError } from "@/api";
import { COUNTRIES, guessCountry, looksLikePhone, toLogin } from "../../src/domain/phone";
import { startKudi } from "@/kudi";
import { Pick } from "@/pick";
import { useSession } from "@/session";
import { Button, Notice, T, useColors } from "@/ui";
import { t } from "@/i18n";

export default function Login() {
  const { login } = useSession(), c = useColors(), [email, setEmail] = useState(""), [password, setPassword] = useState(""), [error, setError] = useState(""), [show, setShow] = useState(false), [busy, setBusy] = useState(false), [mfa, setMfa] = useState(false), [code, setCode] = useState(""), [iso, setIso] = useState(() => guessCountry(Intl.DateTimeFormat().resolvedOptions().timeZone));
  const field = { borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, color: c.ink, borderRadius: 12, padding: 14, fontSize: 16 } as const;
  const go = async () => { setBusy(true); setError(""); try { await login(toLogin(email, iso), password, code.trim()); } catch (e) { setBusy(false); if (e instanceof RequestError && e.code === "mfa_required" && !mfa) setMfa(true); else setError((e as Error).message); } };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.canvas }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Image source={require("../assets/icon.png")} style={{ width: 84, height: 84, borderRadius: 20 }} accessibilityLabel="Jigi" />
        <T size={28} bold>{t("Se connecter à Jigi")}</T>
        <TextInput style={field} value={email} onChangeText={setEmail} placeholder={t("Adresse e-mail ou numéro de téléphone")} placeholderTextColor={c.soft} accessibilityLabel={t("Adresse e-mail ou numéro de téléphone")} autoCapitalize="none" autoComplete="username" keyboardType="email-address" />
        {looksLikePhone(email) && !email.trim().startsWith("+") && <View style={{ flexDirection: "row" }}><Pick label={t("Pays")} value={iso} onChange={setIso} options={COUNTRIES.map((x) => ({ value: x.iso, label: `${t(x.name)} (+${x.dial})` }))} /></View>}
        <View><TextInput style={{ ...field, paddingRight: 54 }} autoCapitalize="none" autoCorrect={false} value={password} onChangeText={setPassword} placeholder={t("Mot de passe")} placeholderTextColor={c.soft} accessibilityLabel={t("Mot de passe")} secureTextEntry={!show} autoComplete="current-password" onSubmitEditing={go} /><Pressable accessibilityRole="button" accessibilityLabel={show ? t("Masquer le mot de passe") : t("Afficher le mot de passe")} onPress={() => setShow(!show)} style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 52, alignItems: "center", justifyContent: "center" }}><Ionicons name={show ? "eye-off-outline" : "eye-outline"} size={22} color={c.soft} /></Pressable></View>
        {mfa && <><T soft size={13}>{t("Entrez le code de votre application d’authentification, ou un code de secours.")}</T><TextInput style={field} value={code} onChangeText={setCode} placeholder={t("Code de vérification")} placeholderTextColor={c.soft} accessibilityLabel={t("Code de vérification")} autoCapitalize="none" autoComplete="one-time-code" autoFocus onSubmitEditing={go} /></>}
        {!!error && <Notice>{error}</Notice>}
        <Button title={busy ? t("Connexion…") : t("Se connecter")} onPress={go} disabled={busy || !email || !password || (mfa && !code)} />
        <Button tone="soft" title={t("Continuer avec Kudi")} onPress={() => void startKudi().catch((e: Error) => setError(e.message))} /><T soft size={13}>{t("Avec votre compte Kudi : vous choisissez la société, sans autre mot de passe.")}</T>
        <View style={{ gap: 10, marginTop: 6 }}><T style={{ color: c.link }} onPress={() => void Linking.openURL(`${API_URL}/mot-de-passe-oublie`)}>{t("Mot de passe oublié ?")}</T></View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
