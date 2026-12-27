import { PICTURE_MAX_BYTES } from "@/domain/pictures";
import { t } from "./i18n";

/**
 * Réduit une image avant l'envoi : quelques dizaines de Ko au lieu de plusieurs Mo, et sans les données cachées de la photo
 * (lieu, appareil). Photo : carré centré. Logo : proportions et transparence gardées.
 */
export async function shrink(file: File, kind: "photo" | "logo"): Promise<string> {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode().catch(() => { throw new Error(t("Image non reconnue. Choisissez une photo JPEG ou PNG.")); });
    const w = img.naturalWidth || 320, h = img.naturalHeight || 320;
    const draw = (side: number, white: boolean) => {
      const c = document.createElement("canvas"), k = kind === "photo" ? side / Math.min(w, h) : side / Math.max(w, h);
      c.width = kind === "photo" ? side : Math.max(1, Math.round(w * k)); c.height = kind === "photo" ? side : Math.max(1, Math.round(h * k));
      const g = c.getContext("2d")!; g.imageSmoothingQuality = "high";
      if (white) { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
      g.drawImage(img, (c.width - w * k) / 2, (c.height - h * k) / 2, w * k, h * k);
      return c;
    };
    const tries = kind === "photo" ? [() => draw(256, true).toDataURL("image/jpeg", 0.85)] : [() => draw(320, false).toDataURL("image/png"), () => draw(160, false).toDataURL("image/png"), () => draw(320, true).toDataURL("image/jpeg", 0.85)];
    for (const make of tries) { const data = make().split(",")[1]!; if (data.length * 0.75 <= PICTURE_MAX_BYTES) return data; }
    throw new Error(t("Cette image est trop lourde."));
  } finally { URL.revokeObjectURL(url); }
}
