"use client";
import type { LocalVideoTrack } from "livekit-client";

const KEY = "jigi-blur", SLOW = 70, SAMPLE = 45;
export const blurWanted = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
export const rememberBlur = (on: boolean) => { try { if (on) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch { /* stockage refusé */ } };
/** Le moteur (environ 3 Mo) n'est téléchargé que par les personnes qui activent le flou. */
const lib = () => import("@livekit/track-processors");
export async function blurSupported() { try { return (await lib()).supportsBackgroundProcessors(); } catch { return false; } }

/** Tout se passe sur l'appareil. `onSlow` : appareil trop lent pour tenir une image fluide. */
export async function createBlur(onSlow?: () => void) {
  const { BackgroundProcessor } = await lib(); let n = 0, total = 0, told = false;
  return BackgroundProcessor({
    // Fond bien flou ; contour resserré sur la personne et stable d'une image à l'autre.
    mode: "background-blur", blurRadius: 40, alphaRange: [0.45, 0.85], temporalSmoothing: true, maxFps: 24, assetPaths: { tasksVisionFileSet: "/vision", modelAssetPath: "/vision/selfie_segmenter.tflite" },
    // Les premières images servent au démarrage du moteur : elles ne comptent pas.
    onFrameProcessed: (s) => { if (told || !onSlow || ++n <= 15) return; total += s.processingTimeMs; if (n === 15 + SAMPLE) { if (total / SAMPLE > SLOW) { told = true; onSlow(); } n = 15; total = 0; } },
  });
}
export async function setBlur(track: LocalVideoTrack, on: boolean, onSlow?: () => void) {
  if (on && !track.getProcessor()) await track.setProcessor(await createBlur(onSlow));
  else if (!on && track.getProcessor()) await track.stopProcessor();
}
