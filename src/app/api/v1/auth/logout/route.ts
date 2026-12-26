import { open } from "@/server/http";
import { closeSession } from "@/server/session";
export const POST = open(async () => { await closeSession(); });
