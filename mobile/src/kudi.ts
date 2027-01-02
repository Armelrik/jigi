import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Linking } from "react-native";
import { API_URL, api, RequestError } from "@/api";
import { t } from "@/i18n";

/**
 * Connexion par Kudi, dans le navigateur du téléphone : Kudi demande la société, puis rend la main à l'application.
 * Le secret reste dans le trousseau : Android peut fermer l'application pendant que le navigateur est ouvert.
 */
const KEY = "jigi-kudi", url64 = (b64: string) => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export async function startKudi() {
  const verifier = url64(btoa(String.fromCharCode(...Crypto.getRandomBytes(32)))), challenge = url64(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
  await SecureStore.setItemAsync(KEY, verifier);
  await Linking.openURL(`${API_URL}/kudi/demarrer?app=${challenge}`);
}
/** Échange le code rapporté par le navigateur contre un jeton. Le secret ne sert qu'une fois. */
export async function finishKudi(code: string): Promise<string> {
  const verifier = await SecureStore.getItemAsync(KEY);
  if (!verifier) throw new RequestError(401, t("La connexion par Kudi a expiré. Recommencez."));
  const { token } = await api<{ token: string }>("/auth/kudi", "POST", { code, verifier });
  await SecureStore.deleteItemAsync(KEY); return token;
}
