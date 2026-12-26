import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sendEmail } from "@/server/email";
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it("n'écrit jamais aux domaines réservés aux essais", async () => {
  const f = vi.fn(async (_url: string) => new Response("{}", { status: 201 })); vi.stubGlobal("fetch", f); vi.stubEnv("BREVO_API_KEY", "x"); vi.stubEnv("BREVO_API_URL", "");
  const send = (to: string) => sendEmail({ to, subject: "s", intro: "i", button: "b", url: "https://jigi.erpkudi.com" });
  for (const to of ["a@exemple.test", "a@x.example", "a@example.com", "a@sub.example.org"]) expect(await send(to), to).toBe(false);
  expect(f).not.toHaveBeenCalled(); for (const to of ["a@latest.com", "a@myexample.com", "a@erpkudi.com"]) expect(await send(to), to).toBe(true); expect(f).toHaveBeenCalledTimes(3);
});
