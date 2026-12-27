// The ballpark: field, walls, stands, crowd, scoreboard, sky and lights.
import * as THREE from 'three';
import { BASES, wallDist, wallHeight, WALL_H } from './config.js';
import { paint, merge } from './figure.js';

const rad = (d) => (d * Math.PI) / 180;
const at = (deg, r, y = 0) => new THREE.Vector3(Math.sin(rad(deg)) * r, y, -Math.cos(rad(deg)) * r);

// The whole field is drawn in the shader from distances, so every line stays
// sharp at any zoom. p is in feet with +y toward center field.
const FIELD_GLSL = /* glsl */ `
uniform float uWall[91];
varying vec3 vWP;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fill(float d,float w){ return 1.-smoothstep(-w,w,d); }
float box(vec2 p,vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
vec3 field(vec2 p){
  float w=max(length(fwidth(p))*.6,.012);
  float u=(p.x+p.y)*.70711, v=(p.y-p.x)*.70711;
  float far=smoothstep(.02,.5,w);
  float n=mix(vn(p*9.)*.5+vn(p*23.)*.5,.5,far), big=vn(p*.05)*.6+vn(p*.13)*.4;
  // grass, mown in crossing bands
  float bw=mix(.4,3.,far);
  float s1=smoothstep(-.06,.06,sin(u*.1428)), s2=smoothstep(-.06,.06,sin(v*.1428));
  vec3 grass=mix(vec3(.105,.262,.062),vec3(.178,.375,.092),(s1+s2)*.5);
  float inf=smoothstep(-.1,.1,sin(p.y*.42));
  vec3 grassIn=mix(vec3(.115,.285,.066),vec3(.17,.365,.09),inf);
  float inside=step(0.,min(min(u,v),90.-max(u,v)));
  grass=mix(grass,grassIn,inside);
  grass*=.8+.28*n+.16*big;
  vec3 dirt=mix(vec3(.43,.21,.105),vec3(.53,.285,.155),vn(p*.35)*.6+n*.4);
  dirt*=.9+.2*mix(vn(p*vec2(3.,14.)),.5,far);
  // dirt areas
  float rm=length(p-vec2(0.,60.5));
  float skin=max(rm-95.,-min(u,v)-4.);
  float sq=box(vec2(u,v)-45.,vec2(41.));
  float corner=min(min(length(vec2(u-90.,v))-13.,length(vec2(u,v-90.))-13.),length(vec2(u-90.,v-90.))-13.);
  float d=max(skin,-max(sq,-corner));
  d=min(d,length(p)-13.);
  d=min(d,rm-9.);
  float a=degrees(abs(atan(p.x,p.y)))*.5; int i=int(min(a,89.));
  float wall=mix(uWall[i],uWall[i+1],fract(a));
  d=min(d,(wall-15.)-length(p));
  d+=(vn(p*1.7)-.5)*.2;
  vec3 c=mix(grass,dirt,fill(d,w+.12));
  // chalk
  float L=1e3;
  float lw=.17;
  L=min(L,max(abs(v)-lw,max(4.6-u,u-329.)));
  L=min(L,max(abs(u)-lw,max(4.6-v,v-329.)));
  vec2 q=vec2(abs(p.x)-3.2,p.y-.7);
  float bb=max(abs(box(q,vec2(2.,3.)))-.12, -1e3);
  L=min(L,bb);
  L=min(L,max(abs(box(vec2(p.x,p.y+5.1),vec2(1.8,2.9)))-.1,p.y+2.3));
  L=min(L,max(abs(box(vec2(u-68.,v+1.5),vec2(22.,1.5)))-.13,v+.2));
  float chalk=fill(L,w)*(.8+.2*vn(p*6.));
  float nearHome=smoothstep(16.,4.,length(p));
  chalk*=mix(1.,.72+.28*vn(p*2.3),nearHome);
  c=mix(c,vec3(.86,.85,.8),chalk);
  float plate=max(max(abs(p.x)-.708,p.y-1.417),(abs(p.x)-p.y)*.70711);
  c=mix(c,vec3(.07,.06,.05),fill(plate-.07,w)*.7);
  c=mix(c,vec3(.93,.92,.88),fill(plate,w));
  return c;
}`;

function fieldMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const wall = Array.from({ length: 91 }, (_, i) => wallDist(i * 2));
  m.onBeforeCompile = (s) => {
    s.uniforms.uWall = { value: wall };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FIELD_GLSL)
      .replace('#include <color_fragment>', 'diffuseColor.rgb=field(vec2(vWP.x,-vWP.z));');
  };
  return m;
}

// Quads joining two equal-length lists of points.
function strip(rows, color) {
  const pos = [];
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < rows[r].length - 1; i++) {
    const a = rows[r][i], b = rows[r][i + 1], c = rows[r + 1][i], d = rows[r + 1][i + 1];
    for (const p of [a, c, b, b, c, d]) pos.push(p.x, p.y, p.z);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.computeVertexNormals();
  return paint(g, color);
}

// Rotation that sits a sign flush against the outfield wall.
const facing = (a) => { const p = at(a - 2, wallDist(a - 2)), q = at(a + 2, wallDist(a + 2)); return Math.atan2(p.z - q.z, q.x - p.x); };

const flat = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, ...o });
function sign(text, w, h, { bg = null, fg = '#f2efe2', font = '700 150px "Barlow Condensed", sans-serif', W = 512, H = 256 } = {}) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, W, H); }
  x.fillStyle = fg; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, W / 2, H * 0.54, W * 0.9);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, transparent: !bg, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 }));
}

export class Stadium {
  constructor(scene) {
    this.scene = scene; this.cheer = { value: 0 }; this.time = { value: 0 };
    this.sky(); this.lights(); this.field(); this.walls(); this.stands(); this.board(); this.towers(); this.beyond();
  }

