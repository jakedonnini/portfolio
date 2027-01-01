import * as THREE from "three";

const noise = /* glsl */ `
  float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float noise(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
    return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<7;i++){ s+=a*noise(p); p=p*2.03+1.7; a*=.5; } return s; }`;

/** Weather is generated once into a texture, so drawing it each frame is cheap. */
function bakeClouds(renderer: THREE.WebGLRenderer) {
  const target = new THREE.WebGLRenderTarget(2048, 1024, { wrapS: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: `${noise} varying vec2 vUv;
        void main(){
          float lon=vUv.x*6.28318, lat=(vUv.y-.5)*3.14159;
          vec3 p=vec3(cos(lat)*cos(lon),sin(lat)*1.5,cos(lat)*sin(lon));
          vec3 w=vec3(fbm(p*2.2),fbm(p*2.2+5.),fbm(p*2.2+9.));
          float c=fbm(p*2.6+w*2.4);
          float fine=fbm(p*13.+w*5.);
          float bands=.06*cos(lat*6.);
          c=smoothstep(.56,.84,c+bands+(fine-.5)*.3);
          gl_FragColor=vec4(vec3(c),1.);
        }`,
    }),
  );
  scene.add(quad);
  renderer.setRenderTarget(target);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(null);
  quad.geometry.dispose();
  quad.material.dispose();
  return target.texture;
}

export function createEarth(renderer: THREE.WebGLRenderer, day: THREE.Texture, night: THREE.Texture) {
  for (const t of [day, night]) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  }
  const sun = { value: new THREE.Vector3(1, 0, 0) };
  const drift = { value: 0 };
  const group = new THREE.Group();

  const surface = new THREE.Mesh(
    new THREE.SphereGeometry(1, 160, 96),
    new THREE.ShaderMaterial({
      uniforms: { day: { value: day }, night: { value: night }, clouds: { value: bakeClouds(renderer) }, sun, drift },
      vertexShader: `varying vec2 vUv; varying vec3 vN,vP;
        void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform sampler2D day,night,clouds; uniform vec3 sun; uniform float drift; varying vec2 vUv; varying vec3 vN,vP;
        void main(){
          vec3 N=normalize(vN),V=normalize(cameraPosition-vP); float d=dot(N,sun);
          float lit=smoothstep(-.06,.35,d);
          vec3 ground=texture2D(day,vUv).rgb;
          float water=smoothstep(.02,.12,ground.b-ground.r);
          ground=pow(ground,vec3(.92))*1.35;
          vec2 cu=vUv+vec2(drift,0.);
          float cloud=texture2D(clouds,cu).r, shade=texture2D(clouds,cu+vec2(.0022,-.0012)).r;
          vec3 H=normalize(V+sun);
          float glint=pow(max(dot(N,H),0.),70.)*water*.9+pow(max(dot(N,H),0.),9.)*water*.10;
          vec3 c=ground*(1.-shade*.5)*lit;
          c+=vec3(1.,.9,.74)*glint*lit*(1.-cloud);
          float dusk=smoothstep(-.1,.04,d)*(1.-smoothstep(.04,.34,d));
          vec3 cloudCol=mix(vec3(1.),vec3(1.,.56,.36),dusk)*(lit*1.05+.012);
          c=mix(c,cloudCol,cloud*.92);
          vec3 dark=texture2D(night,vUv).rgb; float lamp=max(dark.r-.022,0.); // red isolates lamps from moonlit ground
          vec3 city=pow(lamp,1.15)*vec3(1.,.66,.34)*11.+ground*vec3(.012,.02,.04);
          c+=city*(1.-smoothstep(-.14,.06,d))*(1.-cloud*.75);
          float rim=pow(1.-max(dot(N,V),0.),2.6);
          c+=mix(vec3(.16,.44,1.),vec3(1.,.42,.2),dusk*.55)*rim*(smoothstep(-.22,.4,d)*1.25+.035);
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );

  const air = new THREE.Mesh(
    new THREE.SphereGeometry(1.045, 128, 96),
    new THREE.ShaderMaterial({
      uniforms: { sun },
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 vP,vC; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vC=(modelMatrix*vec4(0.,0.,0.,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      // How close the line of sight passes to the surface sets the thickness of the air it crosses.
      fragmentShader: `uniform vec3 sun; varying vec3 vP,vC;
        void main(){
          vec3 r=normalize(vP-cameraPosition); vec3 m=vC-cameraPosition; vec3 q=r*dot(m,r)-m; float scale=length(vP-vC)/1.045; float h=(length(q)/scale-1.)/.045;
          float a=exp(-max(h,0.)*5.2)*(1.-smoothstep(.7,1.,h)); float d=dot(normalize(q),sun);
          vec3 c=mix(vec3(1.,.38,.16),vec3(.25,.58,1.),smoothstep(-.08,.3,d));
          gl_FragColor=vec4(c*a*(smoothstep(-.34,.28,d)*1.5+.03),1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  group.add(surface, air);
  return { group, surface, sun: sun.value, drift };
}

/** A soft round glow, used for stars and the Sun. */
export function glowTexture(stops: [number, string][], size = 256) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([at, col]) => r.addColorStop(at, col));
  g.fillStyle = r;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createStars(count: number, radius: number) {
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count);
  const v = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    v.randomDirection().multiplyScalar(radius).toArray(pos, i * 3);
    const bright = 0.18 + Math.random() ** 7 * 1.1;
    c.setHSL(Math.random() < 0.7 ? 0.6 : 0.08, 0.5, 0.82).multiplyScalar(bright).toArray(col, i * 3);
    size[i] = 1.1 + bright * 2.1;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
  return new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { px: { value: Math.min(devicePixelRatio, 2) } },
    vertexShader: `attribute vec3 color; attribute float size; uniform float px; varying vec3 vC; void main(){ vC=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=size*px; }`,
    fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vC*smoothstep(.5,.1,d),1.); }`,
  }));
}
