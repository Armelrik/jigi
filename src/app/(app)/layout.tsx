import { Shell } from "@/components/shell/shell";
import { requirePageSession } from "@/server/session";
import { shellMe } from "@/server/shell-me";
export default async function AppLayout({ children }: { children: React.ReactNode }) { return <Shell me={await shellMe(await requirePageSession())}>{children}</Shell>; }
