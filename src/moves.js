// How players stand and move. The pitch, the throw and the body turn of the swing
// come from motion capture of a real player (see tools/mocap.mjs); the rest is
// posed by hand. All of it is for the standard body and right-handers; figures
// are scaled and mirrored later.
import { pose, SIZE } from './rig.js';

export { pose };
export const POSES = {
  stand: pose({ hip: [0.03, 3.07, -0.02], lean: 0.03, tilt: 0.05, head: [0, 0.03], hr: [-0.86, 2.6, 0.2], hl: [0.86, 2.6, 0.16], er: [-0.55, -0.1, -0.83], el: [0.55, -0.1, -0.83], fr: [-0.42, 0.22, -0.02], fl: [0.42, 0.22, 0.04], feet: [-0.26, 0.2], knees: [-0.16, 0.12] }),
  ready: pose({ hip: [0, 2.38, -0.5], lean: 0.72, tilt: 0.56, head: [0, -0.02], hr: [-0.4, 2.1, 1.0], hl: [0.44, 2.02, 1.06], er: [-0.75, -0.6, -0.3], el: [0.75, -0.6, -0.3], fr: [-0.86, 0.24, -0.02], fl: [0.86, 0.24, 0.12], feet: [-0.36, 0.34], knees: [-0.26, 0.26], roll: [0.9, 0.9], pitch: [0.1, 0.1] }),
  crouch: pose({ hip: [0, 1.08, -0.48], lean: 0.46, tilt: 0.28, head: [0, -0.02], hr: [-0.95, 1.16, -0.32], hl: [0.2, 2.1, 1.55], er: [-0.9, -0.1, -0.6], el: [0.75, -0.65, 0], fr: [-0.74, 0.3, 0.02], fl: [0.74, 0.3, 0.02], feet: [-0.62, 0.62], knees: [-0.66, 0.66], pitch: [0.22, 0.22] }),
  umpire: pose({ hip: [0, 2.32, -0.55], lean: 0.72, tilt: 0.6, head: [0, -0.02], hr: [-0.78, 1.95, 0.5], hl: [0.78, 1.95, 0.6], er: [-0.95, 0, -0.3], el: [0.95, 0, -0.3], fr: [-0.95, 0.22, -0.15], fl: [0.95, 0.22, 0.25], feet: [-0.4, 0.35] }),
  stance: pose({ hip: [-0.2, 2.72, -0.04], hipYaw: -0.12, yaw: -0.2, lean: 0.36, side: 0.03, tilt: 0.26, list: -0.03, head: [1.12, 0.1], nod: 0.05, grip: [-0.92, 4.16, 0.98], bat: [-0.3, 0.86, -0.42], er: [-0.8, -0.5, -0.15], el: [0.3, -0.9, 0.35], fr: [-0.9, 0.22, 0], fl: [0.92, 0.22, 0.08], feet: [-0.12, 0.26], knees: [-0.02, 0.14] }),
  load: pose({ hip: [-0.3, 2.7, -0.08], hipYaw: -0.3, yaw: -0.42, lean: 0.4, side: 0.02, tilt: 0.28, head: [1.34, 0.1], nod: 0.05, grip: [-1.22, 4.24, 0.78], bat: [-0.18, 0.88, -0.4], er: [-0.8, -0.35, -0.3], el: [0.3, -0.9, 0.3], fr: [-0.9, 0.22, 0], fl: [0.72, 0.42, 0.1], feet: [-0.12, 0.3], knees: [-0.02, 0.05], pitch: [0, 0.5] }),
  bunt: pose({ hip: [0.12, 2.42, 0.2], hipYaw: 0.8, yaw: 1.1, lean: 0.3, side: 0.06, tilt: 0.28, head: [0.3, 0.06], hl: [0.75, 3.2, 1.0], hr: [0.75, 3.3, 2.1], bat: [0, 0.1, 1], er: [-0.2, -0.9, 0.4], el: [0.8, -0.6, -0.2], fr: [-0.75, 0.24, 0], fl: [1.0, 0.22, 0.42], feet: [0.5, 0.95], knees: [0.55, 0.95] }),
  set: pose({ hip: [0.02, 2.98, 0.42], hipYaw: -1.42, yaw: -1.42, lean: 0.05, head: [1.3, 0.03], hr: [-0.66, 3.86, 0.36], hl: [-0.78, 3.88, 0.52], er: [0, -0.86, -0.5], el: [0, -0.86, 0.5], fr: [0.03, 0.22, 0], fl: [0, 0.22, 0.92], feet: [-1.52, -1.3], knees: [-1.5, -1.36] }),
  hip: pose({ hip: [0.08, 3.05, 0], hipYaw: 0.08, yaw: 0.02, lean: 0, side: 0.03, tilt: 0.02, list: 0.05, head: [0, 0.03], hr: [-0.12, 3.42, 0.86], hl: [0.2, 3.34, 0.86], er: [-0.75, -0.6, -0.3], el: [0.75, -0.6, -0.3], fr: [-0.56, 0.22, 0.14], fl: [0.36, 0.22, -0.05], feet: [-0.42, 0.18], roll: [1.1, 0.9] }),
  bat: pose({ hip: [-0.06, 3.05, 0], hipYaw: -0.1, yaw: -0.04, lean: 0.01, list: -0.04, head: [0.06, 0.02], hr: [-0.86, 2.62, 0.18], hl: [0.57, 4.22, 0.93], bat: [-0.04, 0.72, -0.69], er: [-0.5, -0.1, -0.85], el: [0.6, -0.8, 0.1], fr: [-0.38, 0.22, -0.05], fl: [0.56, 0.22, 0.16], feet: [-0.2, 0.42] }),
  joy: pose({ hip: [0, 3.05, 0], hr: [-1.0, 6.2, 0.25], hl: [1.0, 6.2, 0.25], er: [-0.8, 0, -0.5], el: [0.8, 0, -0.5], head: [0, -0.2], lean: -0.06, tilt: 0 }),
};
const P = POSES;
// Squared to bunt with the barrel at bl, in the batter's local space.
export function holdBunt(bl) {
  const y = Math.max(1.5, Math.min(4.6, bl.y)), z = Math.max(1.7, Math.min(3.5, bl.z)), p = P.bunt, low = Math.max(0, 3 - y);
  p[1] = 2.5 - low * 0.4; p[4] = 0.3 + low * 0.2; p[34] = 0.28 + low * 0.18;
  p[12] = 0.75; p[13] = y + 0.12; p[14] = z - 1.75; p[9] = 0.75; p[10] = y + 0.02; p[11] = z - 0.75; p[23] = 0.03; p[24] = -0.08; p[25] = 1;
}

