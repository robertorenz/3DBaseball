// What surrounds the field: trees, the city, flags, floodlight glow and the
// fireworks for a home run.
import * as THREE from 'three';
import { merge, paint } from './paint.js';

const rad = (d) => (d * Math.PI) / 180;
const at = (deg, r, y = 0) => new THREE.Vector3(Math.sin(rad(deg)) * r, y, -Math.cos(rad(deg)) * r);
const NOISE = `float n31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
  float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(n31(i),n31(i+vec3(1,0,0)),f.x),mix(n31(i+vec3(0,1,0)),n31(i+vec3(1,1,0)),f.x),f.y),mix(mix(n31(i+vec3(0,0,1)),n31(i+vec3(1,0,1)),f.x),mix(n31(i+vec3(0,1,1)),n31(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
// A standard material with the world position and a little extra shading.
function withWorld(m, head, color) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, m.userData.u || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW,vWN;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wq=vec4(transformed,1.); vec3 wn=objectNormal;
      #ifdef USE_INSTANCING
        wq=instanceMatrix*wq; wn=mat3(instanceMatrix)*wn;
      #endif
      vW=(modelMatrix*wq).xyz; vWN=normalize(mat3(modelMatrix)*wn);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW,vWN;\n${head}`).replace('#include <color_fragment>', `#include <color_fragment>\n${color}`);
  };
  return m;
}

// ---- Trees -------------------------------------------------------------------
// A crown is a handful of overlapping leafy masses. The shader breaks up their
// edges and mottles them, so they read as foliage and not as solid shapes.
function crown(seed) {
  let n = seed; const R = () => (n = (n * 16807) % 2147483647) / 2147483647, parts = [], up = new THREE.Color('#ffffff');
  const blob = (x, y, z, r) => { const g = new THREE.IcosahedronGeometry(r, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = 1 + 0.15 * Math.sin(a * 0.9 + seed) * Math.cos(c * 0.8) + 0.12 * Math.sin(b * 1.4 + c) * Math.cos(a * 1.3); p.setXYZ(i, a * k, b * k * 0.9, c * k); } g.translate(x, y, z); return paint(g, up); };
  parts.push(blob(0, 25, 0, 9.5)); for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28 + R(), r = 6 + R() * 2.5; parts.push(blob(Math.cos(a) * r, 18 + R() * 9, Math.sin(a) * r, 5.6 + R() * 2.2)); } parts.push(blob(R() * 3 - 1.5, 33, R() * 3 - 1.5, 5.6));
  return merge(parts);
}
export function trees(scene, rnd = Math.random) {
  const spots = []; for (let i = 0; i < 400; i++) spots.push(at(-75 + rnd() * 150, 545 + rnd() * rnd() * 900));
  const leaf = withWorld(new THREE.MeshLambertMaterial(), NOISE, `
    vec3 eye=normalize(cameraPosition-vW); float rim=abs(dot(normalize(vWN),eye)), far=smoothstep(500.,1500.,distance(cameraPosition,vW));
    float fine=n3(vW*1.5)*.6+n3(vW*3.4)*.4, mass=n3(vW*.24); if(rim<.74*fine*(1.-far*.45)-.02) discard;
    float low=clamp((vW.y-10.)/34.,0.,1.); diffuseColor.rgb*=(.42+.5*low)*(.62+.5*mass+1.1*(fine-.5)*(1.-far));
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.3,1.12,.66),smoothstep(.55,.9,mass)*.45);`);
  const bark = new THREE.MeshLambertMaterial({ color: '#54402f' }), trunk = new THREE.CylinderGeometry(0.8, 1.7, 20, 6).translate(0, 10, 0), o = new THREE.Object3D(), c = new THREE.Color();
  for (let k = 0; k < 3; k++) {
    const mine = spots.filter((_, i) => i % 3 === k), tops = new THREE.InstancedMesh(crown(k * 91 + 17), leaf, mine.length), legs = new THREE.InstancedMesh(trunk, bark, mine.length);
    mine.forEach((p, i) => { const s = 0.85 + rnd() * 0.75; o.position.copy(p); o.scale.set(s * (0.9 + rnd() * 0.25), s, s * (0.9 + rnd() * 0.25)); o.rotation.y = rnd() * 6.28; o.updateMatrix(); tops.setMatrixAt(i, o.matrix); legs.setMatrixAt(i, o.matrix); tops.setColorAt(i, c.setHSL(0.235 + rnd() * 0.085, 0.38 + rnd() * 0.14, 0.24 + rnd() * 0.1)); });
    tops.frustumCulled = legs.frustumCulled = false; scene.add(tops, legs);
  }
}

