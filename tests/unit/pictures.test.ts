import { expect, it } from "vitest";
import { readImage } from "@/domain/pictures";
const png = (w: number, h: number) => { const b = Buffer.alloc(40); Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13]).copy(b); b.write("IHDR", 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
it("reconnaît PNG et JPEG par leur contenu, avec leurs dimensions", () => {
  expect(readImage(png(320, 90))).toEqual({ mime: "image/png", width: 320, height: 90 });
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 17, 8, 0, 200, 1, 0, 3, 0, 0, 0, 0]);
  expect(readImage(jpeg)).toEqual({ mime: "image/jpeg", width: 256, height: 200 });
});
it("refuse le reste sans planter, même tronqué", () => {
  for (const b of ["", "<svg onload=alert(1)>", "GIF89a", "<html>"]) expect(readImage(Buffer.from(b))).toBeNull();
  for (let n = 0; n < 34; n++) expect(readImage(png(1, 1).subarray(0, n))).toBeNull();
  for (const b of [[0xff, 0xd8], [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0], [0xff, 0xd8, 0xff, 0xc0, 0, 17], [0xff, 0xd8, ...Array(50).fill(0xff)]]) expect(readImage(Uint8Array.from(b))).toBeNull();
});