// ---- The pitch -------------------------------------------------------------
// Knee up at PITCH_HOLD, ball out of the hand at PITCH_RELEASE. Afterwards the
// figure's root is moved PITCH_TRAVEL forward, to where the pitcher ended up.
export const PITCH_RELEASE = 1.15, PITCH_HOLD = 0.5, PITCH_TRAVEL = 3.6;
const LEFT_DOWN = [0, 0.22, 3.95];
export const CLIPS = {
  pitch: [
    [0, P.set],
    [0.24, pose({ hip: [0.06, 2.92, 0.24], hipYaw: -1.5, yaw: -1.54, lean: -0.05, tilt: -0.05, head: [1.32, 0], hr: [-0.6, 4.1, 0.16], hl: [-0.68, 4.08, 0.34], er: [0, -0.86, -0.5], el: [0, -0.86, 0.5], fr: [0.03, 0.22, 0], fl: [-0.35, 0.95, 0.75], feet: [-1.5, -1.3], knees: [-1.45, -1.2], pitch: [0, 0.7] })],
    [0.5, pose({ hip: [0.05, 2.9, 0.06], hipYaw: -1.66, yaw: -1.72, lean: -0.14, side: 0.02, tilt: -0.24, head: [1.36, 0], hr: [-0.66, 4.2, -0.08], hl: [-0.72, 4.2, 0.12], er: [0.1, -0.8, -0.6], el: [0, -0.86, 0.5], fr: [0.03, 0.22, 0], fl: [-1.0, 1.72, 0.42], feet: [-1.48, -1.5], knees: [-1.42, -1.5], pitch: [0, 0.35] })],
    [0.72, pose({ hip: [-0.1, 2.76, 0.62], hipYaw: -1.5, yaw: -1.62, lean: -0.06, side: 0.08, tilt: -0.22, head: [1.4, 0], hr: [-0.42, 3.05, -0.62], hl: [-0.42, 4.2, 1.86], er: [0.3, -0.2, -0.9], el: [-0.2, -0.9, 0.3], fr: [0.03, 0.23, 0.02], fl: [-0.95, 1.2, 1.95], feet: [-1.5, -1.0], knees: [-1.42, -1.1], pitch: [0.02, 0.15] })],
    [0.87, pose({ hip: [-0.22, 2.6, 1.42], hipYaw: -1.05, yaw: -1.32, lean: -0.02, side: 0.02, tilt: -0.15, list: -0.13, head: [1.16, 0], hr: [-0.42, 4.2, -0.72], hl: [0.4, 4.3, 3.2], er: [-0.2, -0.1, -0.95], el: [0.3, -0.9, 0.1], fr: [0.04, 0.3, 0.03], fl: [-0.55, 0.72, 3.45], feet: [-1.42, -0.3], knees: [-1.2, -0.6], pitch: [0.12, 0] })],
    [1.0, pose({ hip: [-0.25, 2.42, 2.2], hipYaw: -0.42, yaw: -0.68, lean: 0, side: -0.1, tilt: 0.1, list: -0.28, head: [0.64, 0], hr: [-0.98, 5.35, 0.86], hl: [1.05, 3.0, 3.1], er: [-0.8, 0.3, -0.5], el: [0.5, -0.5, -0.7], fr: [-0.36, 0.6, 0.12], fl: LEFT_DOWN, feet: [-1.25, 0.1], knees: [-0.62, 0.1], pitch: [0.95, 0] })],
    [1.08, pose({ hip: [-0.26, 2.34, 2.46], hipYaw: 0.08, yaw: 0, lean: 0.2, side: -0.2, tilt: 0.24, list: -0.26, head: [0.12, -0.02], hr: [-1.12, 5.3, 2.0], hl: [0.98, 2.5, 2.86], er: [-0.9, 0.3, 0.3], el: [0.6, -0.3, -0.75], fr: [-0.66, 0.68, 0.36], fl: LEFT_DOWN, feet: [-0.9, 0.15], knees: [-0.1, 0.28], pitch: [1.2, 0] })],
    [1.15, pose({ hip: [-0.28, 2.34, 2.56], hipYaw: 0.26, yaw: 0.38, lean: 0.48, side: -0.18, tilt: 0.3, list: -0.2, head: [-0.12, -0.14], hr: [-1.3, 5.1, 3.95], hl: [0.86, 2.4, 2.84], er: [-0.95, -0.2, 0.1], el: [0.6, -0.2, -0.78], fr: [-0.84, 0.76, 0.74], fl: LEFT_DOWN, feet: [-0.7, 0.18], knees: [0.05, 0.36], pitch: [1.3, 0] })],
    [1.21, pose({ hip: [-0.32, 2.4, 2.62], hipYaw: 0.33, yaw: 0.6, lean: 0.7, side: -0.12, tilt: 0.34, list: -0.16, head: [-0.3, -0.14], hr: [-0.5, 3.9, 4.86], hl: [0.78, 2.4, 2.8], er: [-0.9, 0.3, 0], el: [0.6, -0.1, -0.8], fr: [-0.9, 0.84, 1.0], fl: LEFT_DOWN, feet: [-0.6, 0.2], knees: [0.1, 0.45], pitch: [1.35, 0] })],
    [1.29, pose({ hip: [-0.4, 2.52, 2.76], hipYaw: 0.44, yaw: 0.88, lean: 0.88, side: 0.02, tilt: 0.42, list: -0.17, head: [-0.58, -0.12], hr: [0.62, 2.35, 4.55], hl: [0.74, 2.42, 2.64], er: [-0.6, 0.5, 0.4], el: [0.6, 0.1, -0.8], fr: [-1.08, 1.0, 1.12], fl: LEFT_DOWN, feet: [-0.55, 0.2], knees: [0.14, 0.5], pitch: [1.35, 0] })],
    [1.42, pose({ hip: [-0.5, 2.62, 3.0], hipYaw: 0.6, yaw: 1.16, lean: 0.92, side: 0.2, tilt: 0.5, list: -0.15, head: [-0.9, -0.1], hr: [0.86, 2.2, 3.7], hl: [0.7, 2.5, 2.5], er: [-0.4, 0.4, 0.7], el: [0.6, 0.1, -0.8], fr: [-1.5, 1.35, 1.6], fl: LEFT_DOWN, feet: [-0.5, 0.2], knees: [0.2, 0.52], pitch: [1.2, 0] })],
    [1.66, pose({ hip: [-0.4, 2.5, 3.4], hipYaw: 0.4, yaw: 0.62, lean: 0.82, side: 0.05, tilt: 0.5, list: -0.12, head: [-0.5, -0.05], hr: [0.1, 1.95, 4.1], hl: [0.72, 2.25, 3.4], er: [-0.7, 0, -0.5], el: [0.8, -0.2, -0.5], fr: [-1.35, 0.7, 2.9], fl: [0.3, 0.22, 3.95], feet: [-0.4, 0.2], knees: [0, 0.4], pitch: [0.6, 0] })],
    [1.95, null], // set below: the ready pose, where the pitcher came to rest
  ],
};
const home = P.ready.slice(); for (const i of [2, 11, 14, 17, 20]) home[i] += PITCH_TRAVEL; CLIPS.pitch.at(-1)[1] = home;

