import { operated } from "@/server/operator";
import { overview } from "@/server/platform";
export const GET = operated(({ s }) => overview(s));
export const maxDuration = 60;
