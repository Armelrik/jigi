import { NextResponse } from "next/server";
import { ANDROID, androidKey } from "@/domain/app";
import { appUrl } from "@/server/env";
import { ApiError, clientIp, rateLimit } from "@/server/http";
import { downloadUrl, storageConfig, storedSize } from "@/server/storage";

/** Lien stable vers la dernière application Android ; le stockage reste privé et la remet par un lien court. */
export async function GET() {
  const back = NextResponse.redirect(`${appUrl()}/presentation`, 302);
  try {
    await rateLimit(`apk:${await clientIp()}`, 20, 60);
    if (!storageConfig() || !(await storedSize(androidKey))) return back;
    const url = await downloadUrl(androidKey, { type: "application/vnd.android.package-archive", disposition: `attachment; filename="jigi-${ANDROID.version}.apk"`, seconds: 600 });
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
  } catch (e) { if (!(e instanceof ApiError)) console.error(JSON.stringify({ at: "apk", error: (e as Error).name })); return back; }
}
