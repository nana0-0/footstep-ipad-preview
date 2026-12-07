import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AnimationClip,QuaternionKeyframeTrack,Quaternion,Vector3} from '../vendor/three/build/three.module.js';
import {prepareTurnClip,resolveLocomotion} from '../locomotion.js';
function hipsClip(sex,motion) {
  const file=readFileSync(new URL(`../models/${sex}.glb`,import.meta.url));
  const jsonLength=file.readUInt32LE(12);
  const gltf=JSON.parse(file.subarray(20,20+jsonLength));
  const binaryStart=20+jsonLength+8;
  const animation=gltf.animations.find(animation=>animation.name===motion);
  const channel=animation.channels.find(channel=>gltf.nodes[channel.target.node].name==='mixamorigHips'&&channel.target.path==='rotation');
  const sampler=animation.samplers[channel.sampler];
  const floats=index=>{
    const accessor=gltf.accessors[index],view=gltf.bufferViews[accessor.bufferView];
    const width=accessor.type==='VEC4'?4:1;
    assert.equal(accessor.componentType,5126);
    const result=new Float32Array(accessor.count*width);
    for(let i=0;i<accessor.count;i++)for(let j=0;j<width;j++)result[i*width+j]=file.readFloatLE(binaryStart+(view.byteOffset||0)+(accessor.byteOffset||0)+i*(view.byteStride||width*4)+j*4);
    return result;
  };
  const times=floats(sampler.input),values=floats(sampler.output);
  return new AnimationClip(motion,times.at(-1),[new QuaternionKeyframeTrack('mixamorigHips.quaternion',times,values)]);
}
function endpoints(clip) {
  const values=clip.tracks[0].values;
  return [new Quaternion().fromArray(values).normalize(),new Quaternion().fromArray(values,values.length-4).normalize()];
}
for(const sex of ['men','women'])for(const motion of ['left','right'])test(`${sex} ${motion}: actual GLB root turn loops without a yaw snap`,()=>{
  const source=hipsClip(sex,motion),original=source.tracks[0].values.slice();
  const [rawFirst,rawLast]=endpoints(source);
  assert.ok(rawFirst.angleTo(rawLast)>2,'source contains more than 120 degrees of baked turn');
  const prepared=prepareTurnClip(source);
  const [first,last]=endpoints(prepared);
  assert.ok(first.angleTo(last)<.01,'root orientation matches across loop boundary');
  assert.deepEqual(source.tracks[0].values,original,'source asset is not mutated');
  const initialForward = new Vector3(0,0,1).applyQuaternion(first);
  const initialHeading = Math.atan2(initialForward.x,initialForward.z);
  for(let i=0;i<prepared.tracks[0].values.length;i+=4){
    const q=new Quaternion().fromArray(prepared.tracks[0].values,i);
    assert.ok(Math.abs(q.length()-1)<1e-6);
    const direction=new Vector3(0,0,1).applyQuaternion(q);
    assert.ok(Math.abs(Math.atan2(direction.x,direction.z)-initialHeading)<1e-5,'baked root turn is not added to controlled rotation');
    const originalTilt = new Vector3(0,1,0).applyQuaternion(new Quaternion().fromArray(original,i)).y;
    const correctedTilt = new Vector3(0,1,0).applyQuaternion(q).y;
    assert.ok(Math.abs(originalTilt-correctedTilt)<1e-5,'hip tilt is preserved');
  }
});
test('walking clip keeps original animation values',()=>{
 const source=hipsClip('men','forward');const prepared=prepareTurnClip(source);
 assert.deepEqual(prepared.tracks[0].values,source.tracks[0].values);
});
test('diagonal stick jitter preserves motion until the other axis is clearly stronger',()=>{
 assert.equal(resolveLocomotion(.55,.6,'forward'),'forward');
 assert.equal(resolveLocomotion(.55,.8,'forward'),'right');
 assert.equal(resolveLocomotion(.62,.6,'right'),'right');
 assert.equal(resolveLocomotion(.9,.6,'right'),'forward');
 assert.equal(resolveLocomotion(0,-1,'right'),'left');
 assert.equal(resolveLocomotion(0,0,'left'),null);
});
