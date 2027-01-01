import * as THREE from "three";
import { LOWER, UPPER } from "./ik";
import { READOUT } from "./satellite";

/** One frame of the solver: angles in radians, the gripper's position from the arm's base and its error in metres, solve time in milliseconds. */
export interface Reading { joints: number[]; home: number[]; tool: number[]; error: number; time: number }

/** The layout is 700 units wide; the picture is smaller, so that sending it to the graphics card is quick. */
const W = 700, H = (W * READOUT.h) / READOUT.w, PIXELS = 512, RATE = 15, PAD = 30, HISTORY = 60;
const INK = "#f3f8fd", SOFT = "#9fb6cb", HOT = "#ff7a3d", LINE = "#2a4a6c";

const vertexShader = `varying vec2 vUv; varying vec3 vN,vX,vY,vV;
  void main(){ vUv=uv; mat3 m=mat3(modelMatrix); vN=m*vec3(0.,0.,1.); vX=m*vec3(1.,0.,0.); vY=m*vec3(0.,1.,0.);
    vec4 w=modelMatrix*vec4(position,1.); vV=cameraPosition-w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
// An old flat display: uneven backlight, glow round bright text, colour fringes near the edges, scanlines,
// grain, a slow rolling band, now and then a line that slips, and the Sun on the glass.
const fragmentShader = `uniform sampler2D map; uniform vec3 sun; uniform float time,seed; varying vec2 vUv; varying vec3 vN,vX,vY,vV;
  float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  void main(){
    vec2 k=vUv-.5, uv=vUv; float tick=floor(time*24.);
    // A narrow strip slips sideways for a moment, every few seconds.
    float when=floor(time*3.+seed*5.), slip=step(.93,hash(vec2(when,seed)))*step(.35,fract(time*3.+seed*5.));
    float strip=step(abs(vUv.y-hash(vec2(seed,when))),.05);
    uv.x+=slip*strip*.012*(hash(vec2(tick,seed))-.3);
    vec2 split=k*.0045*dot(k,k)*4.;
    vec3 c=vec3(texture2D(map,uv+split).r,texture2D(map,uv).g,texture2D(map,uv-split).b);
    c+=(texture2D(map,uv,2.5).rgb*.16+texture2D(map,uv,4.).rgb*.22);
    c*=1.25-.5*smoothstep(.1,.5,length(k*vec2(.75,.85)));
    // Scanlines about three pixels apart at any distance.
    float rows=exp2(floor(log2(1./(2.6*max(fwidth(vUv.y),1e-4)))));
    c*=1.-.2*(.5+.5*sin(vUv.y*rows*6.2832));
    float band=1.-smoothstep(0.,.14,abs(fract(vUv.y+time*.09+seed*.37)-.5));
    float n=hash(floor(gl_FragCoord.xy)+mod(tick,97.)*vec2(17.,31.)+seed*7.)-.5;
    c*=1.+band*.1+n*.22; c+=vec3(.5,.7,1.)*(max(n,0.)*.035+band*.006);
    vec3 N=normalize(normalize(vN)+normalize(vX)*k.x*.5+normalize(vY)*k.y*.5),V=normalize(vV),S=normalize(sun);
    float h=max(dot(N,normalize(S+V)),0.);
    c+=vec3(1.,.96,.9)*smoothstep(-.05,.2,dot(N,S))*(pow(h,260.)*.35+pow(h,24.)*.05);
    c+=vec3(.5,.72,1.)*(pow(1.-max(dot(N,V),0.),4.)*.25+.004);
    // The glass is dark at its rim, where no picture reaches.
    vec2 e=(.5-abs(k))*vec2(${(READOUT.w / READOUT.h).toFixed(3)},1.); c*=smoothstep(.004,.03,min(e.x,e.y));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }`;

/** The screens round the small module, which show what the solver is doing. They go on `mounts`: upper, front, lower, underneath. */
export function createReadouts(sun: THREE.Vector3, mounts: THREE.Object3D[], still: boolean) {
  const time = { value: 1 };
  let g: CanvasRenderingContext2D;

  const text = (words: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left") => {
    g.font = `600 ${size}px Roboto, sans-serif`;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(words, x, y);
  };
  const signed = (n: number, digits: number) => n.toFixed(digits).replace("-", "\u2212");
  const row = (name: string, value: string, y: number, size: number) => { text(name, PAD, y, size, SOFT); text(value, W - PAD, y, size, INK, "right"); };

  const speeds: number[] = [];
  let before: number[] | null = null;
  const pictures: ((now: Reading, dt: number) => void)[] = [
    // Upper: the fastest joint's speed over the last few seconds.
    (now, dt) => {
      speeds.push(before && dt < 0.5 ? THREE.MathUtils.radToDeg(Math.max(...now.joints.map((q, i) => Math.abs(q - before![i])))) / dt : 0);
      if (speeds.length > HISTORY) speeds.shift();
      before = [...now.joints];
      row("Fastest joint", `${Math.round(speeds[speeds.length - 1])}°/s`, 66, 72);
      const base = H - 36, tall = 120, step = (W - PAD * 2) / (HISTORY - 1), from = W - PAD - (speeds.length - 1) * step;
      g.fillStyle = LINE;
      g.fillRect(PAD, base, W - PAD * 2, 4);
      g.beginPath();
      speeds.forEach((s, i) => g[i ? "lineTo" : "moveTo"](from + i * step, base - Math.min(1, Math.sqrt(s / 300)) * tall));
      g.strokeStyle = HOT;
      g.lineWidth = 9;
      g.lineJoin = "round";
      g.stroke();
    },
    // Front: every joint's angle, and where that is between its limits.
    (now) => {
      const wide = (W - PAD * 2 - 44) / 2, high = (H - 26) / 4;
      now.joints.forEach((q, i) => {
        const x = PAD + (i > 3 ? wide + 44 : 0), y = 13 + high * ((i % 4) + 0.42), at = (a: number) => x + ((a - LOWER[i]) / (UPPER[i] - LOWER[i])) * wide, p = at(q), h = at(now.home[i]);
        text(`J${i + 1}`, x, y, 46, SOFT);
        text(`${signed(THREE.MathUtils.radToDeg(q), 1)}°`, x + wide, y, 54, INK, "right");
        g.fillStyle = LINE;
        g.fillRect(x, y + 30, wide, 7);
        // From the home posture to where the joint is now.
        g.fillStyle = HOT;
        g.fillRect(Math.min(p, h), y + 30, Math.abs(p - h), 7);
        g.fillStyle = INK;
        g.fillRect(p - 5, y + 26, 10, 15);
      });
      text("Live", W - PAD, 13 + high * 3.42, 50, HOT, "right");
      g.beginPath();
      g.arc(W - PAD - 118, 13 + high * 3.42, 13, 0, 7);
      g.fill();
    },
    // Lower: how close the gripper is, and how long the solver took.
    (now) => { row("Off by", `${(now.error * 1000).toFixed(2)} mm`, H * 0.3, 78); row("Solved in", `${now.time.toFixed(1)} ms`, H * 0.7, 78); },
    // Underneath: where the gripper is, from the arm's base.
    (now) => ["X", "Y", "Z"].forEach((axis, i) => row(`Gripper ${axis}`, `${signed(now.tool[i], 3)} m`, H * (0.21 + i * 0.29), 66)),
  ];

  const panels = mounts.map((mount, i) => {
    const c = document.createElement("canvas");
    c.width = PIXELS;
    c.height = Math.round((PIXELS * H) / W);
    // Kept in main memory: reading it back from the graphics card on every update would stall the frame.
    const ctx = c.getContext("2d", { willReadFrequently: true, alpha: false })!, map = new THREE.CanvasTexture(c);
    ctx.scale(PIXELS / W, PIXELS / W);
    ctx.textBaseline = "middle";
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    mount.add(new THREE.Mesh(new THREE.PlaneGeometry(READOUT.w, READOUT.h), new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, sun: { value: sun }, time, seed: { value: i + 1 } }, toneMapped: false, vertexShader, fragmentShader,
    })));
    return { ctx, map, picture: pictures[i], drawn: -1 };
  });

  /** Each screen is redrawn about 15 times a second. They take turns, so that no single frame has to do them all. */
  return function update(t: number, now: Reading) {
    if (!still) time.value = t;
    for (const p of [...panels].sort((a, b) => a.drawn - b.drawn)) {
      const dt = t - p.drawn;
      if (p.drawn >= 0 && dt >= 0 && dt < 1 / RATE - 0.004 && !still) return;
      const first = p.drawn < 0;
      g = p.ctx;
      g.fillStyle = "#0a1a2c";
      g.fillRect(0, 0, W, H);
      p.picture(now, first || dt <= 0 ? 1 : dt);
      p.map.needsUpdate = true;
      p.drawn = t;
      if (!first && !still) return;
    }
  };
}