// A fielder's throw: the same arm action on a shorter step.
CLIPS.throw = [
  [0, pose({ hip: [0, 2.85, -0.05], hipYaw: -0.5, yaw: -0.62, lean: 0.12, head: [0.6, 0], hr: [-0.42, 3.8, 0.55], hl: [-0.1, 3.85, 0.72], fr: [-0.35, 0.22, -0.35], fl: [0.3, 0.3, 0.6], feet: [-0.8, -0.2] })],
  [0.1, pose({ hip: [-0.05, 2.78, -0.15], hipYaw: -1.1, yaw: -1.4, lean: 0, side: 0.02, tilt: -0.1, head: [1.25, 0], hr: [-0.72, 3.9, -0.7], hl: [0.05, 4.3, 1.4], er: [-0.2, -0.3, -0.9], el: [0.3, -0.9, 0.1], fr: [-0.2, 0.24, -0.6], fl: [0, 0.7, 1.2], feet: [-1.4, -0.4], pitch: [0.05, 0] })],
  [0.2, pose({ hip: [-0.08, 2.62, 0.4], hipYaw: -0.45, yaw: -0.78, lean: 0.02, side: -0.08, tilt: 0.06, list: -0.18, head: [0.75, 0], hr: [-1.05, 5.2, -0.7], hl: [0.98, 3.4, 1.35], er: [-0.8, 0.2, -0.5], el: [0.5, -0.6, -0.6], fr: [-0.35, 0.4, -0.55], fl: [0.12, 0.22, 1.75], feet: [-1.2, 0.05], knees: [-0.7, 0.1], pitch: [0.6, 0] })],
  [0.28, pose({ hip: [-0.1, 2.6, 0.62], hipYaw: 0.02, yaw: -0.05, lean: 0.18, side: -0.18, tilt: 0.18, list: -0.18, head: [0.1, 0], hr: [-1.15, 5.4, 0.55], hl: [0.95, 2.9, 1.05], er: [-0.9, 0.3, 0.3], el: [0.6, -0.3, -0.75], fr: [-0.45, 0.5, -0.4], fl: [0.12, 0.22, 1.75], feet: [-0.9, 0.1], knees: [-0.2, 0.25], pitch: [0.95, 0] })],
  [0.34, pose({ hip: [-0.1, 2.6, 0.74], hipYaw: 0.22, yaw: 0.36, lean: 0.42, side: -0.16, tilt: 0.24, list: -0.14, head: [-0.2, -0.08], hr: [-1.12, 5.3, 2.1], hl: [0.85, 2.8, 0.95], er: [-0.95, -0.2, 0.1], el: [0.6, -0.2, -0.78], fr: [-0.52, 0.6, -0.2], fl: [0.12, 0.22, 1.75], feet: [-0.7, 0.12], knees: [0, 0.3], pitch: [1.1, 0] })],
  [0.44, pose({ hip: [-0.1, 2.62, 0.95], hipYaw: 0.4, yaw: 0.78, lean: 0.76, side: 0, tilt: 0.36, head: [-0.55, -0.1], hr: [0.42, 2.8, 2.55], hl: [0.82, 2.7, 0.75], er: [-0.7, 0.5, 0.2], el: [0.6, 0, -0.8], fr: [-0.7, 0.8, 0.1], fl: [0.12, 0.22, 1.75], feet: [-0.5, 0.15], knees: [0.1, 0.4], pitch: [1.1, 0] })],
  [0.6, pose({ hip: [-0.05, 2.75, 0.95], hipYaw: 0.35, yaw: 0.7, lean: 0.6, tilt: 0.34, head: [-0.55, -0.05], hr: [0.5, 2.3, 1.7], hl: [0.85, 2.6, 0.8], er: [-0.6, 0.2, -0.5], fr: [-0.75, 0.6, 0.75], fl: [0.2, 0.22, 1.6], feet: [-0.35, 0.15], pitch: [0.6, 0] })],
  [0.95, P.stand],
];

