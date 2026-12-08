import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { crossedContacts } from './phase.js';
import { GamepadInput } from './controller.js';
import { HapticLink } from './haptics.js';
import { ConnectionRecovery } from './connection-recovery.js';
import { prepareTurnClip } from './locomotion.js';
import { orbitOffset } from './camera-orbit.js';
import {loadConnectionProfile,saveConnectionProfile,forgetConnectionProfile,normalizeConnectionProfile} from './connection-profile.js';

const $ = id => document.getElementById(id);
const ui = Object.fromEntries(['viewport','loading','character','walk','connect','leftFoot','rightFoot','controllerStatus','connectionDialog','connectionForm','mqttEndpoint','mqttUsername','mqttPassword','mqttTopic','connectionError','cancelConnection','resetView','characterDialog','openCharacter','characterName','rememberConnection','profileNotice','disconnectConnection','forgetConnection'].map(id => [id, $(id)]));
function updatePlayButton() {
  const automatic = running && inputOwner === 'auto';
  ui.walk.textContent = automatic ? '歩行を停止' : '歩行を開始';
  ui.walk.setAttribute('aria-pressed',String(automatic));
  ui.walk.disabled = !ready || loading;
}
const playback = {speed:1,phase:0};
let manifest, character, mixer, actions = {}, activeAction, activeMotion = 'idle', walkTime = 0, running = false, ready = false, loading = false, currentSex = 'Men';
const flashes = {LEFT:0,RIGHT:0};
const keys = new Set();
let gamepadInput, hapticLink, connectionProfile = null, inputOwner = null;
let saveAfterConnect = false;
let connectionRecovery;
let movement = {moveZ:0,turn:0,rate:1};
let cameraLook = {x:0,y:0};
const actor = new THREE.Group();
const scene = new THREE.Scene();
scene.background = new THREE.Color('#19232e');
scene.fog = new THREE.Fog('#19232e', 12, 48);
const camera = new THREE.PerspectiveCamera(38, 1, .05, 180);
const renderer = new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
ui.viewport.append(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 2.2;
controls.maxDistance = 10;
controls.minPolarAngle = .15;
controls.maxPolarAngle = Math.PI / 2 - .03;
function resetCamera() {
  const damping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  controls.target.copy(actor.position).add(new THREE.Vector3(0,1,0));
  const rearDirection = new THREE.Vector3(0,1.5,-4.8).normalize().applyQuaternion(actor.quaternion);
  camera.position.copy(controls.target).addScaledVector(rearDirection, controls.maxDistance);
  controls.update();
  controls.enableDamping = damping;
}
resetCamera();
scene.add(new THREE.HemisphereLight(0xc6e3ff, 0x5a635b, 2.5));
const sun = new THREE.DirectionalLight(0xffedd8, 3.2);
sun.position.set(4, 7, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, {left:-5,right:5,top:5,bottom:-5});
sun.shadow.bias = -.0002;
scene.add(sun, sun.target);
const rim = new THREE.DirectionalLight(0x8bdce1, 1.8);
rim.position.set(-4, 3, -4);
scene.add(rim);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000,2000), new THREE.MeshStandardMaterial({color:0x23313e, roughness:.95}));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground, actor);
const grid = new THREE.GridHelper(200, 200, 0x415b6c, 0x344654);
grid.position.y = .002;
scene.add(grid);
const footprints = ['LEFT','RIGHT'].map((side, i) => {
  const mesh = new THREE.Mesh(new THREE.RingGeometry(.11,.19,48), new THREE.MeshBasicMaterial({color:i ? 0x7bbfff : 0x8ef0ce, transparent:true, opacity:0, depthWrite:false, side:THREE.DoubleSide}));
  mesh.rotation.x = -Math.PI/2;
  scene.add(mesh);
  return mesh;
});
new ResizeObserver(() => {
  const {width,height} = ui.viewport.getBoundingClientRect();
  renderer.setSize(width,height);
  camera.aspect = width/height;
  camera.updateProjectionMatrix();
}).observe(ui.viewport);

