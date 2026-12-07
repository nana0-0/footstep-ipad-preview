import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodeGamepad,GamepadInput} from '../controller.js';
const pad = (axes=[0,0],buttons=[])=>({index:0,connected:true,axes,buttons});
test('left stick handles dead zone, analog diagonal movement and D-pad',()=>{
  assert.equal(decodeGamepad(pad([.1,-.1])).motion,null);
  const forward = decodeGamepad(pad([.5,-1]));
  assert.equal(forward.motion,'forward'); assert.equal(forward.moveZ,1); assert.ok(forward.turn>0);
  assert.equal(decodeGamepad(pad([-1,0])).motion,'left');
  assert.equal(decodeGamepad(pad([0,1])).motion,'backward');
  const buttons=Array.from({length:16},()=>({pressed:false})); buttons[15].pressed=true;
  assert.equal(decodeGamepad(pad([0,0],buttons)).motion,'right');
});
test('controller must return to neutral before moving after connect, stop or focus loss',()=>{
  let current=pad([0,-1]),moves=0,stops=0;
  const input=new GamepadInput({getPads:()=>[current],onMove:()=>moves++,onStop:()=>stops++,onStatus:()=>{}});
  input.poll();assert.equal(moves,0);
  current.axes=[0,0];input.poll();current.axes=[0,-1];input.poll();assert.equal(moves,1);
  input.suspend();input.poll();assert.equal(moves,1);
  current.axes=[0,0];input.poll();current.axes=[0,-1];input.poll();assert.equal(moves,2);
  input.poll(false);assert.equal(stops,1);input.poll();assert.equal(moves,2);
});
test('releasing stick and unplugging stop input; B stops without auto restart',()=>{
  let current=pad(),moves=0,stops=0;
  const input=new GamepadInput({getPads:()=>current?[current]:[],onMove:()=>moves++,onStop:()=>stops++,onStatus:()=>{}});
  input.poll();current.axes=[0,-1];input.poll();current.axes=[0,0];input.poll();assert.equal(stops,1);
  current.axes=[0,-1];input.poll();current=null;input.poll();assert.equal(stops,2);
  current=pad();input.poll();current.axes=[0,-1];input.poll();
  current.buttons=[{pressed:false},{pressed:true}];input.poll();assert.equal(stops,3);
  current.buttons=[];input.poll();assert.equal(moves,3);
});
