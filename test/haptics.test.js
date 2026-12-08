import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {HapticLink} from '../haptics.js';
const run='0123456789abcdef0123456789abcdef';
function fixture() {
  let time=0,tick,options;
  const client=new EventEmitter();client.connected=true;
  const published=[],states=[],errors=[];
  client.publish=(topic,payload,flags,callback)=>{published.push({topic,payload,flags});callback?.();};
  client.subscribe=(_,flags,callback)=>callback(null,[{qos:0}]);
  client.end=()=>{client.connected=false;};
  const link=new HapticLink({createClient:(_,o)=>{options=o;return client;},onState:s=>states.push(s),onError:e=>errors.push(e),now:()=>time,every:fn=>{tick=fn;return 1;},cancel:()=>{},makeRun:()=>run});
  return {link,client,published,states,errors,setTime:t=>time=t,tick:()=>tick(),options:()=>options};
}
const config={endpoint:'wss://example.test/mqtt',username:'test-user',password:'test-password',topic:'footstep'};
function reply(f,sequence=1,retained=false,replyRun=run) {f.client.emit('message','footstep/latency/v1/reply',Buffer.from(`SYNC,${replyRun},${sequence},abcdef0123456789,123456`),{retain:retained});}
test('broker connection alone is not Arduino connection; no queued foot contacts',()=>{
  const f=fixture();f.link.connect(config);f.client.emit('connect');
  assert.equal(f.link.ready,false);assert.equal(f.link.send('LEFT'),false);
  assert.match(f.published[0].payload,/^SYNC,/);
  reply(f,1,true);assert.equal(f.link.ready,false);
  reply(f,1,false,'f'.repeat(32));assert.equal(f.link.ready,false);
  reply(f);assert.equal(f.link.ready,true);
  for(const command of ['START','LEFT','RIGHT','STOP'])assert.equal(f.link.send(command),true);
  assert.deepEqual(f.published.slice(1).map(p=>p.payload),['START','LEFT','RIGHT','STOP']);
  assert.ok(f.published.every(p=>p.flags.qos===0&&!p.flags.retain));
  assert.equal(f.options().queueQoSZero,false);assert.equal(f.options().reconnectPeriod,0);
  assert.deepEqual(f.options().will,{topic:'footstep',payload:'STOP',qos:0,retain:false});
});
test('lost device heartbeat stops and disconnects without replay',()=>{
  const f=fixture();f.link.connect(config);f.client.emit('connect');reply(f);
  f.setTime(9000);f.tick();
  assert.equal(f.link.ready,false);assert.equal(f.client.connected,false);
  assert.equal(f.published.at(-1).payload,'STOP');assert.equal(f.errors.length,1);
  assert.equal(f.link.send('RIGHT'),false);
});
test('disconnect cancels late replies and invalid secure endpoints are rejected',()=>{
  const f=fixture();assert.throws(()=>f.link.connect({...config,endpoint:'ws://example.test/mqtt'}),/wss/);
  f.link.connect(config);f.client.emit('connect');f.link.disconnect();reply(f);
  assert.equal(f.link.ready,false);assert.equal(f.states.at(-1),'disconnected');
});
test('default heartbeat timers retain the browser global receiver for setup and cleanup',()=>{
  const originalEvery=globalThis.setInterval,originalCancel=globalThis.clearInterval;
  let started=0,cancelled=0;
  globalThis.setInterval=function(callback,delay){
    assert.equal(this,globalThis,'browser timers must be called with the global receiver');
    assert.equal(delay,2500);assert.equal(typeof callback,'function');started++;return 37;
  };
  globalThis.clearInterval=function(timer){
    assert.equal(this,globalThis,'browser timer cleanup must use the global receiver');
    assert.equal(timer,37);cancelled++;
  };
  try {
    const f=fixture();
    const link=new HapticLink({createClient:()=>f.client,makeRun:()=>run,now:()=>0});
    link.connect(config);f.client.emit('connect');
    assert.equal(started,1);
    link.disconnect();assert.equal(cancelled,1);
  } finally {globalThis.setInterval=originalEvery;globalThis.clearInterval=originalCancel;}
});
test('late publish error from a previous session cannot disconnect the new session',()=>{
  const f=fixture();let callback;
  f.link.connect(config);f.client.emit('connect');reply(f);
  f.client.publish=(_topic,_payload,_flags,done)=>{callback=done;};
  f.link.send('LEFT');const staleCallback=callback;
  f.link.disconnect();
  const next=new EventEmitter();next.connected=true;next.end=()=>{};
  next.publish=()=>{};next.subscribe=()=>{};
  f.link.createClient=()=>next;
  f.link.connect(config);
  staleCallback(Error('old publish failed'));
  assert.equal(f.link.client,next);assert.equal(f.errors.length,0);
});
