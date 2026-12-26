import { notFound } from "next/navigation";
import { pageTitle } from "@/server/i18n";
import { ReportScreen } from "@/components/report";
export const generateMetadata = pageTitle("Compte rendu");
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) notFound(); return <ReportScreen id={id} />; }
