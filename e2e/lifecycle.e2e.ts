import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { Client, PASSWORD, invited, owner } from "./client";

/** Suppression d'un compte et d'un espace (fichiers compris, contre un vrai stockage S3). */
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.APP_DATABASE_URL }) }); after(() => prisma.$disconnect());
const msg = (body: string, extra = {}) => ({ clientId: randomUUID(), body, ...extra });
test("compte : identité effacée, messages conservés sans nom, adresse réutilisable", async () => {
  const a = await owner(), m = await invited(a, "Moussa Traoré"), general = (await a.ok("GET", "/conversations"))[0].id; await m.ok("POST", `/conversations/${general}/messages`, msg("Bonjour"));
  assert.equal((await a.call("DELETE", "/me/account", { password: PASSWORD })).body.code, "owner"); assert.equal((await m.call("DELETE", "/me/account", { password: "faux" })).status, 422); assert.equal((await m.call("DELETE", "/me/account", {})).status, 422);
  await m.ok("DELETE", "/me/account", { password: PASSWORD }); assert.equal((await m.call("GET", "/me")).status, 401); assert.equal((await new Client().call("POST", "/auth/login", { email: m.email, password: PASSWORD })).status, 401);
  const page = await a.ok("GET", `/conversations/${general}/messages`); assert.equal(page.messages.find((x: { body: string }) => x.body === "Bonjour").senderName, "Ancien membre"); assert.equal((await a.ok("GET", "/members")).length, 1);
  assert.equal(await prisma.user.count({ where: { email: m.email } }), 0); await new Client().ok("POST", "/auth/signup", { name: "Moussa Traoré", organization: "Nouveau", email: m.email, password: PASSWORD });
});
test("espace : seul le propriétaire, nom et mot de passe exigés, tout est effacé, les autres espaces intacts", async () => {
  const [a, x] = await Promise.all([owner("Awa Koné", "À effacer"), owner("Paul Autre", "Voisin")]), m = await invited(a, "Moussa Traoré", "ADMIN"), general = (await a.ok("GET", "/conversations"))[0].id, org = (await a.ok("GET", "/me")).org.id;
  const f = await a.ok("POST", `/conversations/${general}/files`, { name: "a.txt", size: 2, mime: "text/plain" }); await fetch(f.url, { method: "PUT", body: "ok", headers: { "content-type": "application/octet-stream" } }); await a.ok("POST", `/files/${f.file.id}`);
  const first = await a.ok("POST", `/conversations/${general}/messages`, msg("un", { fileIds: [f.file.id] })); await m.ok("POST", `/conversations/${general}/messages`, msg("deux", { replyToId: first.id })); const url = (await m.raw(`/api/v1/files/${f.file.id}`)).headers.get("location")!; assert.equal((await fetch(url)).status, 200);
  const d = await a.ok("POST", "/daily", { conversationId: general, days: [1, 2, 3, 4, 5, 6, 7], dueTime: "23:59", timezone: "UTC", questions: ["Q"] }); await m.ok("POST", `/daily/${d.id}/response`, { answers: ["ok"] }); await a.ok("POST", "/meetings", { kind: "SCHEDULED", title: "R", startAt: new Date(Date.now() + 86_400_000).toISOString() });
  assert.equal((await m.call("DELETE", "/organization", { name: "À effacer", password: PASSWORD })).status, 403); assert.equal((await a.call("DELETE", "/organization", { name: "Autre", password: PASSWORD })).status, 422); assert.equal((await a.call("DELETE", "/organization", { name: "À effacer", password: "faux" })).status, 422); assert.equal((await fetch(url)).status, 200);
  await a.ok("DELETE", "/organization", { name: "À effacer", password: PASSWORD }); assert.equal((await fetch(url)).status, 404); for (const c of [a, m]) assert.equal((await c.call("GET", "/me")).status, 401);
  const left = await prisma.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.tenant_id', ${org}, true)`; return Promise.all([tx.organization.count(), tx.membership.count(), tx.message.count(), tx.conversation.count(), tx.file.count(), tx.daily.count(), tx.meeting.count(), tx.auditLog.count()]); }); assert.deepEqual(left, Array(8).fill(0)); assert.equal((await x.call("GET", "/me")).status, 200);
});
test("réunion répétée : dates reliées, annulation d'une seule ou des suivantes", async () => {
  const a = await owner(), m = await invited(a, "Moussa Traoré"), who = (await a.ok("GET", "/members")).find((p: { name: string }) => p.name === "Moussa Traoré").id, base = { kind: "SCHEDULED", title: "Hebdo", startAt: new Date(Date.now() + 86_400_000).toISOString(), inviteeIds: [who], repeat: { every: "WEEKLY", count: 5, timezone: "Africa/Ouagadougou" } };
  assert.equal((await a.call("POST", "/meetings", { ...base, guestEmails: ["client@exemple.test"] })).status, 422); assert.equal((await a.call("POST", "/meetings", { ...base, repeat: { ...base.repeat, count: 400 } })).status, 422);
  await a.ok("POST", "/meetings", base); let list = await m.ok("GET", "/meetings"); assert.equal(list.length, 5); assert.equal(new Set(list.map((x: { code: string }) => x.code)).size, 5); assert.ok(list.every((x: { series: boolean; myResponse: string }) => x.series && x.myResponse === "PENDING"));
  assert.equal((await m.call("DELETE", `/meetings/${list[0].id}?suivantes`)).status, 403); await a.ok("DELETE", `/meetings/${list[1].id}`); assert.equal((await m.ok("GET", "/meetings")).length, 4); await a.ok("DELETE", `/meetings/${list[3].id}?suivantes`); list = await m.ok("GET", "/meetings"); assert.equal(list.length, 2);
});
test("conservation : les vieux messages et leurs fichiers sont effacés, les récents gardés", async () => {
  const a = await owner(), general = (await a.ok("GET", "/conversations"))[0].id, f = await a.ok("POST", `/conversations/${general}/files`, { name: "vieux.txt", size: 2, mime: "text/plain" }); await fetch(f.url, { method: "PUT", body: "ok", headers: { "content-type": "application/octet-stream" } }); await a.ok("POST", `/files/${f.file.id}`);
  const old = await a.ok("POST", `/conversations/${general}/messages`, msg("ancien", { fileIds: [f.file.id] })), recent = await a.ok("POST", `/conversations/${general}/messages`, msg("récent", { replyToId: old.id })), url = (await a.raw(`/api/v1/files/${f.file.id}`)).headers.get("location")!;
  assert.equal((await a.call("PATCH", "/organization", { retentionDays: "1" })).status, 422); await a.ok("PATCH", "/organization", { retentionDays: "90" });
  const u = await prisma.user.findUniqueOrThrow({ where: { email: a.email } }), org = (await prisma.session.findFirstOrThrow({ where: { userId: u.id } })).activeTenantId!; await prisma.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.tenant_id', ${org}, true)`; await tx.message.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 91 * 86_400_000) } }); });
  await a.ok("GET", "/me"); let gone = 0; for (let i = 0; i < 30 && gone !== 404; i++) { await new Promise((r) => setTimeout(r, 200)); gone = (await fetch(url)).status; } assert.equal(gone, 404);
  assert.deepEqual((await a.ok("GET", `/conversations/${general}/messages`)).messages.map((x: { id: string }) => x.id), [recent.id]);
});