// ---- The swing -------------------------------------------------------------
export const SWING_CONTACT = 0.13;
const HANDS = 1.92; // from the bottom hand to the fat of the bat
// bl: where the ball is met, in the batter's local space.
export function swingClip(bl) {
  const cl = (v, a, b) => Math.max(a, Math.min(b, v)), low = cl((2.7 - bl.y) * 0.3 + Math.max(0, 1.9 - bl.y) * 0.3, -0.1, 0.85), out = cl(bl.z - 2.7, -0.7, 0.8), y = cl(bl.y + 0.42 + low * 0.35, 1.9, 4.0), rise = (bl.y - y) / HANDS;
  const zg = Math.max(0.78, bl.z - HANDS * Math.sqrt(Math.max(0.2, 1 - rise * rise - 0.02))), g = [bl.x - 0.12, y, zg], d = [bl.x - g[0], bl.y - y, bl.z - zg], turned = 1.12 - out * 0.28, H = 2.64 - low * 0.5;
  return [
    [0, P.load],
    [0.045, pose({ hip: [-0.04, 2.7 - low * 0.2, -0.08], hipYaw: 0.12, yaw: -0.3, lean: 0.4 + low * 0.2, side: 0.05, tilt: 0.28, head: [1.2, 0.12], grip: [-1.1, 4.05, 0.82], bat: [-0.62, 0.62, -0.42], er: [-0.6, -0.75, -0.1], el: [0.4, -0.7, 0.5], fr: [-0.9, 0.24, 0], fl: [1.18, 0.22, 0.02], feet: [0, 0.5], knees: [0.1, 0.35], pitch: [0.1, 0] })],
    [0.09, pose({ hip: [0.2, H + 0.02, -0.06], hipYaw: 0.78, yaw: 0.42, lean: 0.32 + low * 0.35, side: 0.22, tilt: 0.2, head: [0.5, 0.2 + low * 0.2], grip: [-0.42 + bl.x * 0.4, (y + 3.95) / 2, 0.9 + (zg - 0.78) * 0.4], bat: [-0.92, 0.18, 0.2], er: [-0.2, -0.95, 0.1], el: [0.6, -0.2, 0.7], fr: [-0.88, 0.36, 0], fl: [1.22, 0.22, 0], feet: [0.35, 0.62], knees: [0.62, 0.6], pitch: [0.45, 0] })],
    [0.13, pose({ hip: [0.34, H, -0.05], hipYaw: 1.2, yaw: turned, lean: 0.2 + low * 0.5 + out * 0.15, side: 0.34, tilt: 0.1, list: 0.04, head: [-0.28 + out * 0.2, 0.34 + low * 0.3], grip: g, bat: d, er: [0.1, -0.95, 0.2], el: [0.9, -0.1, 0.2], fr: [-0.82, 0.5, 0], fl: [1.24, 0.22, 0], feet: [0.75, 0.7], knees: [1.05, 0.85], pitch: [0.85, 0] })],
    [0.17, pose({ hip: [0.4, 2.68 - low * 0.3, -0.05], hipYaw: 1.36, yaw: 1.55, lean: 0.06 + low * 0.2, side: 0.42, tilt: 0.04, head: [-0.72, 0.3], grip: [1.62, (y + 3.6) / 2, 0.98], bat: [0.72, 0.08 + rise * 0.4, 0.68], er: [0.1, -0.95, 0.1], el: [0.6, -0.5, -0.6], fr: [-0.8, 0.54, 0], fl: [1.25, 0.22, 0], feet: [0.9, 0.74], knees: [1.24, 0.95], pitch: [1.0, 0] })],
    [0.22, pose({ hip: [0.44, 2.74, -0.05], hipYaw: 1.46, yaw: 1.98, lean: -0.08, side: 0.4, tilt: 0.02, head: [-0.98, 0.16], grip: [1.78, 4.02, -0.12], bat: [0.62, 0.32, -0.72], er: [0.3, -0.8, 0.4], el: [0.2, -0.4, -0.9], fr: [-0.78, 0.55, 0.02], fl: [1.25, 0.22, 0], feet: [0.98, 0.78], knees: [1.32, 1.0], pitch: [1.05, 0] })],
    [0.3, pose({ hip: [0.46, 2.78, -0.04], hipYaw: 1.58, yaw: 2.34, lean: -0.1, side: 0.26, tilt: 0.05, head: [-1.12, 0.06], grip: [1.12, 4.62, -0.76], bat: [-0.42, 0.42, -0.8], er: [0.8, -0.4, 0.3], el: [-0.1, -0.4, -0.9], fr: [-0.74, 0.56, 0.05], fl: [1.25, 0.22, 0], feet: [1.08, 0.8], knees: [1.44, 1.06], pitch: [1.05, 0] })],
    [0.42, pose({ hip: [0.46, 2.82, -0.03], hipYaw: 1.68, yaw: 2.48, lean: -0.04, side: 0.1, tilt: 0.08, head: [-1.14, 0], grip: [0.72, 4.66, -0.82], bat: [-0.86, -0.12, -0.5], er: [0.9, -0.3, 0.2], el: [-0.3, -0.5, -0.8], fr: [-0.7, 0.56, 0.08], fl: [1.25, 0.22, 0], feet: [1.14, 0.8], knees: [1.52, 1.1], pitch: [1.0, 0] })],
    [0.95, pose({ hip: [0.42, 2.86, -0.02], hipYaw: 1.6, yaw: 2.3, lean: 0.02, side: 0.04, tilt: 0.08, head: [-1.0, 0], grip: [0.84, 4.5, -0.74], bat: [-0.86, -0.2, -0.46], er: [0.9, -0.4, 0.2], el: [-0.2, -0.6, -0.8], fr: [-0.68, 0.5, 0.08], fl: [1.25, 0.22, 0], feet: [1.12, 0.8], knees: [1.46, 1.08], pitch: [0.9, 0] })],
  ];
}

