// The path of a fly ball, drawn from the bat to the spot where it lands. The
// part still to come is bright; the part already flown fades behind the ball.
import * as THREE from 'three';
import { STEP } from './physics.js';

const MAX = 90; // points along the line
export class Arc {
  constructor(scene) {
    const g = this.geo = new THREE.BufferGeometry(), side = new Float32Array(MAX * 2), u = new Float32Array(MAX * 2), index = [];
    for (let i = 0; i < MAX; i++) { side[i * 2] = -1; side[i * 2 + 1] = 1; u[i * 2] = u[i * 2 + 1] = i / (MAX - 1); if (i) { const a = i * 2; index.push(a - 2, a - 1, a, a, a - 1, a + 1); } }
    for (const n of ['position', 'before', 'after']) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(MAX * 6), 3));
    g.setAttribute('side', new THREE.BufferAttribute(side, 1)); g.setAttribute('u', new THREE.BufferAttribute(u, 1)); g.setIndex(index);
    this.U = { uSize: { value: new THREE.Vector2(1, 1) }, uBall: { value: 0 }, uShow: { value: 0 }, uLen: { value: 1 }, uColor: { value: new THREE.Color('#ffc53d') } };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, uniforms: this.U,
      vertexShader: `attribute vec3 before,after; attribute float side,u; uniform vec2 uSize; varying float vU,vS;
        vec2 px(vec4 c){ return c.xy/max(c.w,.01)*uSize; }
        void main(){ vU=u; vS=side; mat4 m=projectionMatrix*modelViewMatrix; vec4 c=m*vec4(position,1.); vec2 d=px(m*vec4(after,1.))-px(m*vec4(before,1.)); float n=length(d); d=n>1e-4?d/n:vec2(0.,1.);
          c.xy+=vec2(-d.y,d.x)*side*2.6/uSize*c.w; gl_Position=c; }`,
      fragmentShader: `uniform float uBall,uShow,uLen; uniform vec3 uColor; varying float vU,vS;
        void main(){ float edge=1.-smoothstep(.45,1.,abs(vS)), ahead=smoothstep(uBall-.004,uBall+.004,vU), dash=smoothstep(.0,.08,abs(fract(vU*uLen)-.5)-.17);
          float a=mix(.2*smoothstep(uBall-.5,uBall,vU),.9*dash,ahead)*edge*uShow; if(a<.01) discard; gl_FragColor=vec4(uColor,a); #include <colorspace_fragment>
        }`.replace('; #include', ';\n#include') });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 4; scene.add(this.mesh); this.on = false;
  }
  // Only for balls hit in the air and fair; a grounder has no arc to show.
  draw(tr) {
    const last = tr.land ? tr.bounce : tr.overAt >= 0 ? tr.samples.length - 1 : -1; if (tr.foul || last * STEP < 0.7) return this.hide();
    const at = (i) => tr.samples[Math.min(last, Math.max(0, Math.round((i * last) / (MAX - 1))))], A = this.geo.attributes; let long = 0;
    for (let i = 0; i < MAX; i++) { const q = at(i), a = at(i - 1), b = at(i + 1); long += i ? Math.hypot(q.x - a.x, q.y - a.y, q.z - a.z) : 0; for (const j of [i * 2, i * 2 + 1]) { A.position.setXYZ(j, q.x, q.y, q.z); A.before.setXYZ(j, a.x, a.y, a.z); A.after.setXYZ(j, b.x, b.y, b.z); } }
    for (const n of ['position', 'before', 'after']) A[n].needsUpdate = true;
    this.U.uLen.value = Math.max(6, Math.round(long / 9)); this.time = last * STEP; this.U.uShow.value = 0; this.on = this.mesh.visible = true;
  }
  hide() { this.on = this.mesh.visible = false; }
  // t: seconds since contact. done: the ball was caught or has come down
  update(t, dt, done) {
    if (!this.on) return; const s = this.U.uShow; this.U.uBall.value = t / this.time; s.value = done ? s.value - dt * 3.5 : Math.min(1, s.value + dt * 7); if (done && s.value <= 0) this.hide();
    this.U.uSize.value.set(innerWidth / 2, innerHeight / 2);
  }
}
