import test from 'node:test';
import assert from 'node:assert/strict';
import {PROFILE_STORAGE_KEY,normalizeConnectionProfile,loadConnectionProfile,saveConnectionProfile,forgetConnectionProfile} from '../connection-profile.js';
const profile={endpoint:'wss://example.test/mqtt',username:'test-user',password:' test-password ',topic:'footstep'};
function storage(){const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};}
test('saved connection restores exact credentials and explicit auto-connect preference',()=>{
  const store=storage();
  assert.equal(loadConnectionProfile(store),null);
  saveConnectionProfile(store,profile);
  assert.deepEqual(loadConnectionProfile(store),profile);
  assert.equal(JSON.parse(store.getItem(PROFILE_STORAGE_KEY)).autoConnect,true);
  store.setItem('other-app','preserve');
  forgetConnectionProfile(store);
  assert.equal(loadConnectionProfile(store),null);
  assert.equal(store.getItem('other-app'),'preserve');
});
test('malformed, old, disabled and insecure profiles never auto-connect',()=>{
  const store=storage();
  for(const value of ['broken','null',JSON.stringify({version:2,autoConnect:true,profile}),JSON.stringify({version:1,autoConnect:false,profile}),JSON.stringify({version:1,autoConnect:true,profile:{...profile,endpoint:'ws://example.test/mqtt'}})]){
    store.setItem(PROFILE_STORAGE_KEY,value);
    assert.equal(loadConnectionProfile(store),null);
  }
  for(const change of [{endpoint:'wss://user:secret@example.test/mqtt'},{endpoint:'wss://example.test/mqtt#fragment'},{topic:'footstep/#'},{password:null}]){
    assert.throws(()=>normalizeConnectionProfile({...profile,...change}));
  }
});
test('unavailable storage fails safely without pretending settings were saved',()=>{
  const unavailable={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');},removeItem(){throw Error('blocked');}};
  assert.equal(loadConnectionProfile(unavailable),null);
  assert.throws(()=>saveConnectionProfile(unavailable,profile),/blocked/);
  assert.throws(()=>forgetConnectionProfile(unavailable),/blocked/);
});
