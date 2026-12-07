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
test('right stick uses axes 2/3 with dead zone independently of movement',()=>{
  const neutral=decodeGamepad(pad([0,0,.1,-.1]));
  assert.equal(neutral.lookX,0);assert.equal(neutral.lookY,0);
  const look=decodeGamepad(pad([0,0,1,-.6]));
  assert.equal(look.motion,null);assert.equal(look.lookX,1);assert.ok(look.lookY<0);
  const missing=decodeGamepad(pad([0,0]));assert.equal(missing.lookX,0);assert.equal(missing.lookY,0);
});
test('camera can orbit while idle and while walking, and left release keeps camera input',()=>{
  let current=pad([0,0,0,0]),look,moves=0;
  const reasons=[];
  const input=new GamepadInput({getPads:()=>[current],onMove:()=>moves++,onStop:reason=>reasons.push(reason),onStatus:()=>{},onLook:value=>look=value});
  input.poll();current.axes=[0,0,1,0];input.poll();
  assert.equal(moves,0);assert.equal(look.x,1);
  current.axes=[0,-1,1,0];input.poll();assert.equal(moves,1);assert.equal(look.x,1);
  current.axes=[0,0,1,0];input.poll();assert.deepEqual(reasons,['release']);assert.equal(look.x,1);
  current.axes=[0,0,0,0];input.poll();assert.deepEqual(look,{x:0,y:0});
});
test('camera input clears on focus loss, stop button and unplug; neutral is required to resume',()=>{
  let current=pad([0,0,1,0]),look;
  const input=new GamepadInput({getPads:()=>current?[current]:[],onMove:()=>{},onStop:()=>{},onStatus:()=>{},onLook:value=>look=value});
  input.poll();assert.equal(look.x,0);
  current.axes[2]=0;input.poll();current.axes[2]=1;input.poll();assert.equal(look.x,1);
  input.poll(false);assert.equal(look.x,0);input.poll();assert.equal(look.x,0);
  current.axes[2]=0;input.poll();current.axes[2]=1;input.poll();assert.equal(look.x,1);
  current.buttons=[{pressed:false},{pressed:true}];input.poll();assert.equal(look.x,0);
  current.buttons=[];input.poll();assert.equal(look.x,0);
  current.axes[2]=0;input.poll();current.axes[2]=1;input.poll();current=null;input.poll();assert.equal(look.x,0);
});
