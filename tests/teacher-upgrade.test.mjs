import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { loadCharacterFixture } from '../scripts/lib/load-character-fixture.mjs';
import { AnimationController, MOTION_PREVIEWS } from '../src/character-engine/AnimationController.js';
import { FaceController } from '../src/character-engine/FaceController.js';
import { QualityBudget, pixelRatio } from '../src/character-engine/teacherQuality.js';
import { readSettings } from '../src/companion/companionState.js';

test('quality starts balanced, limits pixels and adapts only within user preferences', () => {
  assert.equal(readSettings('{}').quality,'balanced');
  assert.equal(readSettings('{"intensity":-1,"quality":"ultra"}').intensity,0);
  assert.equal(pixelRatio('low',400,400,3),1);
  assert.equal(pixelRatio('high',400,400,1),1);
  assert.equal(pixelRatio('high',400,400,3),1.5);
  assert.ok(pixelRatio('high',4000,4000,3)**2 * 16000000 <= 3200001);
  const budget = new QualityBudget();
  budget.configure('balanced',true);
  for(let i=1;i<6000;i+=80) budget.sample(i);
  assert.equal(budget.current,'low');
  for(let i=6000;i<30000;i+=32) budget.sample(i);
  assert.equal(budget.current,'balanced');
  budget.configure('high',false);
  for(let i=1;i<6000;i+=80) budget.sample(i);
  assert.equal(budget.current,'high');
});

test('female previews preserve skin, facial cues, joint rotations and floor contact', async t => {
  const model = await loadCharacterFixture('female');
  const {rig} = model;
  const animation = new AnimationController(rig);
  const face = new FaceController(rig);
  t.after(()=>{face.dispose();animation.dispose();model.dispose();});
  await animation.motion.ready;
  assert.equal(Object.keys(animation.motion.clips).length,6);
  assert.equal(animation.motion.legs.length,6);
  assert.ok(rig.capabilities.visemes && rig.capabilities.blink && rig.capabilities.expressions);
  const soles=[];
  rig.root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh) return;
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
      if(mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld).y < .14) soles.push([mesh,i]);
    }
  });
  assert.ok(soles.length);
  animation.configure({intensity:.8});
  let minGap=Infinity, maxGap=0;
  function step(){
    rig.resetPose();
    animation.update(1/30,animation.elapsed+1/30);
  }
  for(const name of MOTION_PREVIEWS){
    assert.ok(animation.preview(name),name);
    for(let frame=0;frame<54;frame++){
      step();
      for(const bone of rig.restPose.keys()) assert.ok(Math.abs(1-bone.quaternion.length())<.001,name+' '+bone.name);
      if(frame<18) continue;
      if(name==='clapping'){
        const gap=rig.bones.LeftHand.getWorldPosition(new Vector3()).distanceTo(rig.bones.RightHand.getWorldPosition(new Vector3()));
        minGap=Math.min(minGap,gap);
        maxGap=Math.max(maxGap,gap);
      }
      if(name==='walking' || name==='idle'){
        const floor=Math.min(...soles.map(([mesh,i])=>mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld).y));
        assert.ok(Math.abs(floor)<.01,name+' sole height '+floor);
      }
    }
  }
  assert.ok(minGap<.2 && maxGap-minGap>.08);
  animation.preview('explaining');
  animation.boardSide='right';
  animation.speaking=true;
  animation.voiceTime=.3;
  for(let i=0;i<15;i++) step();
  assert.equal(animation.getTeachingSnapshot().pointingSide,'right');
  face.setSpeech({playing:true,energy:.8,visemes:{visemeAA:.8}});
  face.setExpression('happy');
  face.update(.05,1);
  const weight=role=>rig.morphs[role].some(({mesh,index})=>mesh.morphTargetInfluences[index]>0);
  assert.ok(weight('visemeAA') && weight('smileLeft'));
  face.setSpeech({playing:false});
  assert.ok(!weight('visemeAA'));
  animation.speaking=false;
  animation.cancelGestures();
  animation.setState('idle');
  assert.equal(animation.motionState,'RETURNING_TO_IDLE');
  for(let i=0;i<20;i++) step();
  assert.equal(animation.motionState,'IDLE');
});
