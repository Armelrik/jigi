import { describe, expect, it } from "vitest";
import { randomAvatar, readAvatar, writeAvatar } from "@/domain/avatar";
describe("avatar", () => {
  it("relit ce qu'il écrit et refuse tout le reste", () => {
    expect(readAvatar(writeAvatar({ skin: 5, hair: 9, face: 5, outfit: 4, color: 7 }))).toEqual({ skin: 5, hair: 9, face: 5, outfit: 4, color: 7 });
    for (const bad of ["", null, undefined, 12345, "6", "60000", "00050", "00008", "0000a", "000000", "<svg>"]) expect(readAvatar(bad)).toBeNull();
  });
  it("tire toujours un choix valable", () => { for (const r of [0, 0.5, 0.999999]) expect(readAvatar(randomAvatar(() => r))).not.toBeNull(); });
});
