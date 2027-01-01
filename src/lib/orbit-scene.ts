import * as THREE from "three";
import { createEarth, createStars, glowTexture } from "./earth";

/** The view from orbit. `progress` runs 0 to 1 over one trip around the planet. */
export async function orbitScene(canvas: HTMLCanvasElement, textures: { day: string; night: string }, still: boolean) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const loader = new THREE.TextureLoader();
  const [day, night] = await Promise.all([loader.loadAsync(textures.day), loader.loadAsync(textures.night)]);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 200);
  const earth = createEarth(renderer, day, night);
  const stars = createStars(2600, 90);
  const glare = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture([[0, "#fff"], [0.022, "#fff"], [0.045, "rgba(255,236,206,.6)"], [0.18, "rgba(255,196,150,.17)"], [0.5, "rgba(140,170,255,.04)"], [1, "rgba(0,0,0,0)"]], 512),
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, toneMapped: false,
  }));
  scene.add(stars, earth.group, glare);

  const state = { progress: 0, mx: 0, my: 0, running: true };
  let progress = 0, mx = 0, my = 0, wide = true;

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, w < 700 ? 1.5 : 2));
    renderer.setSize(w, h, false);
    wide = w / h > 1;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  new ResizeObserver(resize).observe(canvas);

  const center = new THREE.Vector3(), toSun = new THREE.Vector3(), ray = new THREE.Vector3();
  function draw(time: number) {
    progress += (state.progress - progress) * 0.045;
    mx += (state.mx - mx) * 0.04;
    my += (state.my - my) * 0.04;
    center.set(wide ? 0.5 : 0.15, wide ? -1.4 : -1.3, -2.75);
    earth.group.position.copy(center);
    earth.group.scale.setScalar(1.55);
    camera.position.set(mx * 0.05, my * 0.03, 0.1);
    camera.rotation.set(my * 0.012, -mx * 0.016, 0);
    earth.surface.rotation.set(0.62, -1.15 + time * 0.0000135 + progress * 2.5, 0.12, "ZXY");
    earth.drift.value = time * 0.0000012;
    stars.rotation.set(-progress * 1.2, 0.2, 0);
    // Opens on sunrise, with the Sun breaking over the horizon, then swings overhead into full day.
    const a = 0.052 + progress * 2.25;
    earth.sun.set((wide ? -0.045 : -0.1) + 0.5 * Math.sin(a), Math.sin(a), -Math.cos(a)).normalize();
    toSun.copy(earth.sun).multiplyScalar(40);
    glare.position.copy(toSun);
    ray.copy(toSun).sub(camera.position).normalize();
    const along = center.clone().sub(camera.position).dot(ray);
    const miss = ray.multiplyScalar(along).add(camera.position).distanceTo(center) / 1.55;
    const seen = along < 0 ? 1 : THREE.MathUtils.smoothstep(miss, 0.985, 1.03);
    glare.scale.setScalar(52 * (0.3 + seen * 0.7));
    glare.material.opacity = seen;
    renderer.render(scene, camera);
  }

  if (still) {
    const once = () => { progress = state.progress; draw(0); };
    once();
    new ResizeObserver(once).observe(canvas);
    return Object.assign(state, { redraw: once });
  }
  renderer.setAnimationLoop((t) => { if (state.running) draw(t); });
  draw(0);
  return Object.assign(state, { redraw() {} });
}
