/** Copie le moteur de détection (MediaPipe, licence Apache 2.0) parmi les fichiers servis par Jigi : aucune image ni requête ne sort vers un tiers. */
import { cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
const from = join(dirname(createRequire(import.meta.url).resolve("@mediapipe/tasks-vision")), "wasm");
mkdirSync("public/vision", { recursive: true });
cpSync(from, "public/vision", { recursive: true });
