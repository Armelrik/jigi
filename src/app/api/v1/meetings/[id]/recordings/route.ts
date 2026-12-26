import { z } from "zod";
import { authed, rateLimit } from "@/server/http";
import { readReport, startRecording, stopRecording } from "@/server/recordings";
/** La consultation peut relancer une transcription en pause, après la réponse. */
export const maxDuration = 300;
export const GET = authed(({ s, params }) => readReport(s, params.id!));
export const POST = authed(async ({ s, params, read }) => {
  const b = await read(z.object({ video: z.boolean(), transcribe: z.boolean() }));
  await rateLimit(`recording:${s.membershipId}`, 30, 60);
  return startRecording(s, params.id!, b);
});
/** Arrête la capture en cours ; ce qui est enregistré est gardé. */
export const DELETE = authed(({ s, params }) => stopRecording(s, params.id!));
