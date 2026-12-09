// Ejecutar: node --experimental-strip-types src/lib/youtube.test.ts
import assert from "node:assert/strict";
import { parseYouTubeId } from "./youtube.ts";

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

console.log("youtube.test ok");
