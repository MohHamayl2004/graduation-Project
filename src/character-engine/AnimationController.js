import * as THREE from 'three';
import { damping, vector } from './motionMath.js';
import { TeacherMotion, MOTION_PREVIEWS } from './TeacherMotion.js';
export { MOTION_PREVIEWS };
import { getBodyFrame, solveSafeArm, enforceArmSafety } from './ArmConstraints.js';
import { TeachingGestureState } from './TeachingGestureState.js';
import { greetingEnvelope, gestureTarget } from './TeachingPoses.js';
import { gestureState, normalizeGesture } from './gestureContract.js';

export const CHARACTER_STATES = ['idle', 'listening', 'thinking', 'speaking', 'explaining', 'celebrating', 'greeting', 'talking_left_hand', 'talking_right_hand', 'switching_hands', 'pointing', 'encouraging', 'relaxed', 'both_hands', 'clapping', 'walking', 'board', 'turn', 'writing', 'shake', 'nod'];
const baseState = state => ({ greeting:'idle', talking_left_hand:'speaking', talking_right_hand:'speaking', switching_hands:'speaking', pointing:'explaining', encouraging:'idle' }[state] || state);
export class AnimationController {
  constructor(rig, { clips = [], root = rig.root } = {}) {
    this.rig = rig; this.state = 'idle'; this.weights = Object.fromEntries(CHARACTER_STATES.map(s => [s, s === 'idle' ? 1 : 0]));
    this.elapsed = 0; this.lastGesture = null; this.nextGesture = 5; this.gestureIndex = 0;
    this.mixer = clips.length ? new THREE.AnimationMixer(root) : null;
    this.actions = Object.fromEntries(clips.map(clip => [clip.name, this.mixer.clipAction(clip)]));
    this.armPose = new Map();
    this.teacher = new TeachingGestureState();
    this.motion = new TeacherMotion(rig);
    this.state = null; this.setState('idle');
  }
  configure(options) { this.motion.configure(options); }
  preview(name) {
    if (!MOTION_PREVIEWS.includes(name)) return false;
    this.cancelGestures();
    this.lastGesture = null;
    this.setState('idle');
    this.stateStart = this.teacher.clock;
    if (name.startsWith('point_')) return this.playGesture('point', {side: name.slice(6), duration: 2.4});
    if (name === 'wave') return this.greet({force:true});
    this.setState(name);
    this.previewUntil = this.teacher.clock + ({nod:1.15, shake:1.6, turn:2.2}[name] || 5);
    return true;
  }
  get motionState() {
    if (this.teacher.greetingStart != null) return 'ENCOURAGING';
    if (this.gesture?.name === 'point') return 'POINTING';
    if (this.state === 'idle' && this.speaking) return 'SPEAKING';
    if (this.state === 'idle' && this.teacher.clock < this.returnUntil) return 'RETURNING_TO_IDLE';
    if (this.weights.board > .5) return 'POINTING';
    return ({relaxed:'IDLE', board:'POINTING', writing:'EXPLAINING', both_hands:'EXPLAINING',
      clapping:'CELEBRATING', nod:'ENCOURAGING', shake:'THINKING', turn:'POINTING',
      greeting:'ENCOURAGING', encouraging:'ENCOURAGING', pointing:'POINTING'})[this.state] || baseState(this.state).toUpperCase();
  }
  playClip(clip) {
    if (!clip?.tracks?.length) return false;
    this.mixer ||= new THREE.AnimationMixer(this.rig.root);
    this.activeAction?.fadeOut(.2);
    const action = this.mixer.clipAction(clip); action.reset().setLoop(THREE.LoopOnce, 1).fadeIn(.15).play();
    this.activeAction = action;
    const finished = event => { if (event.action === action) { if (this.activeAction === action) this.activeAction = null; this.mixer.removeEventListener('finished', finished); } };
    this.mixer.addEventListener('finished', finished); return true;
  }
  selectGesture(gesture) {
    const selected = normalizeGesture({ gesture }).gesture;
    const restingSide = this.teacher.getSnapshot().restingSide || 'left';
    this.cancelGestures();
    const state = gestureState(selected);
    if (['speaking','explaining','pointing','talking_left_hand','talking_right_hand','switching_hands'].includes(state)) this.teacher.setSpeaking(true);
    if (selected === 'SWITCHING_HANDS') this.teacher.setPocket(restingSide);
    this.setState(state);
    if (selected === 'CELEBRATING') this.contextualEnd = this.teacher.clock + 2.4;
    // Explicit hand choice seeds the scheduler, then returns ownership to it.
    if (['TALKING_LEFT','TALKING_RIGHT','SWITCHING_HANDS'].includes(selected)) this.teacher.manual = false;
    return selected;
  }
  setState(state) {
    if (!CHARACTER_STATES.includes(state) || state === this.state) return;
    const previous = this.state;
    this.stateStart = this.teacher.clock;
    if (state === 'idle' && previous) this.returnUntil = this.stateStart + .46;
    const previousFreeSide = this.teacher.getSnapshot().freeSide || 'right';
    this.state = state;
    if (state === 'greeting') { this.greetingReturn = previous === 'greeting' ? 'idle' : previous || 'idle'; this.teacher.greet({force:true}); }
    else if (state === 'talking_left_hand') this.teacher.setPocket('right');
    else if (state === 'talking_right_hand') this.teacher.setPocket('left');
    else if (state === 'switching_hands') this.teacher.switchHands();
    else if (!['speaking','explaining','pointing'].includes(state)) this.teacher.returnToIdle();
    if (state === 'encouraging') { this.actionReturn = previous === 'encouraging' ? 'idle' : previous || 'idle'; this.gesture = null; this.playGesture('encourage',{side:previousFreeSide,duration:2}); }
    if (this.rig.calibration.upperBody) return;
    const clip = this.rig.calibration.clips?.[state], action = this.actions[clip];
    if (this.activeAction !== action) {
      this.activeAction?.fadeOut(.35); action?.reset().fadeIn(.35).play(); this.activeAction = action;
    }
  }
  playGesture(name, { side = 'right', duration = 1.8, automatic = false } = {}) {
    if (['greeting','salute'].includes(name)) return this.greet({force:true});
    if (!['point', 'explain', 'emphasis', 'encourage'].includes(name)) return false;
    const key = `${name}:${side}`;
    if (this.gesture || (this.lastGesture?.key === key && this.teacher.clock - this.lastGesture.time < 3)) return false;
    this.gesture = { name, side, automatic, start: this.teacher.clock, duration: THREE.MathUtils.clamp(duration, .6, 4) };
    this.lastGesture = { key, time: this.teacher.clock }; return true;
  }
  greet(options) { return this.rig.capabilities.head && this.rig.capabilities.rightArm ? this.teacher.greet(options) : false; }
  restHand(side) { this.gesture = null; return this.teacher.setPocket(side); }
  switchHands() { this.gesture = null; return this.teacher.switchHands(); }
  getTeachingSnapshot() {
    const state = { ...this.teacher.getSnapshot(), reducedMotion: Boolean(this.reducedMotion) };
    const pointingSide = this.weights.board > .5 ? this.motion.boardSide
      : this.gesture?.name === 'point' ? this.gesture.side
      : this.state === 'pointing' ? state.freeSide || 'right' : this.state === 'writing' ? 'left' : null;
    return { ...state, motionState:this.motionState,
      greetingWeight: state.greetingElapsed === null || this.reducedMotion ? 0 : greetingEnvelope(state.greetingElapsed) * this.motion.intensity,
      pointingSide, gestureName:this.gesture?.name || null, pocketInsertionSupported:false };
  }
  cancelGestures() { this.previewUntil = Infinity; this.gesture = null; this.contextualEnd = null; this.teacher.returnToIdle(); this.nextGesture = this.teacher.clock + 5; }
  update(delta, elapsed) {
    this.elapsed = Number.isFinite(elapsed) ? elapsed : this.elapsed + Math.max(0, delta || 0);
    const alpha = damping(8, delta);
    if (this.teacher.clock >= this.previewUntil) { this.cancelGestures(); this.setState('idle'); }
    const cueBoard = this.speaking && this.boardSide && this.voiceTime < 2.4 &&
      ['explaining','pointing'].includes(this.state);
    if (cueBoard) this.motion.boardSide = this.boardSide;
    else if (this.weights.board < .01) this.motion.boardSide = 'left';
    const activeState = cueBoard ? 'board' : this.speaking && this.state === 'idle' ? 'speaking' : baseState(this.state);
    for (const state of CHARACTER_STATES) this.weights[state] += ((state === activeState ? 1 : 0) - this.weights[state]) * alpha;
    this.teacher.setSpeaking(['speaking','explaining','board'].includes(activeState));
    this.teacher.update(delta, {reducedMotion:this.reducedMotion,busy:Boolean(this.gesture)});
    if (this.contextualEnd !== null && this.contextualEnd !== undefined && this.teacher.clock >= this.contextualEnd) { this.contextualEnd = null; this.setState('speaking'); }
    if (this.state === 'greeting' && this.teacher.getSnapshot().greetingElapsed === null) this.setState(this.greetingReturn || 'idle');
    if (this.rig.calibration.upperBody) {
      const clips = this.rig.calibration.clips;
      const gesture = this.gesture?.name;
      const name = gesture === 'point' ? clips.pointing
        : gesture === 'encourage' || this.teacher.getSnapshot().greetingElapsed != null ? clips.encouraging
        : gesture || (this.speaking && this.state === 'idle') ? clips.explaining : clips[this.state];
      const action = this.actions[name];
      if (this.reducedMotion) {
        this.mixer?.stopAllAction();
        this.activeAction = null;
        this.rig.resetPose();
        return;
      }
      if (action && action !== this.activeAction) {
        this.activeAction?.fadeOut(.2);
        action.reset().fadeIn(.2).play();
        this.activeAction = action;
      }
      this.mixer?.update(delta);
      if (this.gesture && action && action.time >= action.getClip().duration - .2) {
        this.gesture = null;
        if (this.state === 'encouraging') this.setState(this.actionReturn || 'idle');
      }
      return;
    }
    const teaching = this.getTeachingSnapshot();
    this.mixer?.update(Math.max(0, Math.min(delta || 0, .1)));
    if (this.clipMaskAction !== this.activeAction) {
      this.clipMaskAction = this.activeAction;
      this.clipBones = new Set((this.activeAction?.getClip().tracks || []).map(track => {
        const binding = THREE.PropertyBinding.parseTrackName(track.name);
        return binding.objectName === 'bones' ? binding.objectIndex : binding.nodeName;
      }));
    }
    const time = this.reducedMotion || (!this.motion.naturalIdle && this.state === 'idle' && !this.speaking && !this.gesture) ? 0 : this.elapsed;
    const w = this.weights;
    const bodyFrame = getBodyFrame(this.rig);
    this.motion.update(this, delta, bodyFrame.quaternion);
    if (!this.reducedMotion && !this.gesture && !teaching.switching && !teaching.greetingWeight && this.teacher.clock >= this.nextGesture && (w.speaking + w.explaining > .6)) {
      this.playGesture(this.gestureIndex % 2 ? 'emphasis' : 'explain', { side: teaching.freeSide || 'right', automatic:true });
      this.gestureIndex++; this.nextGesture = this.teacher.clock + 5.5 + Math.random() * 3;
    }
    let envelope = 0;
    if (this.gesture) {
      const progress = (this.teacher.clock - this.gesture.start) / this.gesture.duration;
      if (progress >= 1) { this.gesture = null; if (this.state === 'encouraging') this.setState(this.actionReturn || 'idle'); }
      else envelope = Math.sin(Math.max(0, progress) * Math.PI) ** 2;
    }
    for (const side of ['left', 'right']) {
      if (!this.rig.capabilities[`${side}Arm`]) continue;
      const role = side === 'left' ? 'Left' : 'Right', sign = side === 'left' ? 1 : -1;
      const frame = getBodyFrame(this.rig), b = this.rig.bones;
      const upper = b[`${role}UpperArm`], lower = b[`${role}LowerArm`], hand = b[`${role}Hand`];
      const position = bone => bone.getWorldPosition(new THREE.Vector3());
      const shoulder = position(upper), first = shoulder.distanceTo(position(lower)), second = position(lower).distanceTo(position(hand)), length = first + second;
      const base = vector(this.rig.calibration.armDirections[side]).normalize().multiplyScalar(first)
        .add(vector(this.rig.calibration.forearmDirections?.[side] || [sign * .16, -.92, .34]).normalize().multiplyScalar(second));
      const neutral = frame.toBody(shoulder.clone().add(frame.direction(base)));
      const speech = teaching.switching ? 0 : w.speaking + w.explaining;
      const wave = this.reducedMotion ? 0 : Math.sin(time * 1.15 + (side === 'left' ? 0 : 1.8));
      base.z += length * (speech * (.19 + wave * .035) + w.explaining * .12);
      base.y += length * (speech * (.15 + wave * .035) + w.explaining * .1);
      base.x += sign * length * (speech * .025 + (this.reducedMotion ? 0 : Math.sin(time * .7) * .006));
      if (side === 'right') { base.z += length * w.thinking * .15; base.y += length * w.thinking * .12; }
      base.y += length * w.celebrating * .4; base.z += length * w.celebrating * .3;
      const landmarks = { shoulder:frame.toBody(shoulder).toArray(), head:frame.toBody(position(b.Head || b.Neck || upper)).toArray(), hips:frame.toBody(position(b.Hips || b.Spine || upper)).toArray(), armLength:length, halfWidth:frame.halfWidth };
      let targetBody = frame.toBody(shoulder.clone().add(frame.direction(base)));
      const free = !teaching.freeSide || teaching.freeSide === side;
      if (free && speech > .001) targetBody.lerp(vector(gestureTarget('explain',side,landmarks,time,this.reducedMotion)), speech * .85);
      const active = this.gesture && (this.gesture.side === side || (this.gesture.name === 'explain' && free));
      const restWeight = teaching.pocketWeights[side] * (active ? 1-envelope : 1);
      if (restWeight > .001) targetBody.lerp(vector(gestureTarget('pocket',side,landmarks,time,this.reducedMotion)),restWeight);
      if (active && (!teaching.switching || !this.gesture.automatic)) {
        const pose = this.gesture.name === 'point' ? 'point' : this.gesture.name === 'encourage' ? 'encourage' : 'explain';
        targetBody.lerp(vector(gestureTarget(pose,side,landmarks,time,this.reducedMotion)),envelope * (this.gesture.name === 'emphasis' ? .25 : .85));
      }
      if (this.state === 'pointing' && side === (teaching.freeSide || 'right')) targetBody.copy(vector(gestureTarget('point',side,landmarks,time,this.reducedMotion)));
      if (side === 'right' && teaching.greetingWeight) {
        targetBody.lerp(vector(gestureTarget('greeting',side,landmarks,time,this.reducedMotion)),teaching.greetingWeight);
      }
      if (this.gesture?.name === 'point' && active) {
        targetBody.x += sign * .47 * length * envelope;
      }
      this.motion.arm(targetBody, neutral, frame.toBody(shoulder), side, length, w, teaching);
      // Smooth in body coordinates so a root transform cannot leave stale
      // world-space target positions behind.
      const previous = this.armPose.get(side) || neutral.clone();
      previous.lerp(targetBody, damping(14, delta)); this.armPose.set(side, previous);
      const pole = this.motion.clap > .1
        ? shoulder.clone().add(frame.direction(new THREE.Vector3(sign * .45, -1, -.2)))
        : side === 'right' && teaching.greetingWeight > .001
        ? shoulder.clone().add(frame.direction(vector(this.rig.calibration.elbowPoles?.right || [-.35,-.2,-.9]).lerp(new THREE.Vector3(-1,-.45,.35),teaching.greetingWeight))) : undefined;
      solveSafeArm(this.rig, side, frame.toWorld(previous), { weight: this.activeAction && this.clipBones.has(upper.name) ? .2 : 1, pole });
      enforceArmSafety(this.rig, side);
    }
    this.rig.root.updateMatrixWorld(true);
  }
  dispose() { this.mixer?.stopAllAction(); if (this.mixer) this.mixer.uncacheRoot(this.rig.root); this.gesture = null; this.armPose.clear(); }
}
