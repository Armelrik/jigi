import { operated } from "@/server/operator";
import { audience } from "@/server/audience";
export const GET = operated(({ s, req }) => {
  const n = Number(new URL(req.url).searchParams.get("jours"));
  return audience(s.userId, [7, 30, 90].includes(n) ? n : 30);
});
