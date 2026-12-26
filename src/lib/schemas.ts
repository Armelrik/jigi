import { z } from "zod";
export const Email = z.string().trim().toLowerCase().max(200).pipe(z.email("Adresse e-mail invalide."));
export const Name = (what: string) => z.string().trim().min(2, `Indiquez ${what}.`).max(80, "Texte trop long.");
