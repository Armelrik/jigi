import { expect, it } from "vitest";
import { groupTitle } from "@/domain/text";
it("un groupe sans nom affiche ses premiers membres", () => {
  expect(groupTitle("Projet", ["Awa"], "Groupe")).toBe("Projet"); expect(groupTitle(null, ["Awa", "Issa"], "Groupe")).toBe("Awa, Issa");
  expect(groupTitle(null, ["A", "B", "C", "D", "E"], "Groupe")).toBe("A, B, C +2"); expect(groupTitle(null, [], "Groupe")).toBe("Groupe");
});
