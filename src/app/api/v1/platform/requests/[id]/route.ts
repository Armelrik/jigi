import { withOperator } from "@/server/db";
import { operated } from "@/server/operator";
import { RequestState } from "@/server/platform";
export const PATCH = operated(async ({ s, params, read }) => { const b = await read(RequestState); await withOperator(s.userId, (tx) => tx.offerRequest.updateMany({ where: { id: params.id }, data: b })); });
export const DELETE = operated(async ({ s, params }) => { await withOperator(s.userId, (tx) => tx.offerRequest.deleteMany({ where: { id: params.id } })); });
