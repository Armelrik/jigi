import { expect, it } from "vitest";
import { cleanMime, cleanName, disposition, fileSize, isBlocked, isImage } from "@/domain/files";
it("noms de fichier : chemin, inversion de sens et longueur", () => {
  expect(cleanName("C:\\docs\\Devis été.pdf")).toBe("Devis été.pdf"); expect(cleanName("../../etc/passwd")).toBe("passwd"); expect(cleanName("facture\u202Efdp.exe")).toBe("facturefdp.exe"); expect(cleanName("a\r\nb.txt")).toBe("ab.txt"); expect(cleanName("..")).toBe("fichier");
  const long = cleanName("x".repeat(300) + ".pdf"); expect(long).toHaveLength(150); expect(long.endsWith(".pdf")).toBe(true);
});
it("programmes refusés, même maquillés", () => { for (const n of ["a.exe", "a.PDF.Exe", "x.apk", cleanName("a.exe. "), cleanName("a\u202E.bat")]) expect(isBlocked(n), n).toBe(true); for (const n of ["a.pdf", "exe.docx", "photo.jpg"]) expect(isBlocked(n), n).toBe(false); });
it("aperçu réservé aux images sûres", () => { expect(isImage("image/png")).toBe(true); expect(isImage("image/svg+xml")).toBe(false); expect(cleanMime("IMAGE/PNG")).toBe("image/png"); expect(cleanMime("text/html; x")).toBe("application/octet-stream"); });
it("en-tête de téléchargement sans injection", () => { expect(disposition('Été "1"\'s.pdf')).toBe(`attachment; filename="_t_ _1_'s.pdf"; filename*=UTF-8''%C3%89t%C3%A9%20%221%22%27s.pdf`); });
it("tailles", () => { expect(fileSize(900)).toBe("900 o"); expect(fileSize(1536)).toBe("1,5 Ko"); expect(fileSize(50 * 1024 ** 2)).toBe("50 Mo"); expect(fileSize(5 * 1024 ** 3)).toBe("5 Go"); });
