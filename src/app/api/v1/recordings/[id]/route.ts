import { authed } from "@/server/http";
import { deleteRecording, retryRecording } from "@/server/recordings";
export const maxDuration = 300;
/** Lance ou relance la transcription, puis le compte rendu. */
export const POST = authed(({ s, params }) => retryRecording(s, params.id!));
export const DELETE = authed(({ s, params }) => deleteRecording(s, params.id!));
