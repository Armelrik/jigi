import { Alert, View } from "react-native";
import type { ActionDto } from "../../src/lib/types";
import { api } from "@/api";
import { Button, T, useColors } from "@/ui";
import { locale, t } from "@/i18n";

/** `who` : affiche la personne chargée de l'action, quand la liste n'est pas la sienne. */
export function ActionCard({ a, who, onChange }: { a: ActionDto; who?: boolean; onChange: () => void }) {
  const c = useColors(), move = async (status: ActionDto["status"]) => { try { await api(`/actions/${a.id}`, "PATCH", { status }); onChange(); } catch (e) { Alert.alert(t("Action non modifiée"), (e as Error).message); } };
  return (
    <View style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 }}>
      <View><T bold>{a.title}</T><T soft size={13}>{who ? a.assignee : a.channel}{a.dueOn ? ` · ${t("pour le")} ${new Date(`${a.dueOn}T12:00:00`).toLocaleDateString(locale(), { day: "numeric", month: "short" })}` : ""}{a.status === "DOING" ? ` · ${t("En cours")}` : a.status === "DONE" ? ` · ${t("Terminé")}` : ""}</T></View>
      {a.canUpdate && a.status !== "DONE" && <Button tone="soft" title={a.status === "TODO" ? t("Commencer") : t("Terminer")} onPress={() => void move(a.status === "TODO" ? "DOING" : "DONE")} />}
    </View>
  );
}
