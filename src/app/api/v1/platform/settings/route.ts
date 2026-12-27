import { operated } from "@/server/operator";
import { SettingsInput, saveSettings } from "@/server/platform";
export const PUT = operated(async ({ s, read }) => saveSettings(s, await read(SettingsInput)));
