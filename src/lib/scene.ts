import * as THREE from "three";
import { createArm } from "./arm";
import { createEarth, createStars, glowTexture } from "./earth";
import { bake } from "./bake";
import { APOTHEM, createSatellite, FACE } from "./satellite";
import { createReadouts } from "./readout";
import { ALTITUDE, createSim } from "./sim";

export interface CardMedia { title: string; image: string; alt?: string; video?: string }
interface Options {
  cards: CardMedia[];
  day: string;
  night: string;
  still: boolean;
  /** Where the page sits inside the monitor, in CSS pixels. */
  screen(): { left: number; top: number; width: number; height: number };
  /** How to lay the page on the screen, as a CSS transform of its top left corner. Null once it can scroll by itself. */
  onPage(transform: string | null): void;
  /** How far the page has scrolled past the top of the screen, in CSS pixels. */
  scrolled(): number;
  /** The card the arm is holding or fetching, or -1. */
  onPick(i: number): void;
  onOpen(i: number): void;
}

const H = 0.64, SPINE = 0.09, W = (H * 4) / 3 + SPINE;
const TURN = 0.96, STEP = 0.185, GRIP = new THREE.Vector3(0, H / 2 - 0.016, -0.014);
/** The camera swings down by this much to face the screen. */
const SWING = Math.PI / 4, FOV = 30, DOCK_FOV = 62;
/** Which way Earth is from the satellite, in radians off the line of sight. */
const EARTH_YAW = 0.1, EARTH_PITCH = -0.16;
const { lerp, smoothstep, clamp } = THREE.MathUtils;
/** Points the gripper down at a card's top edge. */
const DOWN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
type Pose = { p: THREE.Vector3; yaw: number; back: number };

