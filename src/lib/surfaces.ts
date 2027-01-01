import * as THREE from "three";

/** Surface textures, worked out once when the page opens. All of them tile. */
const random = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

function texture(size: number, data: Uint8ClampedArray, color = false) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  c.getContext("2d")!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, size, size), 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Turn a height map into a normal map. */
function normals(size: number, h: Float32Array, strength: number) {
  const out = new Uint8ClampedArray(size * size * 4), at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    out[i] = (dx / l) * 127 + 128; out[i + 1] = (dy / l) * 127 + 128; out[i + 2] = (1 / l) * 127 + 128; out[i + 3] = 255;
  }
  return texture(size, out);
}

/** Crinkled blanket foil: flat facets that meet in sharp creases, at two sizes. */
export function foilNormals(size = 384) {
  const h = new Float32Array(size * size), rnd = random(7);
  for (const [n, amp] of [[7, 1], [19, 0.42]]) {
    const cells = Array.from({ length: n * n }, () => [rnd(), rnd(), (rnd() - 0.5) * 2.2, (rnd() - 0.5) * 2.2, rnd() * 0.5]);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x / size) * n, v = (y / size) * n, iu = Math.floor(u), iv = Math.floor(v);
      let best = -9;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
        const c = cells[((iv + b + n) % n) * n + ((iu + a + n) % n)], dx = u - iu - a - c[0], dy = v - iv - b - c[1];
        best = Math.max(best, c[4] + c[2] * dx + c[3] * dy - 0.9 * (dx * dx + dy * dy));
      }
      h[y * size + x] += (best * amp) / n;
    }
  }
  return normals(size, h, size * 0.5);
}

/** Smudges and fine speckle, for roughness: nothing that has been handled is evenly shiny. */
export function wear(size = 256, low = 150, high = 255) {
  const rnd = random(21), out = new Uint8ClampedArray(size * size * 4), waves = Array.from({ length: 16 }, () => [Math.floor(rnd() * 9 - 4), Math.floor(rnd() * 9 - 4), rnd() * 6.28]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let s = 0;
    for (const [a, b, p] of waves) s += Math.sin(((a * x + b * y) / size) * 6.2832 + p);
    const v = low + (high - low) * THREE.MathUtils.clamp(0.5 + s * 0.09 + (rnd() - 0.5) * 0.22, 0, 1), i = (y * size + x) * 4;
    out[i] = out[i + 1] = out[i + 2] = v; out[i + 3] = 255;
  }
  return texture(size, out);
}

function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D, rnd: () => number) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, random(3));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** One solar panel: strings of near-black cells with clipped corners and hair-thin silver contacts. */
export const solarCells = () => paint(1024, 512, (g, rnd) => {
  g.fillStyle = "#3a3d42";
  g.fillRect(0, 0, 1024, 512);
  const nx = 12, ny = 5, w = 1000 / nx, h = 488 / ny;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const v = rnd() * 7, x = 12 + i * w + 1.5, y = 12 + j * h + 1.5, a = w - 3, b = h - 3, c = 13;
    g.fillStyle = `rgb(${9 + v * 0.6},${13 + v},${34 + v * 2.4})`;
    g.beginPath();
    g.moveTo(x + c, y); g.lineTo(x + a, y); g.lineTo(x + a, y + b); g.lineTo(x + c, y + b); g.lineTo(x, y + b - c); g.lineTo(x, y + c);
    g.fill();
    g.fillStyle = "rgba(150,165,190,.16)";
    for (let k = 5; k < b; k += 5) g.fillRect(x + 3, y + k, a - 6, 0.8);
    g.fillStyle = "rgba(205,212,224,.6)";
    for (const k of [0.3, 0.7]) g.fillRect(x + a * k, y, 1.5, b);
  }
});

/** Mirror tiles, as used on real radiators. */
export const mirrorTiles = () => paint(512, 512, (g, rnd) => {
  g.fillStyle = "#5d6268";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const v = 196 + rnd() * 34; g.fillStyle = `rgb(${v},${v + 3},${v + 8})`; g.fillRect(i * 64 + 1.5, j * 64 + 1.5, 61, 61); }
});
