import "server-only";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "./db";
import { appUrl } from "./env";
import { pageLang, translator } from "./i18n";
import { currentSession, type AppSession } from "./session";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const notFound = (what = "Élément") => new ApiError(404, "not_found", `${what} introuvable.`);
export const forbidden = (message = "Vous n'avez pas les droits nécessaires.") => new ApiError(403, "forbidden", message);

export async function clientIp() {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

/** Limite de débit partagée entre instances : lève 429 au-delà de `max` appels dans la fenêtre. */
export async function rateLimit(bucket: string, max: number, minutes: number) {
  const since = new Date(Date.now() - minutes * 60_000);
  if ((await db().rateHit.count({ where: { bucket, createdAt: { gte: since } } })) >= max) throw new ApiError(429, "rate_limited", "Trop de tentatives. Réessayez dans quelques minutes.");
  await db().rateHit.create({ data: { bucket } });
  // Ménage occasionnel : aucune fenêtre ne dépasse une heure.
  if (Math.random() < 0.01) await db().rateHit.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 86_400_000) } } });
}

type Ctx = { params: Promise<Record<string, string>> };
type Handler<S> = (c: { req: Request; params: Record<string, string>; s: S; read: <T>(schema: z.ZodType<T>) => Promise<T>; query: URLSearchParams }) => Promise<unknown>;
const Uuid = z.uuid();

function sameOrigin(req: Request) {
  // Cookies SameSite=Lax + contrôle d'origine sur toute écriture. L'application mobile envoie un jeton porteur, sans cookie.
  if (req.method === "GET" || req.headers.get("authorization")) return true;
  const origin = req.headers.get("origin");
  // Connexion depuis l'application, avant tout jeton : un téléphone n'envoie ni origine ni Sec-Fetch-Site, un navigateur toujours l'un des deux.
  if (origin === null) return !req.headers.get("sec-fetch-site") && !/(^|;\s*)(__Host-)?jigi_/.test(req.headers.get("cookie") ?? "");
  return !!origin && URL.canParse(origin) && (origin === new URL(appUrl()).origin || new URL(origin).host === req.headers.get("host"));
}

async function run<S>(req: Request, ctx: Ctx, getSession: () => Promise<S>, fn: Handler<S>) {
  const requestId = randomUUID();
  const { say } = translator(req.headers.get("x-jigi-langue") ?? (await pageLang()));
  const fail = (status: number, code: string, message: string) => NextResponse.json({ code, message: say(message), requestId }, { status, headers: { "Cache-Control": "no-store" } });
  try {
    if (!sameOrigin(req)) return fail(403, "bad_origin", "Requête refusée.");
    const s = await getSession();
    const params = (await ctx.params) ?? {}; // absent sur une route sans paramètre
    if (params.id && !Uuid.safeParse(params.id).success) throw notFound();
    const read = async <T,>(schema: z.ZodType<T>) => {
      const r = schema.safeParse(await req.json().catch(() => ({})));
      if (!r.success) throw new ApiError(422, "invalid", r.error.issues[0]?.message ?? "Saisie invalide.");
      return r.data;
    };
    const out = await fn({ req, params, s, read, query: new URL(req.url).searchParams });
    return out instanceof Response ? out : NextResponse.json(out ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof ApiError) return fail(e.status, e.code, e.message);
    if ((e as { code?: string }).code === "P2002") return fail(409, "conflict", "Cette action vient déjà d'être faite.");
    // Jamais de contenu de message ni de donnée saisie dans les journaux techniques.
    const err = e as { name?: string; code?: string; message?: string };
    console.error(JSON.stringify({ at: "api", requestId, path: new URL(req.url).pathname, name: err.name, code: err.code, message: process.env.NODE_ENV === "production" ? undefined : err.message }));
    return fail(500, "internal", "Une erreur est survenue. Réessayez.");
  }
}

/** Route réservée aux membres d'une organisation. */
export const authed = (fn: Handler<AppSession>) => (req: Request, ctx: Ctx) => run(req, ctx, async () => {
  const s = await currentSession();
  if (!s) throw new ApiError(401, "unauthenticated", "Connectez-vous pour continuer.");
  return s;
}, fn);
/** Route ouverte ; `s` est la session éventuelle. */
export const open = (fn: Handler<AppSession | null>) => (req: Request, ctx: Ctx) => run(req, ctx, () => currentSession(), fn);