export async function createScene(canvas: HTMLCanvasElement, opts: Options) {
  // The canvas lies over the page. Its background is opaque; the monitor's glass is a hole in it.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#010207");
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 400);

  const loader = new THREE.TextureLoader();
  const load = async (url: string) => { const t = await loader.loadAsync(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const [day, night, ...images] = await Promise.all([loader.loadAsync(opts.day), loader.loadAsync(opts.night), ...opts.cards.map((c) => load(c.image))]);
  const n = images.length, sim = createSim();

  // ----- Earth, stars, Sun -----
  const R = 10, earth = createEarth(renderer, day, night), stars = createStars(2400, 180);
  earth.group.scale.setScalar(R);
  const glare = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture([[0, "#fff"], [0.02, "#fff"], [0.04, "rgba(255,240,216,.6)"], [0.16, "rgba(255,206,160,.16)"], [0.5, "rgba(140,170,255,.035)"], [1, "rgba(0,0,0,0)"]], 512),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false,
  }));
  scene.add(stars, earth.group, glare);

  const key = new THREE.DirectionalLight("#fff3e2", 4.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5, near: 0.5, far: 8 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.006;
  const earthshine = new THREE.HemisphereLight("#8fc0ff", "#10141f", 0.6);
  /** Light bounced off Earth, which rims the metal on the side that faces it. */
  const bounce = new THREE.DirectionalLight("#5fa4ff", 0);
  const fill = new THREE.DirectionalLight("#bcd4ff", 0.5);
  fill.position.set(-2, -0.6, 4);
  scene.add(key, earthshine, bounce, fill);

  // A small studio to reflect, turned so that its bright panel always sits where the Sun is.
  const studio = new THREE.Scene();
  const panel = (color: string, k: number, at: [number, number, number], w: number, h: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    studio.add(m);
  };
  panel("#fff1df", 14, [0, 0, 8], 4, 4);
  panel("#6f9ce0", 0.9, [0, -7, -4], 12, 9);
  panel("#39465e", 0.7, [0, 7, 0], 12, 12);
  panel("#2a2f3a", 0.8, [-8, 0, 0], 10, 10);
  // Thin bright strips and dark gaps, so that foil and machined metal have something crisp to pick up.
  for (const [x, y, k] of [[-5, 4, 5], [5, 5, 3], [6, -3, 2.4], [-6, -2, 1.6]]) panel("#dfe9ff", k, [x, y, 3], 0.7, 6);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(studio, 0.02).texture;
  const aim = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);

  // ----- satellite and arm -----
  const sat = createSatellite(), arm = createArm(), showReadings = createReadouts(sim.sun, sat.readouts, opts.still);
  scene.add(sat.group, arm.root);

  // ----- cards -----
  const rounded = (w: number, h: number, r: number, at = new THREE.Shape()) => {
    at.moveTo(-w / 2 + r, -h / 2);
    at.lineTo(w / 2 - r, -h / 2).absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0, false);
    at.lineTo(w / 2, h / 2 - r).absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2, false);
    at.lineTo(-w / 2 + r, h / 2).absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI, false);
    at.lineTo(-w / 2, -h / 2 + r).absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5, false);
    return at;
  };
  const slab = new THREE.ExtrudeGeometry(rounded(W, H, 0.026), { depth: 0.016, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, -0.022);
  const slabMat = new THREE.MeshPhysicalMaterial({ color: "#c8d2de", metalness: 0.95, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1 });
  const glass = new THREE.PlaneGeometry(W, H);
  await Promise.all([document.fonts.load("700 60px Archivo"), document.fonts.load("600 60px Roboto")]).catch(() => {});
  const spine = (title: string) => {
    const c = document.createElement("canvas");
    c.width = 144;
    c.height = 1024;
    const g = c.getContext("2d")!;
    g.fillStyle = "#07111f";
    g.fillRect(0, 0, 144, 1024);
    g.translate(72, 970);
    g.rotate(-Math.PI / 2);
    g.fillStyle = "#fff";
    g.textBaseline = "middle";
    for (let size = 76; size > 30; size -= 2) { g.font = `700 ${size}px Archivo, sans-serif`; if (g.measureText(title).width < 920) break; }
    g.fillText(title, 0, 4);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    return t;
  };
  const cards = images.map((map, i) => {
    const group = new THREE.Group();
    const body = new THREE.Mesh(slab, slabMat);
    body.castShadow = body.receiveShadow = true;
    const u = { map: { value: map }, next: { value: map }, spine: { value: spine(opts.cards[i].title) }, mixed: { value: 0 }, raw: { value: 0 }, light: { value: 1 }, gloss: { value: 1 }, sun: { value: sim.sun }, size: { value: new THREE.Vector2(W, H) }, sp: { value: SPINE } };
    const face = new THREE.Mesh(glass, new THREE.ShaderMaterial({
      uniforms: u, toneMapped: false,
      vertexShader: `varying vec2 vUv; varying vec3 vN,vX,vY,vV;
        void main(){ vUv=uv; mat3 m=mat3(modelMatrix); vN=m*vec3(0.,0.,1.); vX=m*vec3(1.,0.,0.); vY=m*vec3(0.,1.,0.);
          vec4 w=modelMatrix*vec4(position,1.); vV=cameraPosition-w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform sampler2D map,next,spine; uniform float mixed,raw,light,sp,gloss; uniform vec3 sun; uniform vec2 size; varying vec2 vUv; varying vec3 vN,vX,vY,vV;
        float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        // Position inside the nearest hexagon (xy) and which hexagon it is (zw).
        vec4 hexagon(vec2 p){ const vec2 s=vec2(1.,1.7320508); vec4 c=floor(vec4(p,p-vec2(.5,1.))/s.xyxy)+.5; vec4 h=vec4(p-c.xy*s,p-(c.zw+.5)*s);
          return dot(h.xy,h.xy)<dot(h.zw,h.zw) ? vec4(h.xy,c.xy) : vec4(h.zw,c.zw+.5); }
        void main(){
          vec2 p=vUv*size, q=abs(p-size*.5)-size*.5+.022; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.022;
          if(d>-.003) discard;
          vec2 iuv=vec2((p.x-sp)/(size.x-sp),vUv.y);
          vec3 b=texture2D(next,iuv).rgb; if(raw>.5) b=pow(b,vec3(2.2)); // video frames arrive undecoded
          vec3 c=p.x<sp ? texture2D(spine,vec2(p.x/sp,vUv.y)).rgb : mix(texture2D(map,iuv).rgb,b,mixed);
          vec3 N=normalize(vN),V=normalize(vV),S=normalize(sun);
          float up=smoothstep(-.05,.2,dot(N,S));
          c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.08)*light*(.62+.46*smoothstep(-.1,.9,dot(N,S)));
          // Cover glass pressed with microscopic hexagons. Each is a tiny lens with its own slight tilt, so sunlight
          // breaks into fine points instead of one white haze. They fade out before they get too small to draw.
          const float CELL=.0165; vec2 g=p/CELL; vec4 x=hexagon(g); vec2 a=abs(x.xy);
          float edge=.5-max(a.x,dot(a,vec2(.5,.8660254))), w=max(fwidth(g.x),fwidth(g.y)), fine=1.-smoothstep(.22,.6,w);
          float groove=(1.-smoothstep(.02,.05+w,edge))*fine;
          vec2 tilt=x.xy*.16+(vec2(hash(x.zw),hash(x.zw+7.3))-.5)*.13;
          // The sheet bulges slightly, so the Sun's reflection slides across it as the orbit turns.
          vec2 k=vUv-.5; vec3 X=normalize(vX),Y=normalize(vY),H=normalize(S+V),M=normalize(N+X*k.x*2.2+Y*k.y*2.4), m=normalize(M+(X*tilt.x+Y*tilt.y)*fine);
          float near=pow(max(dot(M,H),0.),26.), spark=pow(max(dot(m,H),0.),420.), core=pow(max(dot(M,H),0.),700.);
          float band=exp(-pow(dot(k,vec2(.8,.6))-dot(H-N,X)*.62,2.)*260.);
          float sheen=clamp(near+band*.5,0.,1.);
          c*=1.-groove*gloss*(.1+.16*sheen);
          c+=vec3(1.,.95,.87)*up*gloss*(p.x<sp?.4:1.)*(spark*.55+core*.5+groove*sheen*.1+sheen*.018);
          // A thin coating tints the glass at shallow angles, like a camera lens.
          float graze=1.-max(dot(N,V),0.);
          vec3 film=.5+.5*cos(6.28318*(vec3(.0,.33,.62)+graze*1.5+k.y*.35+hash(x.zw)*.07*fine));
          c+=film*vec3(.35,.6,1.)*graze*graze*(.05+.1*sheen*up)*(.4+.6*gloss);
          c+=vec3(.5,.72,1.)*pow(graze,5.)*.22;
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`,
    }));
    face.position.z = 0.0005;
    face.userData.i = i;
    group.add(body, face);
    scene.add(group);
    return { group, face, u, want: 0, ready: 0, lift: 0, lit: 1, carried: false, slip: new THREE.Vector3(), slipYaw: 0, slipV: new THREE.Vector4() };
  });

  const seconds = new Map<number, { texture: THREE.Texture; video?: HTMLVideoElement }>();
  async function setReveal(i: number, on: boolean) {
    const c = cards[i], m = opts.cards[i];
    c.want = on ? 1 : 0;
    let b = seconds.get(i);
    if (!b && on) {
      if (m.video) {
        const video = Object.assign(document.createElement("video"), { src: m.video, muted: true, loop: true, playsInline: true });
        b = { texture: new THREE.VideoTexture(video), video };
        b.texture.colorSpace = THREE.SRGBColorSpace;
      } else if (m.alt) b = { texture: await load(m.alt) };
      if (b) seconds.set(i, b);
    }
    if (!b) return;
    if (on) {
      await b.video?.play().catch(() => {});
      c.u.next.value = b.texture;
      c.u.raw.value = b.video ? 1 : 0;
      c.ready = 1;
    } else b.video?.pause();
    if (opts.still) draw(0, 1);
  }
  /** A card shows its second picture only while the arm presents it and the pointer is on it. */
  let over = -1, revealed = -1;
  function reveal() {
    const want = held >= 0 && !busy && over === held ? held : -1;
    if (want === revealed) return;
    if (revealed >= 0) setReveal(revealed, false);
    revealed = want;
    if (want >= 0) setReveal(want, true);
  }

  // ----- the monitor -----
  // It fills the face just below the one we start on. Its glass is off until the camera comes near.
  const monitor = new THREE.Group(), seat = new THREE.Vector3(0, -Math.sin(SWING), Math.cos(SWING)).multiplyScalar(APOTHEM + 0.009);
  const side = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, Math.cos(SWING), Math.sin(SWING)), mount = new THREE.Vector3();
  monitor.position.copy(seat);
  monitor.rotation.x = SWING;
  scene.add(monitor);
  const tube = { power: { value: 0 }, time: { value: 0 }, px: { value: new THREE.Vector2(1, 1) }, sun: { value: sim.sun } };
  const screenMat = new THREE.ShaderMaterial({
    uniforms: tube, toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
    vertexShader: `varying vec2 vUv; varying vec3 vN,vX,vY,vV; void main(){ vUv=uv; mat3 m=mat3(modelMatrix); vN=m*vec3(0.,0.,1.); vX=m*vec3(1.,0.,0.); vY=m*vec3(0.,1.,0.); vec4 w=modelMatrix*vec4(position,1.); vV=cameraPosition-w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    // The glass never draws the page. It is a clear hole, and the real page lies behind it in perspective the
    // whole way in. Only the switching-on flash, grain, scanlines and reflections are drawn here.
    fragmentShader: `uniform float power,time; uniform vec2 px; uniform vec3 sun; varying vec2 vUv; varying vec3 vN,vX,vY,vV;
      float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      void main(){
        vec2 k=vUv-.5, r=abs(k)*px-px*.5+26.; float d=length(max(r,0.))+min(max(r.x,r.y),0.)-26.;
        float inside=1.-smoothstep(-1.5,0.,d), edge=smoothstep(-70.,0.,d);
        // Switching on: a bright line runs across, then opens up into the picture.
        float wide=smoothstep(0.,.28,power), tall=smoothstep(.24,.62,power), warm=smoothstep(.5,1.,power);
        float lit=step(abs(k.x),wide*.5)*step(abs(k.y),.003+tall*.5)*step(.001,power);
        float show=lit*(warm*.55+tall*.45);
        // Grain at about 24 frames a second, scanlines, and a soft band that rolls slowly down.
        float frame=floor(time*24.), n=hash(floor(gl_FragCoord.xy)+mod(frame,97.)*vec2(17.,31.))+hash(floor(gl_FragCoord.xy/2.)+mod(frame,89.)*vec2(23.,11.))-1.;
        float line=.5+.5*sin(vUv.y*px.y*2.0944), roll=smoothstep(.0,.12,abs(fract(vUv.y+time*.07)-.5));
        float dark=(.13*line+max(0.,-n)*.24+.05*roll)*lit+.5*edge*edge;
        float glow=(max(0.,n)*.11+(1.-roll)*.025)*lit;
        vec3 N=normalize(normalize(vN)+normalize(vX)*k.x*.5+normalize(vY)*k.y*.5), V=normalize(vV);
        float h=max(dot(N,normalize(normalize(sun)+V)),0.), off=1.-.8*lit;
        vec3 shine=vec3(.75,.88,1.)*(pow(h,50.)*.3*off+pow(1.-max(dot(N,V),0.),3.)*.22*off+.02);
        vec3 c=vec3(.82,.93,1.)*(lit-show)*(1.-dark)+shine+vec3(.8,.95,1.)*glow;
        gl_FragColor=mix(vec4(0.,0.,0.,1.),vec4(c,1.-show*(1.-dark)),inside);
      }`,
  });

  /** Whether the page is scrolling by itself. Null when it has to be laid out again. */
  let live: boolean | null = null;
  let view = { w: 1, h: 1, back: 3.55, lookX: 0, lookY: 0, tall: false }, dock = { distance: 0.3, x: 0, y: 0 }, built = 0, glassAt = { left: 0, top: 0, unit: 1, w: 1, h: 1 };
  /** Drops a step when frames run late, so that motion stays smooth on slower graphics. */
  let quality = 1, sharp = 1, late = 0, before = 0;
  function pace(t: number) {
    const gap = t - before;
    before = t;
    if (gap > 0.2) { late = 0; return; } // Loading, or back from another tab.
    late = Math.max(0, late + (gap > 0.0195 ? gap : -gap * 0.7));
    if (late < 1.2 || quality < 0.75) return;
    late = 0;
    quality -= 0.14;
    renderer.setPixelRatio(sharp * quality);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, aspect = w / h;
    sharp = Math.min(devicePixelRatio, 2, Math.sqrt(1.5e6 / (w * h)));
    renderer.setPixelRatio(sharp * quality);
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    const tall = aspect < 0.95;
    view = { w, h, tall, back: tall ? 3.65 * clamp(0.72 / aspect, 1, 1.62) : 3.65 * Math.max(1, 1.62 / aspect), lookX: tall ? 0.42 : 0, lookY: tall ? 0.16 : -0.02 };
    // Size the monitor to the window, and find the camera position that lines its glass up with the page.
    const r = opts.screen(), SH = Math.min(FACE - 0.034, (0.37 * r.height) / r.width), SW = (SH * r.width) / r.height, unit = SH / r.height;
    live = null;
    glassAt = { left: r.left, top: r.top, unit, w: SW, h: SH };
    dock = { distance: (h / 2) * unit / Math.tan(THREE.MathUtils.degToRad(DOCK_FOV / 2)), x: (w / 2 - r.left - r.width / 2) * unit, y: (r.top + r.height / 2 - h / 2) * unit };
    monitor.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    monitor.clear();
    // The body is only a little wider than the glass, so that space shows at both sides once docked.
    const length = clamp(SW + 0.018, 0.3, 0.39);
    if (Math.abs(length - built) > 0.002) {
      built = length;
      mount.set(length / 2 + 0.058, 0.05, 0);
      sat.build(length, mount);
      arm.attach(mount);
    }
    const rad = 26 * unit, FW = Math.min(length - 0.004, SW + 0.05), FH = FACE - 0.013;
    const ring = rounded(FW, FH, 0.006);
    ring.holes.push(rounded(SW - 2 * unit, SH - 2 * unit, rad, new THREE.Path() as THREE.Shape));
    const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: 0.006, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0015, bevelSegments: 2, curveSegments: 12 }), sat.dark);
    frame.position.z = -0.0068;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), screenMat);
    screen.renderOrder = 50;
    frame.castShadow = frame.receiveShadow = true;
    monitor.add(frame, screen);
    const fixings = new THREE.Group(), nx = Math.max(3, Math.round(FW / 0.045));
    for (let i = 0; i < nx; i++) for (const e of [-1, 1]) sat.fasten(fixings, 0.0029, -FW / 2 + (FW * (i + 0.5)) / nx, e * (FH / 2 - 0.0052), 0.0002, i * 2.1 + e);
    bake(fixings);
    monitor.add(fixings);
    // On a narrow screen the glass is a small window in a wide face.
    if (length - FW > 0.03) for (const e of [-1, 1]) {
      const w = (length - FW) / 2 - 0.006, m = new THREE.Mesh(new THREE.BoxGeometry(w, FH, 0.006), sat.alloy);
      m.position.set(e * (FW / 2 + w / 2 + 0.002), 0, -0.006);
      m.castShadow = m.receiveShadow = true;
      monitor.add(m);
    }
    tube.px.value.set(r.width, r.height);
  }

  // ----- where things go -----
  let clock = 0;
  const s = { mx: 0, my: 0, scroll: 0, running: true, deck: 0, /** Seconds to add to the orbit clock. */ skip: 0 };
  let mx = 0, my = 0, fly = 0, pos = 0, aside = 0, asideTo = 0, hovered = -1, held = -1, wanted = -1, busy = false, grip = 0;
  const wrap = (x: number) => ((x % n) + n) % n;
  const edgeX = Math.cos(TURN), edgeZ = -Math.sin(TURN);

  /** A card's place in the deck, `d` places from the front. Cards leave by dipping under and rejoin at the far end. */
  function slot(d: number, out: Pose, shift = aside): Pose {
    const dip = d < 0 ? -d : 0, x = 0.84 + Math.max(0, d) * STEP + shift * 0.4 + dip * dip * 0.35;
    out.p.set(x + (edgeX * W) / 2, -0.1 - dip * dip * 1.9 - dip * 0.1, 0.42 - Math.max(0, d) * 0.03 + (edgeZ * W) / 2 + dip * 0.12);
    out.yaw = TURN - dip * 0.5;
    out.back = 0;
    return out;
  }
  /** The arm hovers very slightly while it waits. */
  const drift = (rate: number, phase: number) => (opts.still ? 0 : Math.sin(clock * rate + phase));
  const pose = (): Pose => ({ p: new THREE.Vector3(), yaw: 0, back: 0 });
  // The arm always works to the front slot's resting place, even while the deck is still sliding back to it.
  const front = () => slot(0, pose(), 0);
  const shown = (out = pose()) => { out.p.set((view.tall ? 0.5 : 0.76) + mx * 0.03, 0.13 + my * 0.02, 0.58); out.yaw = mx * 0.16; out.back = 0; return out; };
  /** Slid clear of its neighbours, towards us along its own plane. */
  const clear = () => { const o = front(); o.p.x -= edgeX * 0.62; o.p.z -= edgeZ * 0.62; o.p.y += 0.06; o.yaw *= 0.9; return o; };
  const waiting = () => { const o = front(); o.back = 0.13 + drift(0.8, 0) * 0.014; o.p.y += my * 0.05; o.p.z += mx * 0.03 + drift(0.55, 2) * 0.02; o.p.x += drift(0.43, 4) * 0.014; return o; };

  const now = waiting();
  let move: { keys: Pose[]; end: () => Pose; t: number; time: number; done: () => void } | null = null;
  const go = (via: Pose[], end: () => Pose, time: number) => new Promise<void>((done) => { move = { keys: [{ p: now.p.clone(), yaw: now.yaw, back: now.back }, ...via], end, t: 0, time, done }; });
  const deckReady = async (i: number) => { s.deck = Math.round(pos) + ((wrap(i - Math.round(pos)) + n / 2) % n) - n / 2; while (Math.abs(pos - s.deck) > 0.015) await new Promise((r) => setTimeout(r, 16)); };

  /** Put back what is held, turn the deck, fetch what is wanted. Repeats if you change your mind. */
  async function work() {
    if (busy) return;
    busy = true;
    reveal();
    while (held !== wanted) {
      if (held >= 0) {
        asideTo = 0;
        await go([clear()], front, 0.45);
        held = -1;
        // The row starts moving as the gripper lets go, so the card flows straight on.
        await Promise.all([go([], waiting, 0.1), wanted >= 0 && deckReady(wanted)]);
        continue;
      }
      const i = wanted;
      await deckReady(i);
      if (i !== wanted) continue;
      await go([], front, 0.15);
      held = i;
      asideTo = 1;
      await go([clear()], shown, 0.5);
    }
    busy = false;
    if (last) { over = pick(last); reveal(); } // The card may have arrived under a resting pointer.
  }

  const point = (a: Pose[], k: number, out: Pose) => {
    // Catmull-Rom through the key poses, so the arm never stops part-way.
    const last = a.length - 1, x = k * last, i = Math.min(last - 1, Math.floor(x)), t = x - i;
    const g = (j: number) => a[clamp(j, 0, last)], c = (p0: number, p1: number, p2: number, p3: number) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
    const [A, B, C, D] = [g(i - 1), g(i), g(i + 1), g(i + 2)];
    out.p.set(c(A.p.x, B.p.x, C.p.x, D.p.x), c(A.p.y, B.p.y, C.p.y, D.p.y), c(A.p.z, B.p.z, C.p.z, D.p.z));
    out.yaw = c(A.yaw, B.yaw, C.yaw, D.yaw);
    out.back = lerp(B.back, C.back, t);
  };

  const below = new THREE.Vector3(0, 0, -1), tool = new THREE.Vector3(), rot = new THREE.Quaternion(), spot = pose(), at = new THREE.Vector3(), look = new THREE.Vector3(), cold = new THREE.Color("#ffb26b"), ok = new THREE.Color("#7dffb0");
  let worst = 0; // worst: the solver's largest recent miss, in metres

  const slide = { v: 0 }, shift = { v: 0 }, spring = { v: 0 }, at2 = new THREE.Vector3();
  /** A critically damped spring towards `to`, taking roughly `time` seconds to get most of the way. */
  function glide(x: number, to: number, speed: { v: number }, time: number, dt: number) {
    const w = 2 / time, e = Math.exp(-w * dt), gap = x - to, push = (speed.v + w * gap) * dt;
    speed.v = (speed.v - w * push) * e;
    return to + (gap + push) * e;
  }
  function place(dt: number, steps = 10) {
    const k = (r: number) => (opts.still ? 1 : 1 - Math.exp(-r * dt));
    // The cards glide: they gather speed and settle gently, slower than the arm. A drag is followed closely.
    pos = opts.still ? s.deck : glide(pos, s.deck, slide, drag ? 0.05 : 0.24, dt);
    aside = opts.still ? asideTo : glide(aside, asideTo, shift, 0.26, dt);
    if (move) {
      move.t = Math.min(1, move.t + dt / move.time);
      const e = move.t * move.t * move.t * (move.t * (move.t * 6 - 15) + 10);
      point([...move.keys, move.end()], e, now);
      if (move.t >= 1) { const { done } = move; move = null; done(); }
    } else Object.assign(now, held >= 0 ? shown() : waiting());

    cards.forEach((c, i) => {
      const was = at2.copy(c.group.position), wasYaw = c.group.rotation.y, swapped = c.carried !== (i === held);
      if (i === held) { c.group.position.copy(now.p); c.group.rotation.set(0, now.yaw, 0); }
      else {
        let d = wrap(i - pos);
        if (d > n - 1) d -= n;
        slot(d, spot);
        c.lift += ((i === hovered && wanted < 0 ? 1 : 0) - c.lift) * k(9);
        c.group.position.copy(spot.p).add(at.set(-edgeX * c.lift * 0.09, 0, -edgeZ * c.lift * 0.09));
        c.group.rotation.set(0, spot.yaw, 0);
      }
      // When the arm and the row trade a card, it starts from exactly where it was and eases over to its new path.
      if (swapped) { c.carried = i === held; c.slip.copy(was).sub(c.group.position); c.slipYaw = wasYaw - c.group.rotation.y; c.slipV.set(0, 0, 0, 0); }
      if (opts.still) { c.slip.set(0, 0, 0); c.slipYaw = 0; }
      else {
        const time = c.carried ? 0.1 : 0.34;
        for (const a of ["x", "y", "z"] as const) { spring.v = c.slipV[a]; c.slip[a] = glide(c.slip[a], 0, spring, time, dt); c.slipV[a] = spring.v; }
        spring.v = c.slipV.w; c.slipYaw = glide(c.slipYaw, 0, spring, time, dt); c.slipV.w = spring.v;
      }
      c.group.position.add(c.slip);
      c.group.rotation.y += c.slipYaw;
      c.lit += ((i === held ? 1.12 : i === hovered ? 1.05 : held >= 0 ? 0.45 : 0.9) - c.lit) * k(6);
      c.u.light.value = c.lit;
      c.u.gloss.value += ((i === held ? 0.3 : 1) - c.u.gloss.value) * k(4);
      c.u.mixed.value += (c.want * c.ready - c.u.mixed.value) * k(8);
    });
    rot.setFromAxisAngle(Y, now.yaw);
    tool.copy(GRIP).setY(GRIP.y + now.back).applyQuaternion(rot).add(now.p);
    grip += ((held >= 0 || (wanted >= 0 && now.back < 0.02) ? 1 : 0) - grip) * k(14);
    worst = Math.max(worst * 0.995, arm.reach(tool, rot.multiply(DOWN), grip, steps));
    arm.lamp.color.lerpColors(cold, ok, held >= 0 ? 1 : 0);
  }

  function draw(t: number, steps?: number) {
    const dt = Math.min(0.05, Math.max(0, t - clock));
    clock = t;
    const k = (r: number) => (opts.still ? 1 : 1 - Math.exp(-r * dt));
    mx += (s.mx - mx) * k(5);
    my += (s.my - my) * k(5);
    fly += (s.scroll - fly) * k(9);
    if (Math.abs(s.scroll - fly) < 0.0004) fly = s.scroll;

    // ----- camera progress, and where Earth hangs: low and to the right, so that its edge arcs behind the satellite -----
    const e = smoothstep(fly, 0.02, 0.97), turn = smoothstep(fly, 0, 0.8), zoom = e * e * (3 - 2 * e);
    const pitch = lerp(EARTH_PITCH, 0.2, zoom);
    below.set(Math.sin(EARTH_YAW) * Math.cos(pitch), Math.sin(pitch), -Math.cos(EARTH_YAW) * Math.cos(pitch));
    earth.group.position.copy(below).multiplyScalar(R * ALTITUDE);
    earthshine.position.copy(below);
    bounce.position.copy(below).multiplyScalar(4);

    sim.at(opts.still ? 0 : t + s.skip);
    earth.sun.copy(sim.sun);
    earth.surface.quaternion.copy(sim.earth);
    earth.drift.value = t * 0.00002;
    stars.quaternion.copy(sim.toScene);
    key.position.copy(sim.sun).multiplyScalar(4);
    scene.environmentRotation.setFromQuaternion(aim.setFromUnitVectors(Z, sim.sun));
    // When the Sun drops behind Earth's side of the sky, work lights take over.
    const dayside = smoothstep(-sim.sun.dot(below), -0.5, 0.5);
    earthshine.intensity = 0.25 + dayside * 0.9;
    bounce.intensity = 0.15 + dayside * 2.6;
    fill.intensity = lerp(1.7, 0.45, dayside);
    sat.track(sim.sun, k(1.5));

    if (fly < 0.97) {
      place(dt, steps);
      showReadings(t, { joints: arm.joints, home: arm.home, tool: arm.stats.tool, error: arm.stats.error / arm.root.scale.x, time: arm.stats.time });
    }

    // ----- camera: over the satellite, then down and round to the screen and in -----
    const a = turn * SWING, radius = Math.exp(lerp(Math.log(view.back), Math.log(dock.distance), zoom));
    look.set(view.lookX * (1 - zoom), view.lookY * (1 - zoom), 0).lerp(at.copy(seat).addScaledVector(side, dock.x).addScaledVector(up, dock.y), zoom);
    camera.position.set(0, -Math.sin(a), Math.cos(a)).multiplyScalar(radius).add(look);
    // We float alongside: a slow sway slides Earth behind the satellite, and the satellite drifts a little in the frame.
    const calm = opts.still ? 0 : 1 - e, sway = (rate: number, phase: number) => Math.sin(t * rate + phase) * calm;
    camera.position.x += mx * 0.07 * (1 - e) + sway(0.21, 0) * 0.14;
    camera.position.y += my * 0.05 * (1 - e) + sway(0.16, 1.2) * 0.08;
    look.x += sway(0.27, 2.1) * 0.02;
    look.y += sway(0.33, 0.6) * 0.014;
    camera.up.set(sway(0.13, 3) * 0.012, Math.cos(a), Math.sin(a));
    camera.near = lerp(0.05, 0.02, zoom);
    camera.lookAt(look);
    camera.fov = lerp(FOV, DOCK_FOV, zoom);
    camera.updateProjectionMatrix();
    // The screen switches on as we come near, and off again as we leave.
    const on = fly > 0.56 ? 1 : 0;
    tube.power.value = opts.still ? on : clamp(tube.power.value + (on ? dt / 0.85 : -dt / 0.3), 0, 1);
    tube.time.value = t;

    // ----- Sun glare, hidden when Earth is in the way -----
    glare.position.copy(sim.sun).multiplyScalar(170).add(camera.position);
    const m = at.copy(earth.group.position).sub(camera.position), along = m.dot(sim.sun), miss = Math.sqrt(Math.max(0, m.lengthSq() - along * along)) / R;
    const seen = along < 0 ? 1 : smoothstep(miss, 0.985, 1.03);
    glare.material.opacity = seen;
    glare.scale.setScalar(150 * (0.4 + seen * 0.6));
    renderer.render(scene, camera);
    layPage();
  }

  const lens = new THREE.Matrix4(), local = new THREE.Matrix4(), css = new THREE.Matrix4();
  /** Put the real page on the glass, seen from where the camera is, in the same frame that the glass is drawn. */
  function layPage() {
    if (fly >= 1) { if (!live) opts.onPage(null); live = true; return; }
    if (live === false && !tube.power.value) return;
    live = false;
    const { left, top, unit, w, h } = glassAt;
    // Page pixels to the glass, to the camera's view, to window pixels.
    local.set(unit, 0, 0, -w / 2, 0, -unit, 0, h / 2 + (top + opts.scrolled()) * unit, 0, 0, 1, 0, 0, 0, 0, 1);
    lens.set(view.w / 2, 0, 0, view.w / 2 - left, 0, -view.h / 2, 0, view.h / 2, 0, 0, 1, 0, 0, 0, 0, 1);
    css.copy(lens).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(monitor.matrixWorld).multiply(local);
    const m = css.elements, k = 1 / m[15];
    for (let i = 0; i < 16; i++) m[i] *= k;
    m[2] = m[6] = m[8] = m[9] = m[11] = m[14] = 0; // Flatten depth: the page is a plain sheet.
    m[10] = 1;
    opts.onPage(`matrix3d(${m.map((x) => +x.toPrecision(9)).join(",")})`);
  }

  // ----- pointer -----
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let last: PointerEvent | null = null;
  const pick = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(ptr.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1), camera);
    return (ray.intersectObjects(cards.map((c) => c.face))[0]?.object.userData.i ?? -1) as number;
  };
  const hover = (i: number) => {
    over = hovered = i;
    reveal();
    canvas.style.cursor = i >= 0 ? "pointer" : "";
  };
  let drag: { x: number; deck: number; moved: boolean } | null = null;
  canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, deck: s.deck, moved: false }; });
  addEventListener("pointermove", (e) => {
    if (drag && (Math.abs(e.clientX - drag.x) > 7 || drag.moved)) {
      drag.moved = true;
      if (wanted < 0 && !busy) s.deck = drag.deck - (e.clientX - drag.x) / (view.w * (view.tall ? 0.16 : 0.075));
    }
    if (e.pointerType !== "mouse") return;
    last = e;
    s.mx = (e.clientX / innerWidth) * 2 - 1;
    s.my = -((e.clientY / innerHeight) * 2 - 1);
    hover(e.target === canvas && !drag?.moved && fly < 0.2 ? pick(e) : -1);
  });
  const drop = (e: PointerEvent, cancelled = false) => {
    if (!drag) return;
    const { moved } = drag;
    drag = null;
    if (moved || cancelled) { if (wanted < 0) s.deck = Math.round(s.deck); return settle(); }
    if (e.target !== canvas || fly > 0.2) return;
    const i = pick(e);
    if (i >= 0 && i === held && !busy) {
      if (e.pointerType === "mouse") opts.onOpen(i);
      else { over = over === i ? -1 : i; reveal(); } // There is no hover on a touch screen, so a tap swaps the picture.
    }
    else api.grab(i === held ? -1 : i);
  };
  addEventListener("pointerup", (e) => drop(e));
  addEventListener("pointercancel", (e) => drop(e, true));

  /** Reduced motion: jump straight to the end of whatever was asked for. */
  function settle() {
    if (!opts.still) return;
    if (wanted >= 0) s.deck = wanted;
    held = wanted;
    asideTo = held >= 0 ? 1 : 0;
    draw(0, 400);
    reveal();
  }
  const api = {
    state: s,
    get stats() { return { worst, limit: arm.stats.limit, manipulability: arm.stats.manipulability, lean: arm.lean, steps: arm.stats.steps, time: arm.stats.time, error: arm.stats.error, fly, joints: arm.joints, held, busy, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
    grab(i: number) {
      if (i === wanted) return;
      wanted = i;
      opts.onPick(i);
      if (opts.still) settle();
      else work();
    },
    /** Arrows: move the deck along, or swap the held card for its neighbour. */
    step(by: number) {
      if (wanted >= 0) return api.grab(wrap(wanted + by));
      s.deck = Math.round(s.deck) + by;
      settle();
    },
    redraw: settle,
    /** Direction of the Sun, kept up to date. */
    sun: sim.sun,
  };
  resize();
  place(0, 400);
  new ResizeObserver(() => { resize(); settle(); }).observe(canvas);
  if (opts.still) settle();
  else renderer.setAnimationLoop((t) => { if (s.running) { pace(t / 1000); draw(t / 1000); } });
  return api;
}
