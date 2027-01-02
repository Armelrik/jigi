import * as Notifications from "expo-notifications";
import { pushTarget } from "../../src/domain/notify";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { Alert } from "react-native";
import { openRoom } from "@/call";
import { REFUSE, silence } from "@/notify-task";
import { useNotifications } from "@/notify";
import { useSession } from "@/session";
import { guarded } from "@/space";
import { t } from "@/i18n";

/** Une notification touchée ouvre le bon écran, dans la bonne société. Un appel s'ouvre sans changer de société. */
export function NotificationOpener() {
  const { me, switchTo } = useSession(), router = useRouter(), last = Notifications.useLastNotificationResponse(), done = useRef("");
  useNotifications(me?.user.id);
  useEffect(() => {
    if (!me || !last) return;
    const { request, date } = last.notification, key = `${request.identifier}:${date}:${last.actionIdentifier}`;
    if (done.current === key) return;
    done.current = key; Notifications.clearLastNotificationResponse(); void silence(request.identifier);
    const x = last.actionIdentifier === REFUSE ? null : pushTarget((request.content.data as { url?: string } | undefined)?.url);
    if (!x) return;
    if (x.to === "call") return void openRoom(x.id);
    const go = () => {
      if (x.to === "conversation") router.push({ pathname: "/conversation/[id]", params: { id: x.id } });
      else if (x.to === "meeting") router.push({ pathname: "/reunion/[id]", params: { id: x.id } });
      else router.navigate(x.to === "agenda" ? "/agenda" : x.to === "daily" ? "/daily" : x.to === "messages" ? "/messages" : "/");
    };
    if (x.org === me.org.id) return go();
    if (me.orgs.some((o) => o.id === x.org)) guarded(() => void switchTo(x.org).then(go).catch((e: Error) => Alert.alert(t("Une erreur est survenue."), e.message)));
  }, [last, me, router, switchTo]);
  return null;
}