  sky() {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: this.time },
      vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform float t;
        float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
        void main(){ vec3 r=normalize(d); float y=max(r.y,0.);
          vec3 c=mix(vec3(.93,.80,.62),vec3(.52,.73,.87),smoothstep(0.,.2,y)); c=mix(c,vec3(.13,.36,.62),smoothstep(.15,.8,y));
          float sun=max(dot(r,normalize(vec3(-.62,.5,.6))),0.); c+=vec3(1.,.75,.45)*pow(sun,24.)*.35;
          vec2 q=r.xz/(y+.12)*1.15+t*.004; float k=smoothstep(.5,.8,fbm(q))*smoothstep(.02,.22,y);
          c=mix(c,mix(vec3(.80,.78,.80),vec3(1.,.96,.9),fbm(q*2.+3.)),k*.85);
          gl_FragColor=vec4(c,1.);
        }` });
    const s = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 20), m); s.frustumCulled = false; this.scene.add(s);
    this.scene.fog = new THREE.Fog('#d9dccf', 900, 4200);
  }

  lights() {
    this.scene.add(new THREE.HemisphereLight('#d6e6f2', '#8a8f62', 2.1));
    const s = this.sun = new THREE.DirectionalLight('#ffe3b5', 3.1);
    s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.05;
    this.scene.add(s, s.target); this.focus(0, -25, 46);
  }
  // Points the shadow map at one part of the field.
  focus(x, z, size) {
    const s = this.sun, c = s.shadow.camera;
    s.target.position.set(x, 0, z); s.position.set(x - 310, 250, z + 300); s.target.updateMatrixWorld();
    if (c.right !== size) { c.left = c.bottom = -size; c.right = c.top = size; c.near = 20; c.far = 960; c.updateProjectionMatrix(); }
  }

  field() {
    const m = fieldMaterial();
    const g = new THREE.Mesh(new THREE.CircleGeometry(470, 90).rotateX(-Math.PI / 2), m); g.receiveShadow = true; this.scene.add(g);
    const pts = []; for (let i = 0; i <= 14; i++) { const r = 9 * (1 - i / 14), k = Math.min(1, (9 - r) / 6.4); pts.push(new THREE.Vector2(Math.max(r, 0.001), 0.02 + 0.81 * k * k * (3 - 2 * k))); }
    const mound = new THREE.Mesh(new THREE.LatheGeometry(pts, 40).translate(0, 0, -60.5), m); mound.receiveShadow = true; this.scene.add(mound);
    const bag = [];
    for (const b of [1, 2, 3]) { const k = 1 - 0.9 / Math.hypot(BASES[b].x, BASES[b].z); bag.push(paint(new THREE.BoxGeometry(1.4, 0.3, 1.4).rotateY(Math.PI / 4).translate(BASES[b].x * k, 0.12, BASES[b].z * k), '#f7f5ec')); }
    bag.push(paint(new THREE.BoxGeometry(2, 0.12, 0.5).translate(0, 0.84, -60.5), '#f7f5ec'));
    const bases = new THREE.Mesh(merge(bag), flat()); bases.receiveShadow = true; bases.castShadow = true; this.scene.add(bases);
  }

  walls() {
    const list = [], deg = [];
    for (let a = -180; a <= 180; a += 1.5) deg.push(a);
    const row = (y, off = 0, f = () => true) => deg.map((a) => at(a, wallDist(a) + off, typeof y === 'function' ? y(a) : y));
    const low = (a) => (Math.abs(a) <= 45 ? WALL_H : 4.5);
    list.push(strip([row(0), row(low)], (x, y, z) => (Math.abs(x) <= -z + 2 ? '#1c4d38' : '#58a583')));
    list.push(strip([row(low), row(low, 1.2)], (x, y, z) => (Math.abs(x) <= -z + 2 ? '#f0c33c' : '#e8e4d6')));
    this.add(merge(list));
    // Netting behind home.
    const nd = deg.filter((a) => a >= 0 && a <= 120).map((a) => a + 120);
    const net = strip([nd.map((a) => at(a, wallDist(a > 180 ? 360 - a : a) + 0.5, 4.5)), nd.map((a) => at(a, wallDist(a > 180 ? 360 - a : a) + 4, wallHeight(180)))], '#ffffff');
    const nm = new THREE.Mesh(net, new THREE.MeshBasicMaterial({ color: '#1a2226', transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false })); this.scene.add(nm);
    for (const [a, t] of [[-43.5, '330'], [-22, '380'], [0, '400'], [22, '380'], [43.5, '330']]) {
      const s = sign(t, 13, 6.5, { font: '700 220px "Barlow Condensed", sans-serif' }); s.position.copy(at(a, wallDist(a) - 0.6, 5.4)); s.rotation.y = facing(a); this.scene.add(s);
    }
    const ads = [[-32, 'Halyard Hardware', '#a8322a'], [-12, 'Corner Creamery', '#e9e2cc', '#1c4d38'], [12, 'Millrace Bread', '#d9a441', '#3a2413'], [32, 'Union Ferry Line', '#1f4a7a']];
    for (const [a, t, bg, fg] of ads) {
      const s = sign(t, 40, 7, { bg, fg, W: 1024, H: 178, font: '400 118px Yellowtail, cursive' }); s.position.copy(at(a, wallDist(a) - 1.1, 5)); s.rotation.y = facing(a); this.scene.add(s);
    }
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 62, 8).translate(0, 31, 0), new THREE.MeshStandardMaterial({ color: '#f3c22f', roughness: 0.5 }));
      p.position.copy(at(45 * s, 331)); this.scene.add(p);
      const n = new THREE.Mesh(new THREE.PlaneGeometry(4, 44), new THREE.MeshStandardMaterial({ color: '#f3c22f', transparent: true, opacity: 0.45, side: THREE.DoubleSide }));
      n.position.copy(at(45 * s, 331, 38)).add(new THREE.Vector3(-s * 1.4, 0, 1.4)); n.rotation.y = rad(-45 * s + 90); this.scene.add(n);
    }
  }
  add(geo, material = flat()) { const m = new THREE.Mesh(geo, material); this.scene.add(m); return m; }

  // Offsets a path outward along its own normals.
  static offset(path, d) {
    return path.map((p, i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], n = new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize();
      if (n.dot(p) < 0) n.negate();
      return p.clone().addScaledVector(n, d);
    });
  }
  stands() {
    const parts = [], seats = [];
    const deck = (path, d0, y0, rows, depth, rise, seat, fill) => {
      const lines = [];
      for (let r = 0; r < rows; r++) {
        const a = Stadium.offset(path, d0 + r * depth), b = Stadium.offset(path, d0 + (r + 1) * depth), y = y0 + r * rise;
        a.forEach((p) => (p.y = y)); b.forEach((p) => (p.y = y));
        lines.push(a, b);
        // Seats along the row, with aisles left open.
        let run = 0, next = 1.2;
        const mid = Stadium.offset(path, d0 + (r + 0.5) * depth);
        for (let i = 0; i < mid.length - 1; i++) {
          const L = mid[i].distanceTo(mid[i + 1]);
          while (next < run + L) {
            if (next % 44 > 4) { const p = mid[i].clone().lerp(mid[i + 1], (next - run) / L); seats.push([p.x, y, p.z, Math.random() < fill]); }
            next += 2.5;
          }
          run += L;
        }
      }
      parts.push(strip(lines, seat));
      const back = Stadium.offset(path, d0 + rows * depth), top = y0 + rows * rise;
      parts.push(strip([back.map((p) => p.clone().setY(0)), back.map((p) => p.clone().setY(top + 4))], '#8b4a35'));
      const f = Stadium.offset(path, d0); parts.push(strip([f.map((p) => p.clone().setY(y0 - 4)), f.map((p) => p.clone().setY(y0 + 0.2))], '#d8d2c0'));
      return { back, top };
    };
    const main = []; for (let a = 47; a <= 313; a += 2) main.push(at(a, wallDist(a > 180 ? 360 - a : a)));
    // Even out the spacing and soften corners so the decks curve cleanly.
    const curve = new THREE.CatmullRomCurve3(main); let path = curve.getSpacedPoints(110);
    for (let k = 0; k < 10; k++) path = path.map((p, i) => (i && i < path.length - 1 ? p.clone().multiplyScalar(0.5).addScaledVector(path[i - 1], 0.25).addScaledVector(path[i + 1], 0.25) : p));
    deck(path, 4, 5.5, 17, 3, 1.35, '#24573f', 0.88);
    const up = path.slice(16, -16);
    const u = deck(up, 44, 39, 13, 3, 2.1, '#24573f', 0.74);
    parts.push(strip([Stadium.offset(up, 43.8).map((p) => p.setY(31)), Stadium.offset(up, 43.8).map((p) => p.setY(40.5))], '#1b4433'));
    parts.push(strip([Stadium.offset(up, 43.7).map((p) => p.setY(38.6)), Stadium.offset(up, 43.7).map((p) => p.setY(39.4))], '#f0c33c'));
    parts.push(strip([Stadium.offset(up, 56).map((p) => p.setY(86)), Stadium.offset(up, 90).map((p) => p.setY(80))], '#2f6a50'));
    parts.push(strip([Stadium.offset(up, 56).map((p) => p.setY(83.5)), Stadium.offset(up, 56).map((p) => p.setY(86))], '#f2efe2'));
    for (let i = 4; i < up.length; i += 9) {
      const p = Stadium.offset(up, 66)[i]; parts.push(paint(new THREE.CylinderGeometry(0.5, 0.5, 30, 6).translate(p.x, 70, p.z), '#dcd8ca'));
    }
    for (const [a0, a1] of [[-43, -11], [11, 43]]) {
      const b = []; for (let a = a0; a <= a1; a += 2) b.push(at(a, wallDist(a)));
      deck(b, 7, 12, 13, 3, 1.5, '#2b6046', 0.86);
    }
    // Batter's eye: a plain dark wall so hitters can pick up the ball.
    const eye = []; for (let a = -10; a <= 10; a += 2) eye.push(at(a, wallDist(a) + 9));
    parts.push(strip([eye.map((p) => p.clone().setY(0)), eye.map((p) => p.clone().setY(34))], '#143326'));
    // Dugouts.
    for (const s of [-1, 1]) {
      const g = [paint(new THREE.BoxGeometry(46, 1, 9).translate(0, 5.6, 0), '#1c4d38'), paint(new THREE.BoxGeometry(46, 5, 0.6).translate(0, 2.5, 4), '#16231d'), paint(new THREE.BoxGeometry(46, 0.4, 0.4).translate(0, 3.4, -4.4), '#e8e4d6')];
      const d = merge(g); d.rotateY(s * Math.PI / 4 + (s > 0 ? Math.PI : Math.PI)); const q = at(78 * s, 82); d.translate(q.x, 0, q.z); parts.push(d);
    }
    this.add(merge(parts));

    // Crowd: one low-poly person drawn thousands of times.
    const person = merge([paint(new THREE.BoxGeometry(1.35, 2.5, 0.8).translate(0, 1.2, 0), '#ffffff'), paint(new THREE.IcosahedronGeometry(0.48, 0).translate(0, 2.95, 0), '#e6b48c')]);
    const people = seats.filter((s) => s[3]);
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (s) => {
      s.uniforms.uT = this.time; s.uniforms.uC = this.cheer;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT,uC;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float r=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);
          transformed.y+=max(0.,sin(uT*(7.+r*4.)+r*40.))*uC*1.3*step(r,.25+uC)+step(1.-uC*.8,r)*.7*uC; transformed.x+=sin(uT*1.3+r*50.)*.06;`);
    };
    const im = new THREE.InstancedMesh(person, m, people.length), o = new THREE.Object3D(), c = new THREE.Color();
    const wear = ['#f1ede0', '#f1ede0', '#d9d4c3', '#a8322a', '#1f4a7a', '#2f6a50', '#d9a441', '#3b4650', '#7fa9c4', '#c4683a', '#e7c9a0', '#5b6b73'];
    people.forEach(([x, y, z], i) => {
      o.position.set(x, y, z); o.rotation.y = Math.atan2(-x, -60 - z); o.scale.setScalar(0.9 + Math.random() * 0.22); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
      im.setColorAt(i, c.set(wear[Math.floor(Math.random() * wear.length)]).multiplyScalar(0.8 + Math.random() * 0.25));
    });
    im.frustumCulled = false; this.scene.add(im); this.crowd = people.length;
  }

  board() {
    const c = this.bc = document.createElement('canvas'); c.width = 1536; c.height = 640;
    this.bt = new THREE.CanvasTexture(c); this.bt.colorSpace = THREE.SRGBColorSpace; this.bt.anisotropy = 8;
    const p = at(-21, 462, 62), g = new THREE.Group(); g.position.copy(p); g.rotation.y = rad(21);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(108, 45), new THREE.MeshStandardMaterial({ map: this.bt, roughness: 0.7, emissive: '#ffffff', emissiveMap: this.bt, emissiveIntensity: 0.18 })); face.position.z = 1.1;
    const body = new THREE.Mesh(merge([paint(new THREE.BoxGeometry(113, 50, 2), '#123126'), paint(new THREE.BoxGeometry(113, 1.4, 3).translate(0, 25.6, 0), '#f2efe2'),
      ...[-40, 0, 40].map((x) => paint(new THREE.BoxGeometry(3, 62, 3).translate(x, -31, -3), '#4a5550'))]), flat());
    g.add(face, body); this.scene.add(g); this.drawBoard(null);
  }
  drawBoard(game, note = 'Play ball') {
    const x = this.bc.getContext('2d'), W = 1536, H = 640, cream = '#f2efe2';
    x.fillStyle = '#153b2c'; x.fillRect(0, 0, W, H); x.strokeStyle = cream; x.lineWidth = 6; x.strokeRect(16, 16, W - 32, H - 32);
    x.textBaseline = 'middle'; x.fillStyle = cream;
    if (!game) { x.font = '400 260px Yellowtail, cursive'; x.textAlign = 'center'; x.fillText('Full Count', W / 2, H / 2 + 10); this.bt.needsUpdate = true; return; }
    const n = Math.max(9, game.line[0].length), x0 = 440, cw = 74, cols = [...Array(n)].map((_, i) => i + 1).slice(-9);
    x.font = '600 54px "Barlow Condensed", sans-serif'; x.textAlign = 'center';
    cols.forEach((k, i) => x.fillText(k, x0 + i * cw, 90)); ['R', 'H', 'E'].forEach((k, i) => x.fillText(k, 1180 + i * 116, 90));
    [0, 1].forEach((t) => {
      const y = 215 + t * 145, T = game.teams[t].info;
      x.fillStyle = T.main; x.fillRect(46, y - 58, 300, 116); x.fillStyle = cream; x.textAlign = 'left'; x.font = '700 84px "Barlow Condensed", sans-serif'; x.fillText(T.name, 62, y + 4, 270);
      x.textAlign = 'center';
      cols.forEach((k, i) => { x.fillStyle = '#0d271d'; x.fillRect(x0 + i * cw - 32, y - 55, 64, 110); const v = game.line[t][k - 1]; if (v !== undefined) { x.fillStyle = cream; x.font = '700 88px "Barlow Condensed", sans-serif'; x.fillText(v, x0 + i * cw, y + 5); } });
      [game.score[t], game.hits[t], game.errors[t]].forEach((v, i) => { x.fillStyle = '#0d271d'; x.fillRect(1180 + i * 116 - 50, y - 55, 100, 110); x.fillStyle = i ? cream : '#ffc53d'; x.font = '700 96px "Barlow Condensed", sans-serif'; x.fillText(v, 1180 + i * 116, y + 5); });
    });
    x.textAlign = 'left'; x.fillStyle = cream; x.font = '400 104px Yellowtail, cursive'; x.fillText(note, 60, 515, 760);
    [['Ball', game.balls, 3, '#7fd08a'], ['Strike', game.strikes, 2, '#ffc53d'], ['Out', game.outs, 2, '#ff5b47']].forEach(([l, v, m, col], i) => {
      const X = 860 + i * 220; x.fillStyle = cream; x.font = '600 50px "Barlow Condensed", sans-serif'; x.fillText(l, X, 460);
      for (let k = 0; k < m; k++) { x.beginPath(); x.arc(X + 24 + k * 56, 535, 22, 0, 7); x.fillStyle = k < v ? col : '#0d271d'; x.fill(); }
    });
    this.bt.needsUpdate = true;
  }

  towers() {
    const g = [], lamps = [];
    for (const [a, r] of [[-62, 275], [62, 275], [-125, 190], [125, 190], [-33, 465], [33, 465]]) {
      const p = at(a, r), h = 165, ry = Math.atan2(-p.x, -90 - p.z);
      g.push(paint(new THREE.CylinderGeometry(1.6, 3, h, 8).translate(p.x, h / 2, p.z), '#8d979a'));
      g.push(paint(new THREE.BoxGeometry(44, 22, 2).rotateY(ry).translate(p.x, h + 6, p.z), '#56615f'));
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) lamps.push(new THREE.CircleGeometry(2.6, 10).translate(-17.5 + i * 7, -7 + j * 7, 1.3).rotateY(ry).translate(p.x, h + 6, p.z));
    }
    this.add(merge(g));
    this.add(merge(lamps.map((l) => paint(l, '#fff6da'))), new THREE.MeshBasicMaterial({ vertexColors: true }));
  }

  beyond() {
    // Ground outside the park, trees, a small downtown and hills.
    const out = new THREE.Mesh(new THREE.RingGeometry(440, 4000, 60).rotateX(-Math.PI / 2).translate(0, -0.5, 0), new THREE.MeshLambertMaterial({ color: '#6d8150' })); this.scene.add(out);
    const trees = [], rnd = Math.random;
    const tree = merge([paint(new THREE.IcosahedronGeometry(13, 1).scale(1, 1.15, 1).translate(0, 24, 0), '#ffffff'), paint(new THREE.CylinderGeometry(1.4, 2, 14, 5).translate(0, 7, 0), '#5b4030')]);
    for (let i = 0; i < 420; i++) { const a = -75 + rnd() * 150, r = 560 + rnd() * rnd() * 900; trees.push(at(a, r)); }
    const im = new THREE.InstancedMesh(tree, new THREE.MeshLambertMaterial({ vertexColors: true }), trees.length), o = new THREE.Object3D(), c = new THREE.Color();
    trees.forEach((p, i) => { o.position.copy(p); o.scale.setScalar(0.8 + rnd() * 0.9); o.rotation.y = rnd() * 6; o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.setHSL(0.24 + rnd() * 0.08, 0.36, 0.2 + rnd() * 0.1)); });
    im.frustumCulled = false; this.scene.add(im);
    const city = [], tones = ['#b9a894', '#9fb0b8', '#c7b8a0', '#8fa0a8', '#a8745a', '#d3c7b0'];
    for (let i = 0; i < 70; i++) { const a = 4 + rnd() * 46, h = 60 + rnd() * rnd() * 330, w = 40 + rnd() * 60, p = at(a, 1500 + rnd() * 700); city.push(paint(new THREE.BoxGeometry(w, h, w).translate(p.x, h / 2, p.z), tones[i % 6])); }
    this.add(merge(city), new THREE.MeshLambertMaterial({ vertexColors: true }));
    for (const [R, H, col, s] of [[2700, 210, '#7d9478', 1.7], [3400, 380, '#9fb0ae', 4.2]]) {
      const a = [], b = []; for (let d = -120; d <= 120; d += 1.5) { a.push(at(d, R, -5)); b.push(at(d, R, H * (0.45 + 0.3 * Math.sin(d * 0.07 + s) + 0.17 * Math.sin(d * 0.19 + s * 2) + 0.08 * Math.sin(d * 0.53)))); }
      this.add(strip([a, b], col), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    }
  }
  update(dt) { this.time.value += dt; this.cheer.value = Math.max(0, this.cheer.value - dt * 0.22); }
}
