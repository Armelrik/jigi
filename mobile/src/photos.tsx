import { createContext, useMemo } from "react";
import type { Person } from "../../src/lib/types";
import { usePoll } from "@/use-poll";

/** Photos des membres de l'espace, par identifiant de membre. */
export const Photos = createContext<Map<string, string>>(new Map());
export function PhotosProvider({ children }: { children: React.ReactNode }) {
  const { data } = usePoll<Person[]>("/members", 5 * 60_000);
  const photos = useMemo(() => new Map((data ?? []).flatMap((p) => (p.photo ? [[p.id, p.photo] as const] : []))), [data]);
  return <Photos.Provider value={photos}>{children}</Photos.Provider>;
}
