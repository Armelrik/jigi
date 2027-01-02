import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import { AccessToken } from "livekit-server-sdk";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { seal } from "../src/server/crypto";
import { BASE, Client, PASSWORD, invited, owner } from "./client";

let a: Client, m: Client, x: Client, general: string, mid: string, aid: string;
before(async () => { [a, x] = await Promise.all([owner(), owner("Paul Autre", "Atelier Sahel")]); m = await invited(a, "Moussa Traoré"); general = (await a.ok("GET", "/conversations"))[0].id; mid = (await m.ok("GET", "/me")).membershipId; aid = (await a.ok("GET", "/me")).membershipId; });
const msg = (body: string, clientId: string = randomUUID()) => ({ clientId, body });

test("T01 — aucun accès croisé, même avec les identifiants exacts", async () => {
  const { id } = await a.ok("POST", `/conversations/${general}/messages`, msg("secret de l'atelier"));
  const { meeting } = await a.ok("POST", "/meetings", { kind: "SCHEDULED", title: "Privée", startAt: new Date(Date.now() + 9e6).toISOString() });
  for (const [method, path, body] of [["GET", `/conversations/${general}/messages`], ["POST", `/conversations/${general}/messages`, msg("intrus")], ["POST", `/conversations/${general}/members`, {}], ["PATCH", `/messages/${id}`, { body: "x" }], ["DELETE", `/messages/${id}`], ["POST", `/messages/${id}/reactions`, { emoji: "👍" }], ["DELETE", `/meetings/${meeting.id}`], ["GET", `/meetings/${meeting.id}/ics`], ["POST", `/meetings/${meeting.id}/control`, { action: "end" }], ["PATCH", `/members/${mid}`, { role: "ADMIN" }], ["DELETE", `/members/${mid}`], ["POST", "/conversations", { kind: "DM", memberId: mid }]] as [string, string, unknown?][])
    assert.equal((await x.call(method, path, body)).status, 404, `${method} ${path}`);
  assert.equal((await x.ok("GET", "/search?q=secret")).messages.length, 0); assert.equal((await x.ok("GET", "/members")).length, 1);
  assert.equal((await new Client().call("GET", "/members")).status, 401);
  assert.equal((await x.call("POST", "/me/organization", { id: (await a.ok("GET", "/me")).org.id })).status, 404);
});
test("connexion depuis l'application mobile, sans origine ; un navigateur ou une session n'en profite pas", async () => {
  const login = (headers: Record<string, string>) => fetch(`${BASE}/api/v1/auth/login`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ email: a.email, password: PASSWORD, client: "mobile" }) });
  const r = await login({}); assert.equal(r.status, 200); assert.equal(r.headers.get("set-cookie"), null); const { token } = await r.json(); assert.equal((await fetch(`${BASE}/api/v1/me`, { headers: { authorization: `Bearer ${token}` } })).status, 200);
  for (const h of [{ "sec-fetch-site": "cross-site" }, { origin: "https://pirate.example" }, { origin: "null" }, { cookie: "jigi_session=x" }, { cookie: "a=b; __Host-jigi_session=x" }] as Record<string, string>[]) assert.equal((await login(h)).status, 403, JSON.stringify(h));
});
test("écriture depuis un autre site refusée (CSRF)", async () => { for (const origin of ["https://pirate.example", "null"]) { const r = await a.raw("/api/v1/me", { method: "PATCH", body: "{}", headers: { origin } }).catch(() => null); assert.ok(!r || r.status >= 400); } });
test("T03 — renvoi simultané du même message : un seul enregistrement, ordre continu", async () => {
  const p = msg("une seule fois"), r = await Promise.all(Array.from({ length: 6 }, () => a.ok("POST", `/conversations/${general}/messages`, p)));
  assert.equal(new Set(r.map((y) => y.id)).size, 1);
  await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? a : m).ok("POST", `/conversations/${general}/messages`, msg(`n${i}`))));
  const seqs = (await m.ok("GET", `/conversations/${general}/messages`)).messages.map((y: { seq: number }) => y.seq); assert.deepEqual(seqs, seqs.map((_: number, i: number) => seqs[0] + i));
});
test("curseur : éditions, suppressions et réactions sont rattrapées", async () => {
  const s = await a.ok("POST", `/conversations/${general}/messages`, msg("brouillon")), { rev } = await m.ok("GET", `/conversations/${general}/messages`);
  await a.ok("PATCH", `/messages/${s.id}`, { body: "corrigé" }); await m.ok("POST", `/messages/${s.id}/reactions`, { emoji: "🎉" });
  assert.equal((await m.call("PATCH", `/messages/${s.id}`, { body: "x" })).status, 403); assert.equal((await m.call("DELETE", `/messages/${s.id}`)).status, 403);
  const d = await m.ok("GET", `/conversations/${general}/messages?after=${rev}`); assert.equal(d.messages.length, 1); assert.equal(d.messages[0].body, "corrigé"); assert.equal(d.messages[0].reactions[0].by[0], mid);
  await a.ok("DELETE", `/messages/${s.id}`); const e = await m.ok("GET", `/conversations/${general}/messages?after=${d.rev}`); assert.equal(e.messages[0].deleted, true); assert.equal(e.messages[0].body, "");
});
test("canal privé invisible aux non-membres, y compris par recherche et mention ; accès coupé au retrait", async () => {
  const { id } = await a.ok("POST", "/conversations", { kind: "CHANNEL", name: "Direction 2027", visibility: "PRIVATE" });
  await a.ok("POST", `/conversations/${id}/messages`, msg(`budget confidentiel @[Moussa Traoré](${mid})`));
  const list = async () => (await m.ok("GET", "/conversations")) as { id: string; mentions: number }[];
  assert.ok(!(await list()).some((c) => c.id === id)); assert.equal((await list()).reduce((n, c) => n + c.mentions, 0), 0); assert.equal((await m.ok("GET", "/search?q=confidentiel")).messages.length, 0); assert.equal((await m.call("GET", `/conversations/${id}/messages`)).status, 404);
  await a.ok("POST", `/conversations/${id}/members`, { memberId: mid }); await a.ok("POST", `/conversations/${id}/messages`, msg(`bienvenue @[Moussa Traoré](${mid})`));
  const c = (await list()).find((y) => y.id === id)!; assert.equal(c.mentions, 1);
  assert.equal((await m.call("DELETE", `/conversations/${id}/members?memberId=${aid}`)).status, 403);
  await a.ok("DELETE", `/conversations/${id}/members?memberId=${mid}`); assert.equal((await m.call("GET", `/conversations/${id}/messages`)).status, 404);
  assert.equal((await a.call("POST", "/conversations", { kind: "CHANNEL", name: "direction-2027" })).status, 409);
});
test("discussion privée : illisible par le propriétaire de l'espace, unique par paire", async () => {
  const n = await invited(a, "Fatou Diarra"), nid = (await n.ok("GET", "/me")).membershipId;
  const [p, q] = await Promise.all([m.ok("POST", "/conversations", { kind: "DM", memberId: nid }), n.ok("POST", "/conversations", { kind: "DM", memberId: mid })]);
  assert.equal(p.id, q.id); await m.ok("POST", `/conversations/${p.id}/messages`, msg("entre nous"));
  assert.equal((await a.call("GET", `/conversations/${p.id}/messages`)).status, 404); assert.equal((await a.ok("GET", "/search?q=entre%20nous")).messages.length, 0);
});
describe("membres et rôles", () => {
  test("un membre n'administre rien ; un administrateur ne touche pas au propriétaire", async () => {
    for (const [me, p, b] of [["POST", "/invitations", { email: "a@b.test" }], ["PATCH", "/organization", { name: "Volé" }], ["PATCH", `/members/${aid}`, { role: "MEMBER" }], ["GET", "/invitations"]] as [string, string, unknown?][]) assert.equal((await m.call(me, p, b)).status, 403, p);
    const ad = await invited(a, "Claire Admin", "ADMIN"); assert.equal((await ad.call("DELETE", `/members/${aid}`)).status, 403); assert.equal((await ad.call("POST", "/invitations", { email: "z@b.test", role: "ADMIN" })).status, 403);
  });
  test("invitation à usage unique, limite de l'offre et révocation immédiate", async () => {
    const o = await owner(), e = `${randomUUID()}@exemple.test`, { url } = await o.ok("POST", "/invitations", { email: e }), token = url.split("/").pop(), body = { token, name: "Ibrahim", password: PASSWORD };
    const r = await Promise.all([new Client(), new Client()].map(async (c) => ({ c, s: (await c.call("POST", "/invitations/accept", body)).status }))); assert.equal(r.filter((y) => y.s === 200).length, 1);
    const w = r.find((y) => y.s === 200)!.c, wid = (await w.ok("GET", "/me")).membershipId;
    for (const n of ["Un", "Deux", "Trois"]) await invited(o, `Membre ${n}`); assert.equal((await o.call("POST", "/invitations", { email: "six@exemple.test" })).status, 409);
    await o.ok("DELETE", `/members/${wid}`); assert.equal((await w.call("GET", "/conversations")).status, 401); await o.ok("POST", "/invitations", { email: "six@exemple.test" });
  });
  test("transfert de propriété", async () => { const o = await owner(), n = await invited(o, "Yao Kouadio"), nid = (await n.ok("GET", "/me")).membershipId; await o.ok("PATCH", `/members/${nid}`, { role: "OWNER" }); assert.equal((await n.ok("GET", "/me")).role, "OWNER"); assert.equal((await o.ok("GET", "/me")).role, "ADMIN"); });
});
test("connexion : message identique et blocage après 10 essais", async () => {
  const c = new Client(), o = await owner(); const r1 = await c.call("POST", "/auth/login", { email: "inconnu@exemple.test", password: "x" }), r2 = await c.call("POST", "/auth/login", { email: o.email, password: "x" }); assert.deepEqual([r1.status, r1.body.message], [r2.status, r2.body.message]);
  for (let i = 0; i < 9; i++) await c.call("POST", "/auth/login", { email: o.email, password: "x" }); assert.equal((await c.call("POST", "/auth/login", { email: o.email, password: PASSWORD })).status, 429);
});
test("mobile : jeton porteur accepté, refusé en cookie", async () => {
  const { token } = await new Client().ok("POST", "/auth/login", { email: m.email, password: PASSWORD, client: "mobile" }); assert.ok(token);
  const r = await new Client().raw("/api/v1/me", { headers: { authorization: `Bearer ${token}` } }); assert.equal(r.status, 200);
  const c = new Client(); c.jar.set("__Host-jigi_session", token); assert.equal((await c.call("GET", "/me")).status, 401);
});
test("mobile : l'appel s'ouvre dans le navigateur avec l'identité du membre, une seule fois", async () => {
  const { token } = await new Client().ok("POST", "/auth/login", { email: m.email, password: PASSWORD, client: "mobile" }), { meeting } = await a.ok("POST", "/meetings", { kind: "INSTANT" }), { meeting: other } = await a.ok("POST", "/meetings", { kind: "INSTANT" });
  const { url } = await (await new Client().raw(`/api/v1/rooms/${meeting.code}/handoff`, { method: "POST", headers: { authorization: `Bearer ${token}` } })).json(); assert.equal((await new Client().call("POST", `/rooms/${meeting.code}/handoff`)).status, 401);
  const wrong = new Client(); await wrong.raw(url.replace(meeting.code, other.code)); assert.equal((await wrong.call("GET", "/me")).status, 401);
  const b = new Client(), r = await b.raw(url); assert.equal(new URL(r.headers.get("location")!).pathname, `/r/${meeting.code}`); assert.equal((await b.ok("GET", `/rooms/${meeting.code}`)).me.memberName, "Moussa Traoré");
  const again = new Client(); await again.raw(url); assert.equal((await again.call("GET", "/me")).status, 401);
});
describe("réunions", () => {
  const hook = async (event: object, secret = process.env.LIVEKIT_API_SECRET!) => { const body = JSON.stringify(event), t = new AccessToken(process.env.LIVEKIT_API_KEY!, secret); t.sha256 = createHash("sha256").update(body).digest("base64"); return (await new Client().raw("/api/v1/webhooks/livekit", { method: "POST", body, headers: { authorization: await t.toJwt(), "content-type": "application/webhook+json" } })).status; };
  test("T02 — invité : attente, admission, exclusion, retour impossible", async () => {
    const { meeting } = await a.ok("POST", "/meetings", { kind: "INSTANT", title: "Client" }), g = new Client(), room = `/rooms/${meeting.code}`;
    assert.equal((await g.call("POST", room, {})).status, 422); assert.deepEqual(await g.ok("POST", room, { name: "Cliente" }), { state: "waiting" }); assert.equal((await a.ok("POST", room, {})).state, "admitted");
    const info = await a.ok("GET", room); assert.equal(info.waiting.length, 1); assert.equal((await g.ok("GET", room)).waiting.length, 0); assert.equal((await g.ok("GET", room)).meetingId, null);
    assert.equal((await g.call("POST", `/meetings/${meeting.id}/control`, { action: "admit", attendeeId: info.waiting[0].id })).status, 401);
    await a.ok("POST", `/meetings/${meeting.id}/control`, { action: "admit", attendeeId: info.waiting[0].id }); const j = await g.ok("POST", room, { name: "Cliente" }); assert.equal(j.state, "admitted");
    const grant = JSON.parse(Buffer.from(j.token.split(".")[1], "base64url").toString()); assert.equal(grant.video.room.endsWith(meeting.id), true); assert.ok(!grant.video.roomAdmin && !grant.video.canPublishSources.includes("screen_share")); assert.ok(grant.exp - Date.now() / 1000 < 660);
    assert.equal((await m.ok("POST", room, {})).state, "waiting", "un collègue non convié attend aussi");
    await a.ok("POST", `/meetings/${meeting.id}/control`, { action: "remove", attendeeId: j.attendeeId }); assert.equal((await g.call("POST", room, { name: "Cliente" })).status, 403);
    await a.ok("POST", `/meetings/${meeting.id}/control`, { action: "lock" }); assert.equal((await new Client().call("POST", room, { name: "Autre" })).status, 403);
    await a.ok("POST", `/meetings/${meeting.id}/control`, { action: "end" }); assert.equal((await a.call("POST", room, {})).status, 410);
    assert.equal((await new Client().call("GET", `/rooms/${"A".repeat(22)}`)).status, 404);
  });
  test("planification : même instant, trop tôt, réponse, annulation", async () => {
    const startAt = "2030-06-01T09:00:00+02:00", { meeting } = await a.ok("POST", "/meetings", { kind: "SCHEDULED", title: "Comité", startAt, inviteeIds: [mid] }); assert.equal(meeting.startAt, "2030-06-01T07:00:00.000Z");
    assert.equal((await m.call("POST", `/rooms/${meeting.code}`, {})).status, 425); await m.ok("POST", `/meetings/${meeting.id}/rsvp`, { response: "ACCEPTED" }); assert.equal((await a.ok("GET", "/meetings")).find((y: { id: string }) => y.id === meeting.id).invitees[0].response, "ACCEPTED");
    assert.equal((await m.call("DELETE", `/meetings/${meeting.id}`)).status, 403); await a.ok("PATCH", `/meetings/${meeting.id}`, { startAt: "2030-06-02T07:00:00Z" }); assert.equal((await m.ok("GET", "/meetings")).find((y: { id: string }) => y.id === meeting.id).myResponse, "PENDING");
    await a.ok("DELETE", `/meetings/${meeting.id}`); assert.equal((await m.call("POST", `/rooms/${meeting.code}`, {})).status, 410);
    assert.equal((await a.call("POST", "/meetings", { kind: "SCHEDULED", startAt: "2020-01-01T00:00:00Z" })).status, 422);
  });
  test("deux appels lancés en même temps dans un canal : une seule salle", async () => { const r = await Promise.all([a, m].map((c) => c.ok("POST", "/meetings", { kind: "CALL", conversationId: general, audioOnly: true }))); assert.equal(r[0].meeting.id, r[1].meeting.id); await a.ok("POST", `/meetings/${r[0].meeting.id}/control`, { action: "end" }).catch(() => m.ok("POST", `/meetings/${r[0].meeting.id}/control`, { action: "end" })); });
  test("T07 — quota : webhook falsifié refusé, rejoué sans doublon, nouvelle salle bloquée, réunion en cours intacte", async () => {
    const o = await owner(), { org } = await o.ok("GET", "/me"), { meeting } = await o.ok("POST", "/meetings", { kind: "INSTANT" }), j = await o.ok("POST", `/rooms/${meeting.code}`, {}), now = Math.floor(Date.now() / 1000);
    const left = { id: randomUUID(), event: "participant_left", createdAt: String(now), room: { name: `${org.id}_${meeting.id}`, sid: "RM_x" }, participant: { sid: `PA_${randomUUID()}`, identity: j.attendeeId, joinedAt: String(now - 150 * 60) } };
    assert.equal(await hook(left, "mauvais-secret-mauvais-secret-mauvais"), 401); const used = async () => (await o.ok("GET", "/organization")).minutes.used; assert.equal(await used(), 0);
    assert.equal(await hook(left), 200); assert.equal(await hook(left), 200); assert.equal(await hook({ ...left, id: randomUUID() }), 200); assert.equal(await used(), 150);
    assert.equal((await o.ok("POST", `/rooms/${meeting.code}`, {})).state, "admitted"); const n = await o.ok("POST", "/meetings", { kind: "INSTANT" }); assert.equal((await o.call("POST", `/rooms/${n.meeting.code}`, {})).status, 402);
  });
});
describe("entrée depuis Kudi", () => {
  const secret = process.env.KUDI_SHARED_SECRET!;
  const enter = async (c: Client, over: Record<string, unknown> = {}, opts: { state?: string; secret?: string } = {}) => {
    const loc = (await c.raw("/kudi/demarrer")).headers.get("location")!, state = opts.state ?? new URL(loc).searchParams.get("state")!;
    const pass = seal({ v: 1, jti: randomUUID(), state, exp: Math.floor(Date.now() / 1000) + 60, plan: "PREMIUM", option: false, maxUsers: 25, ...over }, opts.secret ?? secret), url = `/kudi/retour?passe=${pass}`;
    return { url, to: new URL((await c.raw(url)).headers.get("location")!) };
  };
  const tenant = { id: randomUUID(), name: "Sahel Négoce" }, boss = { id: randomUUID(), email: `${randomUUID()}@exemple.test`, name: "Direction Sahel", admin: true }, staff = { id: randomUUID(), email: `${randomUUID()}@exemple.test`, name: "Employé Sahel", admin: false };
  test("activation par l'administrateur, puis entrée d'un employé avec l'offre Kudi", async () => {
    const e = new Client(); assert.equal((await enter(e, { tenant, user: staff })).to.searchParams.get("kudi"), "not_activated");
    const b = new Client(); assert.equal((await enter(b, { tenant, user: boss })).to.pathname, "/kudi/activer"); await b.ok("POST", "/kudi/activate"); const me = await b.ok("GET", "/me"); assert.deepEqual([me.org.name, me.org.plan, me.role, me.org.kudi], ["Sahel Négoce", "BUSINESS", "OWNER", true]);
    assert.equal((await enter(e, { tenant, user: staff })).to.pathname, "/"); const s = await e.ok("GET", "/me"); assert.deepEqual([s.org.id, s.role], [me.org.id, "MEMBER"]);
    await b.ok("DELETE", `/members/${s.membershipId}`); assert.equal((await enter(new Client(), { tenant, user: staff })).to.searchParams.get("kudi"), "revoked");
  });
  test("désactivation dans Kudi : accès coupé aussitôt, retour possible une fois rétabli, propriétaire remplacé", async () => {
    const t = { id: randomUUID(), name: "Niger Bois" }, who = (admin: boolean) => ({ id: randomUUID(), email: `${randomUUID()}@exemple.test`, name: "Personne Kudi", admin }), u1 = who(true), u2 = who(true), u3 = who(false);
    const order = async (over: Record<string, unknown> = {}, userIds = [u3.id], key = secret) => { const token = seal({ v: 1, kind: "suspend", jti: randomUUID(), exp: Math.floor(Date.now() / 1000) + 300, retry: false, spaces: [{ tenantId: t.id, userIds }], ...over }, key); const send = async () => (await fetch(`${BASE}/api/v1/kudi/suspend`, { method: "POST", body: JSON.stringify({ token }) })).status; return { status: await send(), send }; };
    const b = new Client(); await enter(b, { tenant: t, user: u1 }); await b.ok("POST", "/kudi/activate"); const c = new Client(), d = new Client(); await enter(c, { tenant: t, user: u2 }); await enter(d, { tenant: t, user: u3 });
    assert.equal((await order({}, [u3.id], "z".repeat(40))).status, 401); assert.equal((await order({ exp: 1 })).status, 401); assert.equal((await order({ spaces: [{ tenantId: randomUUID(), userIds: [u3.id] }] })).status, 200); assert.equal((await d.call("GET", "/me")).status, 200);
    const before = await (async () => { const loc = (await d.raw("/kudi/demarrer")).headers.get("location")!; return `/kudi/retour?passe=${seal({ v: 1, jti: randomUUID(), state: new URL(loc).searchParams.get("state"), exp: Math.floor(Date.now() / 1000) + 59, plan: "PREMIUM", option: false, maxUsers: 25, tenant: t, user: u3 }, secret)}`; })();
    const o = await order(); assert.equal(o.status, 200); assert.equal(await o.send(), 401); assert.equal((await d.call("GET", "/me")).status, 401); assert.equal((await c.call("GET", "/me")).status, 200);
    assert.equal(new URL((await d.raw(before)).headers.get("location")!).searchParams.get("kudi"), "revoked", "laissez-passer antérieur à la coupure");
    await new Promise((r) => setTimeout(r, 1100)); assert.equal((await enter(d, { tenant: t, user: u3 })).to.pathname, "/"); assert.equal((await d.ok("GET", "/me")).role, "MEMBER");
    await order({}, [u1.id]); assert.equal((await b.call("GET", "/me")).status, 401); assert.equal((await c.ok("GET", "/me")).role, "ADMIN"); await enter(c, { tenant: t, user: u2 }); assert.equal((await c.ok("GET", "/me")).role, "OWNER");
  });
  test("offre accordée : illimitée, et gardée quand Kudi annonce une offre plus petite", async () => {
    const t = { id: randomUUID(), name: "Espace offert" }, u = { id: randomUUID(), email: `${randomUUID()}@exemple.test`, name: "Direction", admin: true }, b = new Client(), small = { tenant: t, user: u, plan: "BUSINESS", maxUsers: 3 };
    await enter(b, small); await b.ok("POST", "/kudi/activate"); const org = (await b.ok("GET", "/me")).org; assert.equal(org.plan, "FREE");
    const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.APP_DATABASE_URL }) }); await db.$transaction(async (tx) => { await tx.$executeRaw`SELECT set_config('app.tenant_id', ${org.id}, true)`; await tx.organization.update({ where: { id: org.id }, data: { plan: "ENTERPRISE", memberLimit: null, planGranted: true } }); }); await db.$disconnect();
    assert.equal((await enter(b, small)).to.pathname, "/"); const o = await b.ok("GET", "/organization"); assert.deepEqual([(await b.ok("GET", "/me")).org.plan, o.members.limit, o.minutes.limit, o.recording.usage.limit, o.storage.limit], ["ENTERPRISE", null, null, null, null]);
  });
  test("laissez-passer rejoué, expiré, mal signé ou d'un autre navigateur : refusé", async () => {
    const c = new Client(), t = { tenant: { id: randomUUID(), name: "X" }, user: { ...boss, id: randomUUID(), email: `${randomUUID()}@exemple.test` } }; const r = await enter(c, t); assert.equal(r.to.pathname, "/kudi/activer"); assert.equal(new URL((await c.raw(r.url)).headers.get("location")!).searchParams.get("kudi"), "expire");
    assert.equal((await enter(c, { ...t, exp: 1 })).to.searchParams.get("kudi"), "expire"); assert.equal((await enter(c, t, { secret: "z".repeat(40) })).to.searchParams.get("kudi"), "expire"); assert.equal((await enter(c, t, { state: "a".repeat(43) })).to.searchParams.get("kudi"), "expire");
  });
  test("espace existant relié par son propriétaire : membres et messages gardés, une seule fois ; compteur sans contenu", async () => {
    const o = await owner("Awa Koné", "Déjà Là"), m = await invited(o, "Moussa Traoré"), before = (await o.ok("GET", "/me")).org, gen = (await o.ok("GET", "/conversations"))[0].id, t = { id: randomUUID(), name: "Déjà Là SARL" }, u = { ...boss, id: randomUUID(), email: `${randomUUID()}@exemple.test` };
    const count = async (over: Record<string, unknown> = {}, key = secret) => { const r = await fetch(`${BASE}/api/v1/kudi/unread`, { method: "POST", body: JSON.stringify({ token: seal({ v: 1, kind: "unread", exp: Math.floor(Date.now() / 1000) + 60, tenantId: t.id, userId: u.id, ...over }, key) }) }); return { status: r.status, body: await r.json() }; };
    assert.deepEqual((await count()).body, { joined: false, unread: 0, mentions: 0 });
    assert.equal((await enter(m, { tenant: t, user: { ...u, id: randomUUID() } })).to.pathname, "/kudi/activer"); assert.equal((await m.call("POST", "/kudi/activate", { espace: before.id })).status, 409, "pas propriétaire");
    assert.equal((await enter(o, { tenant: t, user: u })).to.pathname, "/kudi/activer"); assert.match(await (await o.raw("/kudi/activer")).text(), /Déjà Là/); assert.equal((await o.call("POST", "/kudi/activate", { espace: randomUUID() })).status, 409); await o.ok("POST", "/kudi/activate", { espace: before.id });
    const me = await o.ok("GET", "/me"); assert.deepEqual([me.org.id, me.org.kudi, me.org.plan, me.orgs.length], [before.id, true, "BUSINESS", 1]); assert.equal((await m.ok("GET", "/me")).org.id, before.id);
    await m.ok("POST", `/conversations/${gen}/messages`, { clientId: randomUUID(), body: "Secret du volet" }); const c = await count(); assert.deepEqual(c.body, { joined: true, unread: 1, mentions: 0 }); assert.equal((await count({ userId: randomUUID() })).body.joined, false);
    assert.equal((await count({ exp: 1 })).status, 401); assert.equal((await count({}, "z".repeat(40))).status, 401); assert.equal((await count({ kind: "suspend" })).status, 401);
    const again = await owner("Autre", "Autre espace"), mine = (await again.ok("GET", "/me")).org.id; const st = new URL((await again.raw("/kudi/demarrer")).headers.get("location")!).searchParams.get("state"); assert.ok(st); await enter(again, { tenant: { id: randomUUID(), name: "Z" }, user: { ...u, id: u.id } }); assert.equal((await again.call("POST", "/kudi/activate", { espace: mine })).status, 409, "identité Kudi déjà prise");
  });
  test("application : Kudi, choix de la société, code à usage unique lié au téléphone, puis changement de société", async () => {
    const verifier = randomBytes(32).toString("base64url"), challenge = createHash("sha256").update(verifier).digest("base64url"), c = new Client(), u = { ...boss, id: randomUUID(), email: `${randomUUID()}@exemple.test` }, one = { id: randomUUID(), name: "Société Une" }, two = { id: randomUUID(), name: "Société Deux" };
    const start = async (q: string) => new URL((await c.raw(`/kudi/demarrer${q}`)).headers.get("location")!), back = async (t: object, state: string) => new URL((await c.raw(`/kudi/retour?passe=${seal({ v: 1, jti: randomUUID(), state, exp: Math.floor(Date.now() / 1000) + 60, plan: null, option: false, maxUsers: null, tenant: t, user: u }, secret)}`)).headers.get("location")!).pathname;
    const code = async () => decodeURIComponent(/jigi:\/\/kudi\?code=([\w.%-]+)/.exec(await (await c.raw("/kudi/application")).text())![1]!), swap = (code: string, v = verifier) => new Client().call("POST", "/auth/kudi", { code, verifier: v });
    let loc = await start(`?app=${challenge}`); assert.equal(loc.searchParams.get("choisir"), "1"); loc = await start("?choisir=1"); // retour après connexion à Kudi : l'application reste attendue
    assert.equal(await back(one, loc.searchParams.get("state")!), "/kudi/activer"); assert.match(await (await c.raw("/kudi/activer")).text(), /\/kudi\/application/); await c.ok("POST", "/kudi/activate", {});
    const k = await code(); assert.equal((await swap(k, randomBytes(32).toString("base64url"))).status, 410, "autre téléphone"); const r = await swap(k); assert.equal(r.status, 200); assert.equal((await swap(k)).status, 410, "déjà servi"); assert.equal((await swap("a.b.c")).status, 410);
    const app = async (path: string, init: RequestInit = {}) => (await fetch(`${BASE}/api/v1${path}`, { ...init, headers: { authorization: `Bearer ${r.body.token}`, "content-type": "application/json" } })).json(); assert.equal((await app("/me")).org.name, "Société Une");
    loc = await start(`?app=${challenge}`); await back(two, loc.searchParams.get("state")!); await c.ok("POST", "/kudi/activate", {}); const me = await app("/me"); assert.equal(me.org.name, "Société Une", "le téléphone garde sa société"); assert.equal(me.orgs.length, 2);
    await app("/me/organization", { method: "POST", body: JSON.stringify({ id: me.orgs.find((o: { name: string }) => o.name === "Société Deux").id }) }); assert.equal((await app("/me")).org.name, "Société Deux");
    loc = await start("?choisir=web"); assert.equal(await back(one, loc.searchParams.get("state")!), "/", "site : pas d'application"); assert.equal((await start("")).searchParams.get("choisir"), null, "icône de Kudi : société déjà ouverte");
  });
  test("volet : entrée directe si c'est la même personne, sinon par Kudi, puis retour dans le volet", async () => {
    const t = { id: randomUUID(), name: "Volet" }, u = { ...boss, id: randomUUID(), email: `${randomUUID()}@exemple.test` }, c = new Client(), go = async (who = u.id, vers = "/volet/reunions?titre=Point") => (await c.raw(`/kudi/ouvrir?espace=${t.id}&personne=${who}&vers=${encodeURIComponent(vers)}`)).headers.get("location")!;
    const inside = async () => { const loc = (await c.raw((await go()).replace(BASE, ""))).headers.get("location")!, state = new URL(loc).searchParams.get("state"); return (await c.raw(`/kudi/retour?passe=${seal({ v: 1, jti: randomUUID(), state, exp: Math.floor(Date.now() / 1000) + 60, plan: null, option: false, maxUsers: null, tenant: t, user: u }, secret)}`)).headers.get("location")!; };
    assert.equal(await inside(), `${BASE}/kudi/volet?raison=activer`); await enter(c, { tenant: t, user: u }); await c.ok("POST", "/kudi/activate", {});
    assert.equal(await go(), `${BASE}/volet/reunions?titre=Point`); assert.match(await go(randomUUID()), /\/kudi\/demarrer\?volet=/, "autre personne"); assert.equal(await go(u.id, "https://mechant.test/"), `${BASE}/volet`);
    await c.ok("POST", "/auth/logout"); assert.equal(await inside(), `${BASE}/volet/reunions?titre=Point`);
    const headers = async (p: string) => { const r = await c.raw(p); return [r.headers.get("x-frame-options"), /frame-ancestors ([^;]+)/.exec(r.headers.get("content-security-policy") ?? "")?.[1]]; };
    assert.deepEqual(await headers("/volet"), [null, new URL(process.env.KUDI_URL!).origin]); for (const p of ["/", "/messages", "/parametres", "/kudi/activer", "/connexion"]) assert.deepEqual(await headers(p), ["DENY", "'none'"], p);
  });
  test("même adresse e-mail : aucun rattachement sans être connecté au compte Jigi", async () => { const o = await owner(), u = { ...boss, id: randomUUID(), email: o.email }, t = { tenant: { id: randomUUID(), name: "Y" }, user: u }; const c = new Client(); await enter(c, t); assert.equal((await c.call("POST", "/kudi/activate")).status, 409); await enter(o, t); await o.ok("POST", "/kudi/activate"); assert.equal((await o.ok("GET", "/me")).orgs.length, 2); });
});
