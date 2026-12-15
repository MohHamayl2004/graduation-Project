import * as THREE from 'three';
import { rotateInFrame } from './motionMath.js';

export const MOTION_PREVIEWS = Object.freeze([
  'idle', 'relaxed', 'listening', 'thinking', 'speaking', 'talking_left_hand', 'talking_right_hand',
  'explaining', 'both_hands', 'point_left', 'point_right', 'board', 'nod', 'shake', 'wave',
  'encouraging', 'celebrating', 'clapping', 'walking', 'turn', 'writing',
]);

const clamp = THREE.MathUtils.clamp;
const identity = new THREE.Quaternion();
const smooth = t => THREE.MathUtils.smoothstep(t, 0, 1);
let library;
const load = () => library ||= import('./motion/teacher.js')
  .then(module => module.default).catch(() => { library = undefined; return {}; });

function sample(clip, key, seconds, size = 3) {
  const data = clip?.tracks[key];
  if (!data) return null;
  const frame = (seconds % clip.duration) * clip.frames / clip.duration;
  const start = Math.floor(frame);
  const fraction = frame - start;
  if (size === 4) {
    const q = new THREE.Quaternion();
    THREE.Quaternion.slerpFlat(dataScratch, 0, data, start * 4, data, (start + 1) * 4, fraction);
    return q.fromArray(dataScratch).normalize();
  }
  return new THREE.Vector3().fromArray(data, start * 3)
    .lerp(new THREE.Vector3().fromArray(data, (start + 1) * 3), fraction);
}
const dataScratch = [0, 0, 0, 1];

function applyDelta(bone, basis, delta, weight) {
  if (!bone || !delta || weight < .001) return;
  const offset = identity.clone().slerp(delta, weight);
  const frame = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(basis);
  bone.quaternion.premultiply(frame.clone().multiply(offset).multiply(frame.invert())).normalize();
  bone.updateWorldMatrix(false, true);
}

// Layered on the rest pose each frame, before the two-bone arm solver and facial pass.
// Only the walking layer may write leg bones. No layer has access to facial morphs.
export class TeacherMotion {
  constructor(rig) {
    this.rig = rig;
    this.intensity = 1;
    this.naturalIdle = true;
    this.boardSide = 'left';
    this.breathPhase = Math.random() * Math.PI * 2;
    this.rate = .86 + Math.random() * .18;
    this.clips = {};
    this.legs = [];
    for (const node of rig.restPose?.keys() || []) {
      if (/^Bip01_[LR]_(?:Thigh|Calf|Foot)$/.test(node.name)) this.legs.push(node);
    }
    this.ready = load().then(clips => { this.clips = clips; });
  }

  configure({ intensity, naturalIdle } = {}) {
    if (Number.isFinite(intensity)) this.intensity = clamp(intensity, 0, 1);
    if (typeof naturalIdle === 'boolean') this.naturalIdle = naturalIdle;
  }

