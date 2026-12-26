/**
 * Autorise le navigateur à envoyer des fichiers depuis Jigi. À lancer une fois par espace de stockage :
 *   S3_ENDPOINT=… S3_BUCKET=… S3_REGION=… S3_ACCESS_KEY_ID=… S3_SECRET_ACCESS_KEY=… pnpm storage:cors https://jigi.exemple.com
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";
const origins = process.argv.slice(2), e = process.env;
if (!origins.length || !origins.every((o) => URL.canParse(o) && new URL(o).origin === o)) throw new Error("Indiquez les origines autorisées, par exemple https://jigi.exemple.com");
const body = `<CORSConfiguration><CORSRule>${origins.map((o) => `<AllowedOrigin>${o}</AllowedOrigin>`).join("")}<AllowedMethod>PUT</AllowedMethod><AllowedHeader>content-type</AllowedHeader><MaxAgeSeconds>3600</MaxAgeSeconds></CORSRule></CORSConfiguration>`;
const c = new AwsClient({ accessKeyId: e.S3_ACCESS_KEY_ID!, secretAccessKey: e.S3_SECRET_ACCESS_KEY!, service: "s3", region: e.S3_REGION || "auto" });
void c.fetch(`${e.S3_ENDPOINT}/${e.S3_BUCKET}?cors`, { method: "PUT", body, headers: { "content-type": "application/xml", "content-md5": createHash("md5").update(body).digest("base64") } }).then(async (r) => { console.log(r.ok ? `Autorisé : ${origins.join(", ")}` : `Refusé (${r.status}) : ${await r.text()}`); process.exitCode = r.ok ? 0 : 1; });
