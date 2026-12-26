export const appUrl = () => (process.env.APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")).replace(/\/$/, "");
export const meetingUrl = (code: string) => `${appUrl()}/r/${code}`;
export function kudiConfig() {
  const url = process.env.KUDI_URL?.replace(/\/$/, ""), secret = process.env.KUDI_SHARED_SECRET;
  return url && secret && secret.length >= 32 ? { url, secret } : null;
}
