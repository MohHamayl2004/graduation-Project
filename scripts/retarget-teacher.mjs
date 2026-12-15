// Offline Mesh2Motion -> NIPRAS Bip01. Run from the repo root. No DCC or network required.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadCharacterFixture } from './lib/load-character-fixture.mjs';
import { alignWorldDirection } from '../src/character-engine/motionMath.js';

const source = process.argv[2] || '.local/teacher-sources';
const destination = 'src/character-engine/motion';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const target = await loadCharacterFixture('female');
const position = node => node.getWorldPosition(new THREE.Vector3());
const rotation = node => node.getWorldQuaternion(new THREE.Quaternion());
const bone = name => target.root.getObjectByName(name);
const footMeshes = [];
target.root.traverse(node => {
  if (!node.isSkinnedMesh) return;
  const indices = [];
  for (let i = 0; i < node.geometry.attributes.position.count; i++) {
    if (node.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(node.matrixWorld).y < .14) indices.push(i);
  }
  footMeshes.push({ node, indices });
});
function floorHeight() {
  let min = Infinity;
  const point = new THREE.Vector3();
  for (const { node, indices } of footMeshes) {
    node.skeleton.update();
    for (const i of indices) min = Math.min(min, node.getVertexPosition(i, point).applyMatrix4(node.matrixWorld).y);
  }
  if (!Number.isFinite(min)) throw Error('No foot vertices');
  return min;
}
const floor = floorHeight();
async function load(name) {
  const bytes = await readFile(source + '/' + name + '.glb');
  const { scene, animations: [clip] } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const mixer = new THREE.AnimationMixer(scene);
  const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.setTime(0);
  return { duration: clip.duration, mixer, node: name => scene.getObjectByName(name) };
}
const { node: rest } = await load('rest-pose');
const armLength = position(rest('upperarm_l')).distanceTo(position(rest('lowerarm_l')))
  + position(rest('lowerarm_l')).distanceTo(position(rest('hand_l')));
const legScale = position(bone('Bip01_L_Thigh')).distanceTo(position(bone('Bip01_L_Foot')))
  / position(rest('thigh_l')).distanceTo(position(rest('foot_l')));
const names = {
  relaxed: 'idle-subtle', listening: 'idle-listening', speaking: 'idle-talking',
  nod: 'head-nod', clapping: 'clapping', walking: 'walk-relaxed',
};
const clips = {};
for (const [name, filename] of Object.entries(names)) {
  const { duration, mixer, node } = await load(filename);
  const tracks = {};
  const frames = Math.round(duration * (name === 'relaxed' || name === 'listening' ? 12 : 24));
  const initialChest = rotation(node('spine_03')).invert();
  const initialHead = rotation(node('head')).invert();
  const initialPelvis = position(node('pelvis'));
  function key(id, values) {
    if (!values.every(Number.isFinite)) throw Error('Invalid ' + id);
    (tracks[id] ||= []).push(...values.map(v => Math.round(v * 10000) / 10000));
  }
  for (let i = 0; i <= frames; i++) {
    mixer.setTime(duration * i / frames);
    // Both assets face +Z. Relative world rotations remove the different bone
    // axes and static source stance. Head is residual after the chest delta.
    const chest = rotation(node('spine_03')).multiply(initialChest);
    const head = rotation(node('head')).multiply(initialHead).multiply(chest.clone().invert());
    key('chest', chest.toArray());
    key('head', head.toArray());
    if (name === 'relaxed') {
      // The subtle idle is a weight shift. Apply it above the hips to plant both feet.
      const sway = position(node('pelvis')).sub(initialPelvis).divideScalar(armLength);
      key('sway', sway.toArray());
    }
    if (name === 'walking') target.rig.resetPose();
    for (const side of ['l', 'r']) {
      if (['speaking', 'clapping', 'walking'].includes(name)) {
        // Transfer end effectors, never T-pose arm rotations onto the A-pose.
        const wrist = position(node('hand_' + side)).sub(position(node('upperarm_' + side))).divideScalar(armLength);
        key(side === 'l' ? 'left' : 'right', wrist.toArray());
      }
      if (name !== 'walking') continue;
      const sourceChain = ['thigh', 'calf', 'foot', 'ball'].map(s => node(s + '_' + side));
      const chain = ['Thigh', 'Calf', 'Foot', 'Toe0'].map(s => bone('Bip01_' + side.toUpperCase() + '_' + s));
      for (let j = 0; j < 3; j++) {
        alignWorldDirection(chain[j], chain[j+1], position(sourceChain[j+1]).sub(position(sourceChain[j])));
        key(chain[j].name, chain[j].quaternion.toArray());
      }
    }
    if (name === 'walking') {
      // Retain lateral weight transfer and solve height from the skinned soles.
      // Forward travel belongs to the classroom, never the floating widget.
      const delta = position(node('pelvis')).sub(position(rest('pelvis'))).multiplyScalar(legScale);
      key('pelvis', [delta.x, floor - floorHeight(), 0]);
    }
  }
  for (const [id, values] of Object.entries(tracks)) {
    const width = values.length / (frames + 1);
    if (width === 4 && values.every((v, i) => Math.abs(v - Number(i % 4 === 3)) < .0005)) delete tracks[id];
  }
  clips[name] = { duration: Math.round(duration * 10000) / 10000, frames, tracks };
}
target.dispose();
await mkdir(destination, { recursive: true });
const body = '// Generated by scripts/retarget-teacher.mjs from CC0 motion.\nexport default ' + JSON.stringify(clips) + ';';
await writeFile(destination + '/teacher.js', body + '\n');
console.log('Retargeted', Object.keys(clips), body.length + 1, 'bytes');
