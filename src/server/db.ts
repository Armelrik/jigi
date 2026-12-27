import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const g = globalThis as unknown as { jigiPrisma?: PrismaClient };
export function db(): PrismaClient {
  if (!process.env.APP_DATABASE_URL) throw new Error("APP_DATABASE_URL n'est pas défini.");
  return (g.jigiPrisma ??= new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.APP_DATABASE_URL }) }));
}

export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function scoped<T>(key: "app.tenant_id" | "app.user_id" | "app.lookup" | "app.operator_id", value: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config(${key}, ${value}, true)`;
    return fn(tx);
  }, { maxWait: 10_000, timeout: 20_000 });
}

/** Transaction limitée à une organisation : la base refuse toute ligne d'une autre. */
export function withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>) {
  if (!UUID.test(tenantId)) throw new Error("Contexte d'organisation invalide.");
  return scoped("app.tenant_id", tenantId, fn);
}
/** Lecture des seules organisations d'une personne. */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>) {
  if (!UUID.test(userId)) throw new Error("Contexte utilisateur invalide.");
  return scoped("app.user_id", userId, fn);
}
/** Console de gestion : la base vérifie elle-même que cette personne est inscrite dans `operators`. */
export function withOperator<T>(userId: string, fn: (tx: Tx) => Promise<T>) {
  if (!UUID.test(userId)) throw new Error("Contexte utilisateur invalide.");
  return scoped("app.operator_id", userId, fn);
}
/** Lecture d'une seule ligne désignée par son secret exact (lien d'invitation, code de réunion, espace Kudi). */
export function withLookup<T>(value: string, fn: (tx: Tx) => Promise<T>) {
  return scoped("app.lookup", value, fn);
}
/** Change d'organisation au cours d'une transaction (création d'une organisation). */
export const enterTenant = (tx: Tx, tenantId: string) => tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
