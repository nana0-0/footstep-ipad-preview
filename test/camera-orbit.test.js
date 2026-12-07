import {test} from 'node:test';
import assert from 'node:assert/strict';
import {orbitOffset} from '../camera-orbit.js';
const distance=value=>Math.hypot(value.x,value.y,value.z);
const initial={x:0,y:2,z:-8};
test('right-stick orbit preserves zoom and does not move on neutral input',()=>{
 const moved=orbitOffset(initial,{x:1,y:.3},.1);
 assert.ok(Math.abs(distance(moved)-distance(initial))<1e-10);
 assert.notEqual(moved.x,initial.x);
 assert.deepEqual(orbitOffset(moved,{x:0,y:0},.5),moved);
 assert.deepEqual(orbitOffset(initial,{x:1,y:1},0),initial);
});
test('camera orbit rate is based on elapsed seconds rather than frame count',()=>{
 let stepped={...initial};
 for(let i=0;i<100;i++)stepped=orbitOffset(stepped,{x:.7,y:0},.01);
 const single=orbitOffset(initial,{x:.7,y:0},1);
 for(const key of ['x','y','z'])assert.ok(Math.abs(stepped[key]-single[key])<1e-9);
});
test('vertical orbit is clamped before the ground or overhead singularity',()=>{
 const min=.15,max=Math.PI/2-.03;
 for(const y of [-1,1]) {
  const moved=orbitOffset(initial,{x:0,y},100,{minPolarAngle:min,maxPolarAngle:max});
  const phi=Math.acos(moved.y/distance(moved));
  assert.ok(phi>=min-1e-10&&phi<=max+1e-10);
  assert.ok(moved.y>0);
 }
});
