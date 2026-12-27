import { operated } from "@/server/operator";
import { SpaceInput, setOffer, usage } from "@/server/platform";
export const GET = operated(({ params }) => usage(params.id!));
export const PATCH = operated(async ({ s, params, read }) => setOffer(s, params.id!, await read(SpaceInput)));
