"use client";
import { Printer } from "lucide-react";
import { t } from "@/lib/i18n";
export const PrintButton = () => <button className="btn-primary" onClick={() => window.print()}><Printer className="h-4 w-4" />{t("Imprimer ou enregistrer en PDF")}</button>;