  update(controller, delta, basis) {
    const { state, weights: w, reducedMotion, teacher, stateStart } = controller;
    const age = teacher.clock - stateStart;
    const body = this.rig.bones;
    // Both thighs descend from Bip01_Spine, so the breathing pivot must be above it.
    const chest = body.Chest || body.Spine;
    const head = body.Head;
    this.strength = reducedMotion ? 0 : this.intensity;
    this.age = age;
    // Preserve contact poses at normal intensities. Weighting a clap twice
    // leaves both palms far apart, and half a step lifts the supporting foot.
    const contact = smooth(this.strength / .4);
    this.walk = this.legs.length === 6 ? w.walking * contact : 0;
    this.clap = (w.clapping + w.celebrating * smooth((age - .17) / .42)) * contact;
    this.talk = (w.speaking + w.explaining + w.both_hands) * this.strength;
    this.voiceTime = controller.voiceTime ?? teacher.clock;
    this.step = teacher.clock;
    const idle = this.naturalIdle && !reducedMotion ? 1 + w.relaxed * .5 : 0;
    this.breathPhase += Math.max(0, delta) * (1.35 + .14 * Math.sin(teacher.clock * .34)) * this.rate;
    const sway = idle && sample(this.clips.relaxed, 'sway', teacher.clock * .71);
    const breath = (Math.sin(this.breathPhase) * .009 + (sway?.y || 0) * .45) * idle;
    const tilt = (Math.sin(this.breathPhase * .34) * .009 + (sway?.x || 0)) * idle;
    const turn = (w.turn * .42 + w.writing * .35 + w.board * (this.boardSide === 'left' ? .22 : -.22)) * this.strength;
    const listen = w.listening * this.strength;
    const think = w.thinking * this.strength;
    rotateInFrame(chest, basis, breath + listen * .035, turn, tilt);
    const shake = Math.sin(age * 8) * .16 * Math.sin(Math.PI * Math.min(1, age / 1.55)) ** 2;
    rotateInFrame(head, basis, -breath * .55 + listen * .045 - think * .055,
      think * .13 + turn * .51 + w.shake * shake * this.strength + tilt * 1.4, think * .06 - tilt * .45);
    const layer = (name, time, weight) => {
      if (weight < .001 || !this.clips[name]) return;
      applyDelta(chest, basis, sample(this.clips[name], 'chest', time, 4), weight);
      applyDelta(head, basis, sample(this.clips[name], 'head', time, 4), weight);
    };
    layer('listening', teacher.clock * .65, listen * .45);
    layer('speaking', this.voiceTime, this.talk * .5);
    layer('clapping', this.step, this.clap * .7);
    if ((state === 'nod' || state === 'encouraging') && age < 1.1)
      layer('nod', age * .72, this.strength * .65);
    if (this.walk > .001 && this.clips.walking) {
      layer('walking', this.step, this.walk);
      for (const node of this.legs) {
        const target = sample(this.clips.walking, node.name, this.step, 4);
        if (target) node.quaternion.slerp(target, this.walk);
      }
      const displacement = sample(this.clips.walking, 'pelvis', this.step);
      if (displacement) body.Hips.position.addScaledVector(displacement, this.walk / this.rig.root.scale.y);
    }
  }

  arm(target, neutral, shoulder, side, length, w, teaching) {
    const sign = side === 'left' ? 1 : -1;
    const free = !teaching.freeSide || teaching.freeSide === side;
    const reach = (x, y, z) => shoulder.clone().addScaledVector(new THREE.Vector3(x, y, z), length);
    if (this.talk && (free || w.both_hands > .01)) {
      const gesture = sample(this.clips.speaking, side, this.voiceTime);
      if (gesture) {
        const accent = .035 * Math.sin(this.voiceTime * 3.7 + sign);
        gesture.y += accent;
        target.lerp(shoulder.clone().addScaledVector(gesture, length), Math.min(1, this.talk) * .78);
      }
    }
    if (w.both_hands > .001) target.lerp(reach(.18 * sign, -.37, .68), w.both_hands * .55);
    if (w.board > .001 && side === this.boardSide) target.lerp(reach(.52 * sign, .09, .67), w.board);
    if (w.writing > .001 && side === 'left') {
      const x = .24 + .12 * Math.sin(this.age * 2.3);
      const y = .04 + .045 * Math.sin(this.age * 14) - .02 * this.age;
      target.lerp(reach(x, y, .8), w.writing);
    }
    if (this.walk) {
      const walk = sample(this.clips.walking, side, this.step);
      if (walk) target.lerp(shoulder.clone().addScaledVector(walk, length), this.walk);
    }
    target.lerp(neutral, 1 - this.strength);
    if (this.clap) {
      const hand = sample(this.clips.clapping, side, this.step);
      if (hand) {
        const palm = shoulder.clone().addScaledVector(hand, length);
        // Source shoulders are narrower. Match the hand opening on the new chest.
        palm.x = sign * (.059 + Math.max(0, .245 + hand.x * sign) * length * this.strength);
        palm.y = shoulder.y + (hand.y + .04 * -sign) * length;
        palm.z = shoulder.z + (hand.z + .07 * sign) * length;
        target.lerp(palm, this.clap);
      }
    }
    return target;
  }
}
