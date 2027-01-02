import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";

/** Exécutée même application fermée : bouton « Refuser », et ordre du serveur de cesser de sonner. */
export const TASK = "jigi-notifications", ANSWER = "repondre", REFUSE = "refuser";
export async function silence(tag: string) { await Notifications.dismissNotificationAsync(tag).catch(() => {}); }
TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK, async ({ data }) => {
  if (data && "actionIdentifier" in data) { if (data.actionIdentifier === REFUSE) await silence(data.notification.request.identifier); }
  else { const stop = data?.data?.stop; if (typeof stop === "string") await silence(stop); }
  return Notifications.BackgroundNotificationTaskResult.NoData;
});
