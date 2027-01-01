import * as THREE from "three";
import { LOWER, UPPER } from "./ik";
import { READOUT } from "./satellite";

export interface Reading { joints: number[]; home: number[]; error: number; time: number }

const W = 768, H = Math.round((W * READOUT.h) / READOUT.w), PAD = 40, HISTORY = 60;
/** The layout is 768 units wide; the picture itself is smaller, so that sending it to the graphics card is quick. */
const PIXELS = 512, RATE = 15;
const INK = "#f3f8fd", SOFT = "#9fb6cb", HOT = "#ff7a3d", LINE = "#24405e";

/** The small screen that shows what the solver is doing: every joint's angle, its speed, and how close the tool is. */
export function createReadout(sun: THREE.Vector3) {
  const c = document.createElement("canvas");
  c.width = PIXELS;
  c.height = Math.round((PIXELS * H) / W);
  // Kept in main memory: reading it back from the graphics card on every update would stall the frame.
  const g = c.getContext("2d", { willReadFrequently: true, alpha: false })!, map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  g.scale(PIXELS / W, PIXELS / W);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(READOUT.w, READOUT.h), new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, sun: { value: sun } }, toneMapped: false,
    vertexShader: `varying vec2 vUv; varying vec3 vN,vV; void main(){ vUv=uv; vN=mat3(modelMatrix)*normal; vec4 w=modelMatrix*vec4(position,1.); vV=cameraPosition-w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 sun; varying vec2 vUv; varying vec3 vN,vV;
      void main(){
        vec2 k=vUv-.5; vec3 N=normalize(vN+vec3(k*.35,0.)),V=normalize(vV); vec2 e=smoothstep(.5,.47,abs(k));
        vec3 c=texture2D(map,vUv).rgb*(.35+.65*e.x*e.y);
        c+=vec3(.75,.88,1.)*pow(max(dot(N,normalize(normalize(sun)+V)),0.),60.)*.1;
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  }));

  /** Figures keep their columns, so that changing digits do not jitter. */
  const figures = (text: string, right: number, y: number, size: number, color: string) => {
    g.font = `700 ${size}px Archivo, sans-serif`;
    g.fillStyle = color;
    g.textAlign = "center";
    const cell = g.measureText("0").width;
    for (let i = text.length - 1, x = right; i >= 0; i--) { const w = /[.°]/.test(text[i]) ? cell * 0.55 : cell; g.fillText(text[i], x - w / 2, y); x -= w; }
  };
  const label = (text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left") => {
    g.font = `700 ${size}px Archivo, sans-serif`;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(text, x, y);
  };

  const speeds: number[] = [];
  let before: number[] | null = null, drawn = -1;
  /** Redraw from the latest reading, about 15 times a second. */
  function update(t: number, now: Reading) {
    const dt = t - drawn;
    if (before && dt >= 0 && dt < 1 / RATE - 0.004) return;
    // The fastest joint, in degrees a second.
    speeds.push(before && dt > 0 && dt < 0.5 ? THREE.MathUtils.radToDeg(Math.max(...now.joints.map((q, i) => Math.abs(q - before![i])))) / dt : 0);
    if (speeds.length > HISTORY) speeds.shift();
    before = [...now.joints];
    drawn = t;

    g.fillStyle = "#08121f";
    g.fillRect(0, 0, W, H);
    g.textBaseline = "middle";
    label("Joint angles", PAD, 64, 66, INK);
    label("Live", W - PAD, 64, 58, HOT, "right");
    g.beginPath();
    g.arc(W - PAD - 146, 64, 14, 0, 7);
    g.fill();

    const top = 160, row = 78, left = PAD + 92, right = W - PAD - 250;
    now.joints.forEach((q, i) => {
      const y = top + i * row, at = (a: number) => left + ((a - LOWER[i]) / (UPPER[i] - LOWER[i])) * (right - left), x = at(q), h = at(now.home[i]);
      label(`J${i + 1}`, PAD, y, 56, SOFT);
      g.fillStyle = LINE;
      g.fillRect(left, y - 9, right - left, 18);
      // From the home posture to where the joint is now.
      g.fillStyle = HOT;
      g.fillRect(Math.min(x, h), y - 9, Math.abs(x - h), 18);
      g.fillStyle = INK;
      g.fillRect(x - 7, y - 25, 14, 50);
      figures(`${THREE.MathUtils.radToDeg(q).toFixed(1).replace("-", "\u2212")}°`, W - PAD, y, 60, INK);
    });

    // The fastest joint's speed over the last few seconds.
    const line = (name: string, value: string, y: number) => { label(name, PAD, y, 50, SOFT); label(value, W - PAD, y, 50, INK, "right"); };
    line("Fastest joint", `${Math.round(speeds[speeds.length - 1])}°/s`, 710);
    const base = 808, tall = 60, step = (W - PAD * 2) / (HISTORY - 1), from = W - PAD - (speeds.length - 1) * step;
    g.fillStyle = LINE;
    g.fillRect(PAD, base, W - PAD * 2, 3);
    g.beginPath();
    speeds.forEach((s, i) => g[i ? "lineTo" : "moveTo"](from + i * step, base - Math.min(1, Math.sqrt(s / 300)) * tall));
    g.strokeStyle = HOT;
    g.lineWidth = 7;
    g.lineJoin = "round";
    g.stroke();

    line("Off by", `${(now.error * 1000).toFixed(2)} mm`, 856);
    line("Solved in", `${now.time.toFixed(1)} ms`, 910);
    map.needsUpdate = true;
  }
  return { mesh, update };
}
