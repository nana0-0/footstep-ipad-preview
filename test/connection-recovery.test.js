import test from 'node:test';
import assert from 'node:assert/strict';
import {ConnectionRecovery} from '../connection-recovery.js';
function fixture(connectError=false){
  let sequence=0,connects=0,disconnects=0;
  const timers=new Map(),delays=[];
  const recovery=new ConnectionRecovery({
    connect:()=>{connects++;if(connectError)throw Error('offline');},
    disconnect:()=>disconnects++,onRetry:ms=>delays.push(ms),
    later:(fn,ms)=>{timers.set(++sequence,{fn,ms});return sequence;},cancel:id=>timers.delete(id)
  });
  return {recovery,timers,delays,counts:()=>({connects,disconnects}),fire:()=>{assert.equal(timers.size,1);const [id,timer]=timers.entries().next().value;timers.delete(id);timer.fn();}};
}
test('recovery backs off, caps retries, and resets after a fresh device connection',()=>{
  const f=fixture();f.recovery.start();
  assert.deepEqual(f.counts(),{connects:1,disconnects:0});
  for(let i=0;i<7;i++){f.recovery.failed();f.fire();}
  assert.deepEqual(f.delays,[2000,4000,8000,16000,30000,30000,30000]);
  f.recovery.connected();assert.equal(f.timers.size,0);
  f.recovery.failed();assert.equal(f.delays.at(-1),2000);
});
test('manual stop cancels retry and ignores late connection events',()=>{
  const f=fixture();f.recovery.start();f.recovery.failed();f.recovery.stop();
  f.recovery.failed();f.recovery.connected();f.recovery.retryNow();
  assert.equal(f.timers.size,0);assert.equal(f.counts().connects,1);
});
test('stalled connection and thrown connection errors retry with one timer only',()=>{
  const f=fixture();f.recovery.start();f.fire();
  assert.equal(f.counts().disconnects,1);assert.deepEqual(f.delays,[2000]);
  f.fire();assert.equal(f.counts().connects,2);assert.equal(f.timers.size,1);
  const throwing=fixture(true);throwing.recovery.start();
  assert.equal(throwing.counts().disconnects,1);assert.deepEqual(throwing.delays,[2000]);
  assert.equal(throwing.timers.size,1);
});
test('network recovery cancels a pending retry and makes a single fresh attempt',()=>{
  const f=fixture();f.recovery.start();f.recovery.failed();f.recovery.retryNow();
  assert.deepEqual(f.counts(),{connects:2,disconnects:1});assert.equal(f.timers.size,1);
  f.recovery.connected();assert.equal(f.timers.size,0);
});
