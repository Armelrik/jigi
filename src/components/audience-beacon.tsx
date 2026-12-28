"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { PUBLIC_PAGES } from "@/domain/audience";

/**
 * Compteur des pages publiques (console) : une page vue par navigation, sans cookie ni identifiant. La « visite » est la
 * première page de la session de navigation (drapeau en sessionStorage). « Do Not Track » respecté.
 */
export function AudienceBeacon({ lang }: { lang: "fr" | "en" }) {
  const pathname = usePathname();
  useEffect(() => {
    if (!(PUBLIC_PAGES as readonly string[]).includes(pathname) || navigator.doNotTrack === "1") return;
    let first = false;
    try { first = !sessionStorage.getItem("jigi-visite"); sessionStorage.setItem("jigi-visite", "1"); } catch { /* navigation privée */ }
    const body = JSON.stringify({ path: pathname, referrer: first ? document.referrer : "", utm: first ? new URLSearchParams(location.search).get("utm_source") ?? "" : "", width: innerWidth, lang, first });
    if (!navigator.sendBeacon?.("/api/v1/vue", new Blob([body], { type: "application/json" }))) void fetch("/api/v1/vue", { method: "POST", body, keepalive: true }).catch(() => undefined);
  }, [pathname, lang]);
  return null;
}