// ---- City --------------------------------------------------------------------
export function city(scene, rnd = Math.random) {
  const list = [], tones = ['#a89a88', '#8796a0', '#b5a78f', '#74858f', '#94644c', '#c0b49d'], block = (x, h, z, w, d, y, c) => list.push(paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), c));
  for (let i = 0; i < 84; i++) {
    const a = 2 + rnd() * 50, h = 60 + rnd() * rnd() * 340, w = 42 + rnd() * 52, d = 42 + rnd() * 40, p = at(a, 1480 + rnd() * 760), c = tones[i % 6]; block(p.x, h, p.z, w, d, 0, c);
    if (h > 130) block(p.x, h * 0.16, p.z, w * 0.68, d * 0.68, h, c); // a narrower top, then a mast on the tallest
    block(p.x + w * 0.16, 9, p.z, w * 0.22, d * 0.22, h > 130 ? h * 1.16 : h, '#6c7274'); if (h > 260) block(p.x, 62, p.z, 2.4, 2.4, h * 1.16, '#6c7274');
  }
  const m = withWorld(new THREE.MeshLambertMaterial({ vertexColors: true }), NOISE, `
    float side=step(abs(vWN.y),.5); vec2 g=vec2((abs(vWN.x)>.5?vW.z:vW.x)/7.5,vW.y/11.), w=fwidth(g)*.75, f=abs(fract(g)-.5); vec2 cut=smoothstep(vec2(.34,.3)+w,vec2(.34,.3)-w,f);
    float glass=cut.x*cut.y*side*step(6.,vW.y), id=n31(vec3(floor(g),floor(vWN.x*2.+vWN.z*5.))); glass=mix(glass,.36*side,smoothstep(.25,.8,max(w.x,w.y)));
    vec3 pane=mix(vec3(.10,.15,.19),vec3(.44,.52,.56),smoothstep(0.,340.,vW.y)*.55+id*.3); pane=mix(pane,vec3(1.,.78,.45),step(.9,id)*.75);
    diffuseColor.rgb=mix(diffuseColor.rgb*(.86+.14*smoothstep(0.,120.,vW.y)),pane,glass*.82);`);
  scene.add(new THREE.Mesh(merge(list), m));
}

// ---- Flags -------------------------------------------------------------------
export class Flags {
  // spots: where the poles stand, { x, y, z }
  constructor(scene, spots, time) {
    const poles = spots.map((p) => paint(new THREE.CylinderGeometry(0.16, 0.26, 27, 6).translate(p.x, p.y + 13.5, p.z), '#e9e6da')); scene.add(new THREE.Mesh(merge(poles), new THREE.MeshLambertMaterial({ vertexColors: true })));
    const g = new THREE.PlaneGeometry(11, 6.4, 14, 4).translate(5.5, 0, 0), m = this.mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: false });
    m.onBeforeCompile = (s) => {
      s.uniforms.uT = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; varying float vFold; varying vec2 vFlag;').replace('#include <begin_vertex>', `vec3 transformed=position; float away=position.x/11., ph=instanceMatrix[3].x*.13, wv=position.x*.95-uT*6.5+ph+position.y*.18;
        transformed.z+=sin(wv)*away*1.15; transformed.y-=away*away*(1.1+.35*sin(uT*1.7+ph)); vFold=cos(wv)*away; vFlag=vec2(away,position.y/3.2);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFold; varying vec2 vFlag;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.91,.85),step(abs(vFlag.y),.2)); diffuseColor.rgb*=.86+.3*vFold;');
    };
    this.mesh = new THREE.InstancedMesh(g, m, spots.length); const o = new THREE.Object3D(); spots.forEach((p, i) => { o.position.set(p.x, p.y + 23.4, p.z); o.rotation.y = -0.35 + Math.sin(i * 2.1) * 0.12; o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix); this.mesh.setColorAt(i, new THREE.Color('#ffffff')); });
    this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  wear({ main, trim }) { const c = new THREE.Color(); for (let i = 0; i < this.mesh.count; i++) this.mesh.setColorAt(i, c.set(i % 2 ? trim : main)); this.mesh.instanceColor.needsUpdate = true; }
}

