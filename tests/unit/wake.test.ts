import { afterEach, expect, test, vi } from "vitest";
const store = new Set<string>();
vi.mock("@/server/storage", () => ({ storageConfig: () => ({}), putMark: async (k: string) => void store.add(k), removeObject: async (k: string) => void store.delete(k), listKeys: async (p: string) => [...store].filter((k) => k.startsWith(p)).sort() }));
import { runDue, wakeAt } from "@/server/wake";
const at = (s: string) => new Date(`2027-01-04T${s}Z`), run = async (now: string, job = async () => {}) => { const seen: string[] = []; const r = await runDue(async (t) => { seen.push(t); await job(); }, at(now).getTime()); return { ...r, seen }; };
afterEach(() => store.clear());

test("réveille à la minute prévue, jamais avant, une fois par espace", async () => {
  await wakeAt(at("08:00:00"), "a"); await wakeAt(at("07:59:20"), "a"); await wakeAt(at("08:00:01"), "b");
  expect((await run("07:59:59")).seen).toEqual([]);
  expect((await run("08:00:05")).seen).toEqual(["a"]);
  expect((await run("08:01:05")).seen).toEqual(["b"]);
  expect(store.size).toBe(0);
});
test("un échec est retenté pendant un jour, sans gêner les autres espaces", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await wakeAt(at("08:00:00"), "a"); const fail = async () => { throw new Error("base endormie"); };
  expect(await run("08:00:05", fail)).toMatchObject({ done: 0, failed: 1 }); expect(store.size).toBe(1);
  await runDue(fail, at("08:00:05").getTime() + 86_400_000 + 60_000); expect(store.size).toBe(0);
});
