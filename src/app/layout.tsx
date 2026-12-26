import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/montserrat";
import "@fontsource-variable/montserrat/wght-italic.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Jigi", template: "%s · Jigi" }, description: "Communiquer. Collaborer. Avancer ensemble.", manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" }, appleWebApp: { capable: true, title: "Jigi" }, robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0b1020" };
const theme = `try{if(localStorage.getItem('jigi-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`;
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="fr" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: theme }} /></head><body className="font-sans antialiased">{children}</body></html>;
}
