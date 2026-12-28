/** Dépose l'application Android de la version déclarée dans src/domain/app.ts : S3_… pnpm app:publish <fichier.apk> */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { AwsClient } from "aws4fetch";
import { ANDROID, androidKey } from "../src/domain/app";
const e = process.env, file = readFileSync(process.argv[2]!), size = Math.round(file.length / 1e6);
if (file.subarray(0, 2).toString() !== "PK") throw new Error("Ce fichier n'est pas un APK.");
if (size !== ANDROID.megabytes) throw new Error(`Taille à mettre à jour dans src/domain/app.ts : ${size} Mo.`);
const c = new AwsClient({ accessKeyId: e.S3_ACCESS_KEY_ID!, secretAccessKey: e.S3_SECRET_ACCESS_KEY!, service: "s3", region: e.S3_REGION || "auto" });
const r = await c.fetch(`${e.S3_ENDPOINT}/${e.S3_BUCKET}/${androidKey}`, { method: "PUT", body: file, headers: { "content-type": "application/vnd.android.package-archive", "content-length": String(file.length) } });
console.log(r.ok ? `Déposé : ${androidKey}` : `Refusé (${r.status}) : ${await r.text()}`); process.exitCode = r.ok ? 0 : 1;
