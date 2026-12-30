import { redirect } from "next/navigation";
import { VoletShell } from "@/components/volet";
import { shellMe } from "@/server/shell-me";
import { currentSession } from "@/server/session";
export default async function Layout({ children }: { children: React.ReactNode }) {
  const s = await currentSession(); if (!s) redirect("/kudi/volet?raison=session");
  return <VoletShell me={await shellMe(s)}>{children}</VoletShell>;
}
