import { createHash } from "node:crypto";
import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/montserrat";
import "@fontsource-variable/montserrat/wght-italic.css";
import { AudienceBeacon } from "@/components/audience-beacon";
import { LangProvider } from "@/lib/i18n";
import { EN } from "@/lib/i18n/en";
import { pageLang } from "@/server/i18n";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Jigi", template: "%s · Jigi" }, description: "Communiquer. Collaborer. Avancer ensemble.", manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" }, appleWebApp: { capable: true, title: "Jigi" }, robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0b1020" };
const theme = `try{if(localStorage.getItem('jigi-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`;
const version = createHash("sha256").update(JSON.stringify(EN)).digest("hex").slice(0, 10);
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await pageLang();
  return <html lang={lang} suppressHydrationWarning><head>{lang === "en" && <script src={`/langue/en?${version}`} />}<script dangerouslySetInnerHTML={{ __html: theme }} /></head><body className="font-sans antialiased"><LangProvider lang={lang}>{children}</LangProvider><AudienceBeacon lang={lang} /></body></html>;
}