// A soft glow around each bank of floodlights.
export function glow(scene, spots) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), r = x.createRadialGradient(64, 64, 2, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,244,214,.85)'); r.addColorStop(0.25, 'rgba(255,232,180,.28)'); r.addColorStop(1, 'rgba(255,224,160,0)'); x.fillStyle = r; x.fillRect(0, 0, 128, 128);
  const m = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.4, fog: false }); m.map.colorSpace = THREE.SRGBColorSpace;
  for (const p of spots) { const s = new THREE.Sprite(m); s.position.copy(p); s.scale.set(92, 58, 1); scene.add(s); }
}

// ---- Fireworks ---------------------------------------------------------------
const SHELLS = 9, SPARKS = 130, RISE = 0.85, BURN = 2.1;
export class Fireworks {
  constructor(scene) {
    const n = SHELLS * SPARKS, way = new Float32Array(n * 3), shell = new Float32Array(n), R = Math.random;
    for (let i = 0; i < n; i++) { const u = R() * 2 - 1, a = R() * 6.283, s = Math.sqrt(1 - u * u), v = 0.72 + R() * 0.28; way.set([s * Math.cos(a) * v, u * v, s * Math.sin(a) * v], i * 3); shell[i] = Math.floor(i / SPARKS); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(way, 3)); g.setAttribute('shell', new THREE.BufferAttribute(shell, 1));
    const arr = (f) => ({ value: Array.from({ length: SHELLS }, f) }); this.U = { uT: { value: 0 }, uPx: { value: 1 }, uAt: arr(() => new THREE.Vector4()), uTint: arr(() => new THREE.Color()) };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: this.U,
      vertexShader: `#define RISE ${RISE}\n#define BURN ${BURN}
        uniform float uT,uPx; uniform vec4 uAt[${SHELLS}]; uniform vec3 uTint[${SHELLS}]; attribute float shell; varying vec3 vC; varying float vA;
        void main(){ int i=int(shell+.5); vec4 s=uAt[i]; float t=uT-s.w, b=t-RISE, size=2.; vec3 p=s.xyz; vA=0.; vC=uTint[i];
          if(t>0.&&b<0.){ float k=t/RISE, lag=fract(position.x*71.3)*.1, q=max(0.,k-lag); p.y=mix(40.,s.y,1.-(1.-q)*(1.-q)); vA=.7*(1.-lag*9.); size=1.5; vC=vec3(1.,.72,.3); }
          else if(b>=0.&&b<BURN){ float k=b/BURN; p+=position*62.*(1.-exp(-b*2.6)); p.y-=9.*b*b; vA=(1.-k*k)*(.8+.2*sin(b*38.+position.z*40.)); size=4.8*(1.-k*.5); vC=mix(vC,vec3(1.,.95,.82),exp(-b*6.)); }
          vec4 c=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*c; if(vA<=0.) gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=clamp(size*uPx/max(1.,-c.z),1.5,26.); }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vC,vA*(1.-smoothstep(.35,1.,d))); 
        #include <colorspace_fragment>
      }` });
    this.mesh = new THREE.Points(g, m); this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh); this.due = [];
  }
  // Shells go up from behind the outfield for about five seconds.
  launch({ main, trim }, onBang) {
    const R = Math.random, tint = [main, trim, '#ffc53d', '#f4f1e6'], hsl = {}; this.due = []; this.bang = onBang; this.U.uT.value = 0; this.mesh.visible = true;
    for (let i = 0; i < SHELLS; i++) { const p = at(-30 + ((i * 23) % 60) + R() * 5, 600 + R() * 70, 105 + R() * 60), t = 0.15 + i * 0.48 + R() * 0.2; this.U.uAt.value[i].set(p.x, p.y, p.z, t); const c = this.U.uTint.value[i].set(tint[i % 4]); c.getHSL(hsl); c.setHSL(hsl.h, Math.min(1, hsl.s * 1.2), Math.max(0.55, hsl.l)); this.due.push(t + RISE); }
  }
  update(dt, px) {
    if (!this.mesh.visible) return; const t = (this.U.uT.value += dt); if (px) this.U.uPx.value = px;
    while (this.due.length && t >= this.due[0]) { this.due.shift(); this.bang?.(); } if (t > SHELLS * 0.48 + RISE + BURN + 0.6) this.stop();
  }
  stop() { this.mesh.visible = false; this.due = []; }
}