// ---- Playing a clip --------------------------------------------------------
// A smooth curve through the key poses, without overshooting at the ends.
export function sampleClip(clip, t, out) {
  let i = 0; while (i < clip.length - 2 && t > clip[i + 1][0]) i++;
  const [t1, a] = clip[i], [t2, b] = clip[i + 1], h = t2 - t1, k = Math.max(0, Math.min(1, (t - t1) / h)), k2 = k * k, k3 = k2 * k, p = clip[i - 1], n = clip[i + 2], w0 = k3 - 2 * k2 + k, w1 = k3 - k2, s = -2 * k3 + 3 * k2;
  for (let j = 0; j < SIZE; j++) { const v = (b[j] - a[j]) / h, m0 = p ? slope((a[j] - p[1][j]) / (t1 - p[0]), v) : 0, m1 = n ? slope(v, (n[1][j] - b[j]) / (n[0] - t2)) : 0; out[j] = a[j] + (b[j] - a[j]) * s + (w0 * m0 + w1 * m1) * h; }
}
const slope = (a, b) => (a * b <= 0 ? 0 : (2 * a * b) / (a + b)); // never swings past a key pose

// ---- Running ---------------------------------------------------------------
// One leg through a full stride: [part of the stride, forward, height, heel up]
const STRIDE = [[0, 0.95, 0.24, 0], [0.1, 0.1, 0.24, 0.05], [0.26, -1.3, 0.72, 1.05], [0.4, -1.72, 1.72, 1.6], [0.55, -0.9, 1.92, 1.35], [0.7, 0.35, 1.5, 0.65], [0.84, 1.24, 0.95, 0.12], [1, 0.95, 0.24, 0]];
function leg(u, amt, out) {
  u -= Math.floor(u); let i = 0; while (u > STRIDE[i + 1][0]) i++; const n = STRIDE.length - 1, a = STRIDE[i], b = STRIDE[i + 1], p = i ? STRIDE[i - 1] : STRIDE[n - 1].map((v, c) => (c ? v : v - 1)), q = i + 2 <= n ? STRIDE[i + 2] : STRIDE[1].map((v, c) => (c ? v : v + 1)), h = b[0] - a[0], k = (u - a[0]) / h, k2 = k * k, k3 = k2 * k;
  for (let c = 1; c < 4; c++) { const m0 = (b[c] - p[c]) / (b[0] - p[0]), m1 = (q[c] - a[c]) / (q[0] - a[0]); out[c - 1] = (2 * k3 - 3 * k2 + 1) * a[c] + (k3 - 2 * k2 + k) * h * m0 + (3 * k2 - 2 * k3) * b[c] + (k3 - k2) * h * m1; }
  out[0] *= 0.35 + 0.65 * amt; out[1] = 0.24 + Math.max(0, out[1] - 0.24) * (0.3 + 0.7 * amt); out[2] = Math.max(0, out[2] * (0.35 + 0.65 * amt)); return out;
}
const lr = [0, 0, 0], ll = [0, 0, 0];
export function runPose(ph, amt, out) {
  const u = ph / (Math.PI * 2), s = Math.sin(ph + 0.35), a = 0.4 + 0.6 * amt; leg(u, amt, lr); leg(u + 0.5, amt, ll); // s: right arm back, left arm forward as the right leg lands
  const arm = (k) => { const f = Math.max(0, k), b = Math.max(0, -k); return { p: [0.7 - f * 0.3 + b * 0.06, 3.25 + f * 0.95 * a - b * 0.25 * a, 0.42 + f * 0.62 * a - b * 1.0 * a], e: [0.4 - b * 0.15, -0.55 + b * 0.7, -0.85] }; }, R = arm(-s), L = arm(s);
  out.set(pose({ hip: [0, 2.96 - 0.1 * amt + Math.sin(ph * 2 + 0.6) * 0.09 * a, 0], lean: 0.1 + 0.2 * amt, tilt: 0.06 + 0.1 * amt, yaw: s * 0.26 * a, hipYaw: -s * 0.2 * a, list: Math.cos(ph) * 0.05, head: [-s * 0.26 * a, 0], fr: [-0.2, lr[1], lr[0]], fl: [0.2, ll[1], ll[0]], feet: [-0.05, 0.05], knees: [-0.04, 0.04], pitch: [lr[2], ll[2]],
    hr: [-R.p[0], R.p[1], R.p[2]], hl: L.p, er: [-R.e[0], R.e[1], R.e[2]], el: L.e, roll: [0.2, 0.2] }));
}

// ---- Poses the uniforms are draped in --------------------------------------
// tools/build.mjs lets the clothes settle in each of these; the game blends the
// folds by how close a player's pose is to each one.
export function foldPoses() {
  const at = (clip, t) => { const o = new Float32Array(SIZE); sampleClip(clip, t, o); return o; }, run = (a) => { const o = new Float32Array(SIZE); runPose(a, 1, o); return o; }, swing = swingClip({ x: 0.5, y: 2.6, z: 2.75 }), bat = { bat: true }, out = {};
  for (const n in P) out[n] = { c: P[n], o: {} };
  return { ...out, stance: { c: P.stance, o: bat }, crouch: { c: P.crouch, o: { glove: true, squat: true } }, contact: { c: at(swing, 0.13), o: bat }, finish: { c: at(swing, 0.42), o: bat }, knee: { c: at(CLIPS.pitch, 0.5), o: {} }, cocked: { c: at(CLIPS.pitch, 1), o: {} }, release: { c: at(CLIPS.pitch, 1.15), o: {} }, follow: { c: at(CLIPS.pitch, 1.35), o: {} }, run0: { c: run(0), o: {} }, run1: { c: run(1.6), o: {} } };
}
