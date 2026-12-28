"use client";
import { useEffect, useState } from "react";
import { DEFAULT_SAVER, addUsage, fit, monthOf, type Saver, type Usage } from "@/domain/data-saver";

const PREFS = "jigi-donnees", USED = "jigi-donnees-mois", CHANGED = "jigi-donnees-change";
const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? "null") as T | null; } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage refusé */ } };

export const saverPrefs = (): Saver => ({ ...DEFAULT_SAVER, ...read<Partial<Saver>>(PREFS) });
export function setSaver(p: Partial<Saver>) { write(PREFS, { ...saverPrefs(), ...p }); dispatchEvent(new Event(CHANGED)); }
/** Sans choix de la personne, on suit l'économiseur du téléphone ou un réseau très lent. */
export function saverOn() { const c = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection; return saverPrefs().on ?? !!(c?.saveData || /2g/.test(c?.effectiveType ?? "")); }
export const usedThisMonth = () => { const u = read<Usage>(USED); return u?.month === monthOf(new Date()) ? u.mb : 0; };
export const countUsage = (mb: number) => { if (mb > 0) write(USED, addUsage(read<Usage>(USED), mb, new Date())); };
/** Faux au premier rendu, identique à celui du serveur. */
export function useSaver() {
  const [s, set] = useState({ prefs: DEFAULT_SAVER, on: false, used: 0 });
  useEffect(() => { const f = () => set({ prefs: saverPrefs(), on: saverOn(), used: usedThisMonth() }); f(); addEventListener(CHANGED, f); return () => removeEventListener(CHANGED, f); }, []);
  return s;
}

const HEAVY = 400_000, SIDE = 1600;
/** Photo réduite avant l'envoi ; les données cachées, comme le lieu, disparaissent. L'original est gardé si rien n'est gagné. */
export async function lighten(f: File): Promise<File> {
  if (!/^image\/(jpeg|webp)$/.test(f.type) || f.size < HEAVY || !saverPrefs().light) return f;
  try {
    const img = await createImageBitmap(f), { w, h } = fit(img.width, img.height, SIDE), c = document.createElement("canvas"); c.width = w; c.height = h;
    c.getContext("2d")!.drawImage(img, 0, 0, w, h); img.close();
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.8));
    return b && b.size < f.size * 0.8 ? new File([b], f.name.replace(/\.(webp|jpe?g)$/i, "") + ".jpg", { type: "image/jpeg" }) : f;
  } catch { return f; }
}
