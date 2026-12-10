// Ejecutar: node --experimental-strip-types src/lib/youtube.test.ts
import assert from "node:assert/strict";
import { parseDuration, parseYouTubeId } from "./youtube.ts";

const id = "dQw4w9WgXcQ";
for (const u of [
  `https://www.youtube.com/watch?v=${id}&t=10s`,
  `https://youtu.be/${id}?si=abc`,
  `https://youtube.com/shorts/${id}`,
  `https://m.youtube.com/watch?v=${id}`,
  `https://music.youtube.com/watch?v=${id}`,
  `https://www.youtube.com/embed/${id}`,
  `  https://www.youtube.com/live/${id}  `,
]) assert.equal(parseYouTubeId(u), id, u);

for (const u of ["hola", "https://vimeo.com/123", "https://youtube.com/watch?v=corto", "https://evil.com/watch?v=" + id])
  assert.equal(parseYouTubeId(u), null, u);

assert.equal(parseDuration("PT4M13S"), 253);
assert.equal(parseDuration("PT1H2M"), 3720);
assert.equal(parseDuration("PT45S"), 45);
assert.equal(parseDuration("P1DT2H"), 93600);
assert.equal(parseDuration("P0D"), 0);
assert.equal(parseDuration("raro"), null);

console.log("youtube.test ok");
