import { Alert, Linking } from "react-native";
import type { MeetingDto } from "../../src/lib/types";
import { api } from "./api";
import { t } from "@/i18n";

/** L'appel s'ouvre dans le navigateur du téléphone, avec l'identité du membre (lien à usage unique, 60 secondes). */
export async function openRoom(code: string) {
  try { const { url } = await api<{ url: string }>(`/rooms/${code}/handoff`, "POST"); await Linking.openURL(url); } catch (e) { Alert.alert(t("Appel impossible"), (e as Error).message); }
}
export async function startMeeting(body: { kind: "INSTANT" } | { kind: "CALL"; conversationId: string; audioOnly: boolean }) {
  try { const { meeting } = await api<{ meeting: MeetingDto }>("/meetings", "POST", body); await openRoom(meeting.code); } catch (e) { Alert.alert(t("Appel impossible"), (e as Error).message); }
}