function send(payload) { hapticLink?.send(payload); }
function playAction(name) {
  const next = actions[name];
  if (activeAction === next) return;
  if (activeAction) activeAction.fadeOut(.15);
  next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(.15).play();
  activeAction = next;
}
function start(motion = 'forward', owner = 'auto') {
  if (!ready || loading) return;
  inputOwner = owner;
  if(owner !== 'gamepad') movement = {moveZ:motion === 'forward' ? 1 : motion === 'backward' ? -1 : 0,turn:motion === 'left' ? -1 : motion === 'right' ? 1 : 0,rate:1};
  if(running && activeMotion === motion) {updatePlayButton();return;}
  const wasRunning = running;
  activeMotion = motion;
  running = true;
  walkTime = 0;
  playAction(motion);
  if(!wasRunning) send('START');
  updatePlayButton();
}
function stop(options = {}) {
  const wasRunning = running;
  running = false;
  if(options.suspendGamepad !== false) {
    gamepadInput?.suspend();
    cameraLook = {x:0,y:0};
  }
  inputOwner = null;
  movement = {moveZ:0,turn:0,rate:1};
  if(wasRunning) send('STOP');
  keys.clear();
  activeMotion = 'idle';
  walkTime = 0;
  if (ready) playAction('idle');
  updatePlayButton();
  ui.walk.disabled = !ready || loading;
}
function footContact(side) {
  flashes[side] = performance.now() + 160;
  const index = side === 'LEFT' ? 0 : 1;
  const bone = character.getObjectByName(side === 'LEFT' ? 'mixamorigLeftFoot' : 'mixamorigRightFoot');
  if (bone) bone.getWorldPosition(footprints[index].position);
  else footprints[index].position.copy(actor.position).add(new THREE.Vector3(index ? -.16:.16,0,0));
  footprints[index].position.y = .018;
  send(side);
}
function disposeModel(model) {
  model?.traverse(node => {
    node.geometry?.dispose();
    for (const material of node.material ? (Array.isArray(node.material) ? node.material : [node.material]) : []) {
      for(const value of Object.values(material)) if(value?.isTexture) value.dispose();
      material.dispose();
    }
  });
}
async function loadCharacter(sex) {
  loading = true;
  stop();
  ui.character.disabled = true;
  ui.walk.disabled = true;
  ui.loading.hidden = false;
  ui.loading.textContent = 'キャラクターを読み込み中…';
  let nextCharacter;
  try {
    const gltf = await new GLTFLoader().loadAsync(new URL(`./models/${sex.toLowerCase()}.glb`, import.meta.url).href);
    nextCharacter = gltf.scene;
    nextCharacter.traverse(node => {
      if(node.isMesh) { node.castShadow = true; node.receiveShadow = true; }
    });
    const nextMixer = new THREE.AnimationMixer(nextCharacter);
    const nextActions = {};
    for(const name of Object.keys(manifest[sex])) {
      const sourceClip = THREE.AnimationClip.findByName(gltf.animations, name);
      if(!sourceClip) throw new Error(`${name}: アニメーションがありません`);
      const clip = prepareTurnClip(sourceClip);
      clip.duration = manifest[sex][name].lastFrame / 30;
      nextActions[name] = nextMixer.clipAction(clip);
    }
    if(character) {
      actor.remove(character);
      mixer.stopAllAction();
      mixer.uncacheRoot(character);
      disposeModel(character);
    }
    character = nextCharacter;
    currentSex = sex;
    ui.characterName.textContent = sex === 'Men' ? '男性モデル' : '女性モデル';
    mixer = nextMixer;
    actions = nextActions;
    activeAction = null;
    actor.add(character);
    actor.position.set(0,0,0);
    actor.rotation.set(0,0,0);
    resetCamera();
    ready = true;
    playAction('idle');
    ui.loading.hidden = true;
  } catch(error) {
    if(nextCharacter && nextCharacter !== character) disposeModel(nextCharacter);
    ui.character.value = currentSex;
    ui.loading.textContent = `読み込みに失敗しました: ${error.message}`;
    console.error(error);
  } finally {
    loading = false;
    ui.character.disabled = false;
    ui.walk.disabled = !ready;
  }
}
ui.character.addEventListener('change', () => loadCharacter(ui.character.value));
ui.openCharacter.addEventListener('click',()=>{
  stop();
  ui.characterDialog.showModal();
});
ui.characterDialog.addEventListener('close',()=>gamepadInput.suspend());
ui.walk.addEventListener('click', () => {
  if(running && inputOwner === 'auto') stop();
  else {gamepadInput.suspend();start('forward','auto');}
});
ui.resetView.addEventListener('click',resetCamera);
const keyboardMotions = {w:'forward', s:'backward', a:'left', d:'right'};
window.addEventListener('keydown', event => {
  if(ui.characterDialog.open || ui.connectionDialog.open) return;
  if(/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(event.target.tagName) || event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if(event.code === 'Space') {event.preventDefault(); stop();}
  if(keyboardMotions[key]) { event.preventDefault(); keys.delete(key); keys.add(key); start(keyboardMotions[key], 'keyboard'); }
});
window.addEventListener('keyup', event => {
  const key = event.key.toLowerCase();
  if(!keys.has(key)) return;
  keys.delete(key);
  const last = [...keys].at(-1);
  if(last) start(keyboardMotions[last], 'keyboard'); else if(inputOwner === 'keyboard') stop();
});
window.addEventListener('blur', stop);
document.addEventListener('visibilitychange', () => {if(document.hidden) stop();});
window.addEventListener('pagehide', () => {stop();connectionRecovery?.stop();hapticLink?.disconnect();});
window.addEventListener('pageshow',event=>{if(event.persisted && connectionProfile) connectionRecovery.start();});
window.addEventListener('online',()=>connectionRecovery?.retryNow());

gamepadInput = new GamepadInput({
  getPads:()=> typeof navigator.getGamepads === 'function' && window.isSecureContext ? navigator.getGamepads() : null,
  onMove:command=>{ movement = command; start(command.motion, 'gamepad'); },
  onStop:reason=>{
    if(reason !== 'release' || inputOwner === 'gamepad') stop({suspendGamepad:reason !== 'release'});
  },
  onLook:look=>{cameraLook = look;},
  onStatus:state=>{
    ui.controllerStatus.textContent = state === 'connected' ? '接続済み' : state === 'unsupported' ? '利用不可' : '未接続';
    ui.controllerStatus.classList.toggle('is-connected',state === 'connected');
  }
});
function showConnectionError(error) {
  ui.connectionError.textContent = `接続できませんでした：${error.message}`;
  stop();
}
hapticLink = new HapticLink({
  createClient:(endpoint,options)=>window.mqtt.connect(endpoint,options),
  onState:state=>{
    const connected = state === 'connected';
    const text = connected ? '接続済み' : state === 'disconnected' ? '未接続' : '接続中…';
    ui.connect.textContent = text;
    ui.connect.dataset.connected = String(connected);
    if(connected) connectionRecovery?.connected();
    ui.connect.classList.toggle('connected',connected);
    ui.disconnectConnection.hidden = state === 'disconnected';
    if(connected && saveAfterConnect) {
      saveAfterConnect = false;
      try {
        saveConnectionProfile(window.localStorage,connectionProfile);
        ui.forgetConnection.hidden = false;
        ui.profileNotice.textContent = '接続設定を保存しました。次回から自動接続します。';
      } catch {
        ui.rememberConnection.checked = false;
        ui.profileNotice.textContent = 'このブラウザでは設定を保存できませんでした。今回の接続は利用できます。';
        if(!ui.connectionDialog.open) ui.connectionDialog.showModal();
      }
    }
    stop();
  },
  onError:error=>{showConnectionError(error);connectionRecovery.failed();}
});
connectionRecovery = new ConnectionRecovery({
  connect:()=>connectArduino(),
  disconnect:()=>hapticLink.disconnect(),
  onRetry:()=>{ui.connect.textContent='再接続中…';}
});
function connectArduino() {
  ui.connectionError.textContent = '';
  try { hapticLink.connect(connectionProfile,location.protocol === 'https:'); }
  catch(error) {showConnectionError(error);throw error;}
}
function openStaffSettings() {
  stop();
  if(!ui.connectionDialog.open) ui.connectionDialog.showModal();
}
// Five taps within three seconds; ordinary taps only display connection state.
let staffTaps=0,staffTapStarted=0;
ui.connect.addEventListener('click',()=>{
  const now=performance.now();
  if(now-staffTapStarted>3000){staffTaps=0;staffTapStarted=now;}
  if(staffTaps++===0)staffTapStarted=now;
  if(staffTaps===5){staffTaps=0;openStaffSettings();}
});
window.addEventListener('keydown',event=>{
  if(event.ctrlKey && event.altKey && event.code==='KeyS'){
    event.preventDefault();openStaffSettings();
  }
});
ui.connectionForm.addEventListener('submit',event=>{
  event.preventDefault();
  try {
    connectionProfile = normalizeConnectionProfile({endpoint:ui.mqttEndpoint.value,username:ui.mqttUsername.value,password:ui.mqttPassword.value,topic:ui.mqttTopic.value});
    saveAfterConnect = ui.rememberConnection.checked;
    if(!saveAfterConnect) {
      try {
        forgetConnectionProfile(window.localStorage);
        ui.forgetConnection.hidden = true;
        ui.profileNotice.textContent = '';
      } catch {
        ui.profileNotice.textContent = '保存設定にアクセスできません。今回の接続は保存せずに行います。';
      }
    }
  } catch(error) {showConnectionError(error);return;}
  ui.connectionDialog.close();
  connectionRecovery.start();
});
ui.disconnectConnection.addEventListener('click',()=>{stop();saveAfterConnect=false;connectionRecovery.stop();hapticLink.disconnect();});
ui.forgetConnection.addEventListener('click',()=>{
  try {forgetConnectionProfile(window.localStorage);}
  catch {ui.profileNotice.textContent='保存した設定を削除できませんでした。';return;}
  stop();saveAfterConnect=false;connectionRecovery.stop();hapticLink.disconnect();connectionProfile=null;
  ui.mqttEndpoint.value=ui.mqttEndpoint.defaultValue;
  ui.mqttUsername.value='';ui.mqttPassword.value='';ui.mqttTopic.value=ui.mqttTopic.defaultValue;
  ui.rememberConnection.checked=false;ui.forgetConnection.hidden=true;
  ui.connectionError.textContent='';ui.profileNotice.textContent='保存した接続設定を削除しました。';
});
function restoreConnectionProfile() {
  try {connectionProfile=loadConnectionProfile(window.localStorage);} catch {connectionProfile=null;}
  if(!connectionProfile) return;
  ui.mqttEndpoint.value=connectionProfile.endpoint;
  ui.mqttUsername.value=connectionProfile.username;
  ui.mqttPassword.value=connectionProfile.password;
  ui.mqttTopic.value=connectionProfile.topic;
  ui.rememberConnection.checked=true;ui.forgetConnection.hidden=false;
}
restoreConnectionProfile();
ui.cancelConnection.addEventListener('click',()=>ui.connectionDialog.close());
ui.connectionDialog.addEventListener('close',()=>gamepadInput.suspend());

let previousFrame = performance.now();
const oldPosition = new THREE.Vector3();
function frame(now) {
  const dt = (now - previousFrame) / 1000;
  previousFrame = now;
  // Suspend rather than replay contacts after background throttling or a long stall.
  if(dt > .2) stop();
  gamepadInput.poll(ready && !loading && !document.hidden && document.hasFocus() && !ui.connectionDialog.open && !ui.characterDialog.open);
  const delta = Math.min(dt,.05);
  const speed = playback.speed;
  oldPosition.copy(actor.position);
  const previousHeading = actor.rotation.y;
  if(ready && !loading) {
    if(running) {
      const previous = walkTime;
      walkTime += delta * speed * movement.rate;
      actor.rotation.y -= delta * .6 * speed * movement.turn;
      actor.translateZ(delta * .85 * speed * movement.moveZ);
      mixer.update(delta * speed * movement.rate);
      actor.updateMatrixWorld(true);
      const config = manifest[currentSex][activeMotion];
      for(const marker of crossedContacts(previous,walkTime,activeAction.getClip().duration,config.events,playback.phase)) footContact(marker.side);
    } else mixer.update(delta);
  }
  const displacement = actor.position.clone().sub(oldPosition);
  camera.position.add(displacement);
  controls.target.add(displacement);
  // Follow turns from behind while preserving any manual orbit adjustment.
  camera.position.sub(controls.target)
    .applyAxisAngle(THREE.Object3D.DEFAULT_UP, actor.rotation.y - previousHeading)
    .add(controls.target);
  if(cameraLook.x || cameraLook.y) {
    const offset = camera.position.clone().sub(controls.target);
    const next = orbitOffset(offset,cameraLook,delta,{
      minPolarAngle:controls.minPolarAngle,maxPolarAngle:controls.maxPolarAngle
    });
    camera.position.set(next.x,next.y,next.z).add(controls.target);
  }
  sun.position.copy(actor.position).add(new THREE.Vector3(4,7,4));
  sun.target.position.copy(actor.position);
  grid.position.x = Math.round(actor.position.x);
  grid.position.z = Math.round(actor.position.z);
  for(const [i,side] of ['LEFT','RIGHT'].entries()) {
    ui[side === 'LEFT' ? 'leftFoot' : 'rightFoot'].classList.toggle('active', now < flashes[side]);
    footprints[i].material.opacity = Math.max(0, (flashes[side]-now)/160) * .9;
  }
  controls.update();
  renderer.render(scene,camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
try {
  manifest = await fetch(new URL('./models/manifest.json', import.meta.url)).then(r => r.json());
  await loadCharacter('Men');
  if(connectionProfile) connectionRecovery.start();
} catch(error) {
  ui.loading.textContent = `初期化エラー: ${error.message}`;
  console.error(error);
}
