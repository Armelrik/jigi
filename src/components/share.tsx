"use client";
import { MessageCircle } from "lucide-react";
import { t } from "@/lib/i18n";
/** Ouvre WhatsApp avec le message prêt ; la personne choisit elle-même à qui l'envoyer. */
export const WhatsApp = ({ text, url, className = "btn-soft px-2.5 py-1.5 text-xs" }: { text: string; url: string; className?: string }) => (
  <a className={className} href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" />{t("Partager sur WhatsApp")}</a>
);
