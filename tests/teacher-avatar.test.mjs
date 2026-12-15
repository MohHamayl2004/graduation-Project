import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CharacterManager } from '../src/character-engine/CharacterManager.js';
import { AVATARS } from '../src/character-engine/avatars.js';
import { FaceController } from '../src/character-engine/FaceController.js';
import { AnimationController } from '../src/character-engine/AnimationController.js';
import { TutorIntegration } from '../src/character-engine/TutorIntegration.js';

test('teacher GLB follows tutor playback, gestures and timed mouth cues', async t => {
  // Node has no bitmap decoder. Keep the actual geometry, skeleton and animations.
  const loader = new GLTFLoader();
  loader.register(() => ({ name: 'skipImages', loadTexture: () => Promise.resolve(null) }));
  const manager = new CharacterManager({ loadAsset: async avatar => {
    const bytes = await readFile(new URL(avatar.url));
    return loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  } });
  const { rig, scene, animations } = await manager.load(AVATARS.teacher);
  const animation = new AnimationController(rig, { root: scene, clips: animations });
  const face = new FaceController(rig);
  const bridge = new TutorIntegration({ getControllers: () => ({ animation, face }) });
  t.after(() => { bridge.dispose(); animation.dispose(); face.dispose(); manager.dispose(); });
  const step = expected => {
    animation.update(.05, 1);
    face.update(.05, 1);
    assert.equal(animation.activeAction.getClip().name, expected);
  };
  step('Idle');
  bridge.setListening(true);
  step('Listen');
  bridge.setListening(false);
  const audio = Object.assign(new EventTarget(), { currentTime: .1, pause() {} });
  bridge.attachAudio(audio, { cues: [{ start: 0, end: .5, visemes: { visemeAA: .8 } }] });
  audio.dispatchEvent(new Event('playing'));
  step('Explain');
  const mouths = rig.morphs.visemeAA;
  assert.ok(mouths.length >= 2);
  for (const { mesh, index } of mouths) assert.ok(mesh.morphTargetInfluences[index] > 0);
  animation.playGesture('point');
  step('Point');
  audio.dispatchEvent(new Event('pause'));
  step('Idle');
  for (const { mesh, index } of mouths) assert.equal(mesh.morphTargetInfluences[index], 0);
  animation.playGesture('encourage');
  step('Encourage');
});
