import { describe, expect, it } from "vitest";
import { allowedPushEndpoint, messagePush, wantsPush } from "@/domain/notify";

describe("notifications", () => {
  const p = (level: "ALL" | "DIRECT" | "NONE", presence: "AUTO" | "BUSY" | "DND" = "AUTO") => ({ level, presence });
  it("par défaut : privé, mention, appel et réunion, pas le bruit des canaux", () => {
    expect(wantsPush(p("DIRECT"), { kind: "MESSAGE" })).toBe(false);
    expect(wantsPush(p("DIRECT"), { kind: "MESSAGE", dm: true })).toBe(true);
    expect(wantsPush(p("DIRECT"), { kind: "MESSAGE", mentioned: true })).toBe(true);
    expect(wantsPush(p("DIRECT", "BUSY"), { kind: "CALL" })).toBe(true);
    expect(wantsPush(p("ALL"), { kind: "MESSAGE" })).toBe(true);
  });
  it("« Rien » et « Ne pas déranger » l'emportent", () => {
    for (const x of [p("NONE"), p("ALL", "DND")]) for (const kind of ["MESSAGE", "CALL", "MEETING"] as const) expect(wantsPush(x, { kind, dm: true, mentioned: true })).toBe(false);
  });
  it("le texte reste caché sans accord", () => {
    const m = { sender: "Awa", channel: "général", body: "salaire : 500 000", mentioned: false, call: false, preview: false };
    expect(messagePush(m)).toEqual({ title: "Awa · #général", body: "Nouveau message" });
    expect(messagePush({ ...m, mentioned: true }).body).toBe("Vous a mentionné");
    expect(messagePush({ ...m, channel: null, preview: true })).toEqual({ title: "Awa", body: "salaire : 500 000" });
    expect(messagePush({ ...m, preview: true, body: "x".repeat(500) }).body).toHaveLength(140);
    expect(messagePush({ ...m, call: true, body: "Appel audio" }).body).toBe("Appel audio en cours");
  });
  it("seuls les services des navigateurs sont joignables", () => {
    for (const ok of ["https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://wns2-par02p.notify.windows.com/w/?token=x"]) expect(allowedPushEndpoint(ok)).toBe(true);
    for (const no of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.pirate.test/x", "https://evilpush.apple.com/x", "https://169.254.169.254/x", "https://fcm.googleapis.com:8443/x", "https://a@fcm.googleapis.com/x", "http://localhost:3999/x", "x"]) expect(allowedPushEndpoint(no), no).toBe(false);
    expect(allowedPushEndpoint("http://localhost:3999/x", "http://localhost:3999")).toBe(true);
  });
});
