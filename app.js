import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { crossedContacts } from './phase.js';
import { GamepadInput } from './controller.js';
import { HapticLink } from './haptics.js';
import { prepareTurnClip } from './locomotion.js';
import { orbitOffset } from './camera-orbit.js';

const $ = id => document.getElementById(id);
const ui = Object.fromEntries(['viewport','loading','character','motion','speed','phase','walk','stop','connection','connect','motionLabel','log','download','leftFoot','rightFoot','leftCount','rightCount','controllerStatus','connectionDialog','connectionForm','mqttEndpoint','mqttUsername','mqttPassword','mqttTopic','connectionError','cancelConnection','resetView'].map(id => [id, $(id)]));
const labels = {idle:'待機',forward:'前進',backward:'後退',left:'左旋回',right:'右旋回'};
function isTurning(motion) {return motion === 'left' || motion === 'right';}
function updatePlayButton() {
  const turning = isTurning(running ? activeMotion : ui.motion.value);
  ui.walk.textContent = running ? (turning ? '旋回中' : '歩行中') : (turning ? '旋回を開始' : '歩行を開始');
}
let manifest, character, mixer, actions = {}, activeAction, activeMotion = 'idle', walkTime = 0, running = false, ready = false, loading = false, currentSex = 'Men';
const logs = [], counts = { LEFT:0, RIGHT:0 }, flashes = { LEFT:0, RIGHT:0 };
const keys = new Set();
let gamepadInput, hapticLink, connectionProfile = null, inputOwner = null;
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

function log(event, delivery = '') {
  const row = {timestamp:new Date().toISOString(), browserTimeMs:performance.now().toFixed(2), motion:activeMotion, event, delivery};
  logs.push(row);
  if (logs.length > 20000) logs.shift();
  const li = document.createElement('li');
  const time = document.createElement('span'); time.textContent = new Date().toLocaleTimeString('ja-JP', {hour12:false});
  const message = document.createElement('b'); message.textContent = `  ${event}`;
  li.append(time, message, document.createTextNode(`  ${delivery}`));
  ui.log.prepend(li);
  while(ui.log.children.length > 12) ui.log.lastChild.remove();
}
function send(payload) { return hapticLink?.send(payload) ? '送信要求' : 'デモ'; }
function playAction(name) {
  const next = actions[name];
  if (activeAction === next) return;
  if (activeAction) activeAction.fadeOut(.15);
  next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(.15).play();
  activeAction = next;
}
function start(motion = ui.motion.value, owner = 'manual') {
  if (!ready || loading) return;
  inputOwner = owner;
  if(owner !== 'gamepad') movement = {moveZ:motion === 'forward' ? 1 : motion === 'backward' ? -1 : 0,turn:motion === 'left' ? -1 : motion === 'right' ? 1 : 0,rate:1};
  if(running && activeMotion === motion) return;
  const wasRunning = running;
  activeMotion = motion;
  ui.motion.value = motion;
  running = true;
  walkTime = 0;
  playAction(motion);
  if(!wasRunning) log('START', send('START'));
  ui.motionLabel.textContent = labels[motion];
  updatePlayButton();
  ui.walk.disabled = true;
  ui.stop.disabled = false;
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
  if(wasRunning) log('STOP', send('STOP'));
  keys.clear();
  activeMotion = 'idle';
  walkTime = 0;
  if (ready) playAction('idle');
  ui.motionLabel.textContent = labels.idle;
  updatePlayButton();
  ui.walk.disabled = !ready || loading;
  ui.stop.disabled = true;
}
function footContact(side) {
  counts[side]++;
  flashes[side] = performance.now() + 160;
  ui[side === 'LEFT' ? 'leftCount' : 'rightCount'].textContent = `${counts[side]} contacts`;
  const index = side === 'LEFT' ? 0 : 1;
  const bone = character.getObjectByName(side === 'LEFT' ? 'mixamorigLeftFoot' : 'mixamorigRightFoot');
  if (bone) bone.getWorldPosition(footprints[index].position);
  else footprints[index].position.copy(actor.position).add(new THREE.Vector3(index ? -.16:.16,0,0));
  footprints[index].position.y = .018;
  log(side, send(side));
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
    log('MODEL', sex);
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
ui.walk.addEventListener('click', () => start());
ui.stop.addEventListener('click', stop);
ui.motion.addEventListener('change', () => { if(running) start(); else updatePlayButton(); });
ui.resetView.addEventListener('click',resetCamera);
ui.speed.addEventListener('input', () => $('speedValue').textContent = `${Number(ui.speed.value).toFixed(2)}×`);
ui.phase.addEventListener('input', () => {
  stop();
  $('phaseValue').textContent = `${Math.round(Number(ui.phase.value)*100)}%`;
});
const keyboardMotions = {w:'forward', s:'backward', a:'left', d:'right'};
window.addEventListener('keydown', event => {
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
window.addEventListener('pagehide', () => {stop();hapticLink?.disconnect();});

gamepadInput = new GamepadInput({
  getPads:()=> typeof navigator.getGamepads === 'function' && window.isSecureContext ? navigator.getGamepads() : null,
  onMove:command=>{ movement = command; start(command.motion, 'gamepad'); },
  onStop:reason=>{
    if(reason !== 'release' || inputOwner === 'gamepad') stop({suspendGamepad:reason !== 'release'});
  },
  onLook:look=>{cameraLook = look;},
  onStatus:state=>{
    ui.controllerStatus.textContent = state === 'connected' ? 'コントローラ 接続済み' : state === 'unsupported' ? 'コントローラ入力には対応ブラウザのHTTPS画面が必要です' : 'コントローラを接続し、ボタンを押してください';
  }
});
function showConnectionError(error) {
  ui.connectionError.textContent = `接続できませんでした：${error.message}`;
  stop();
  if(!ui.connectionDialog.open) ui.connectionDialog.showModal();
}
hapticLink = new HapticLink({
  createClient:(endpoint,options)=>window.mqtt.connect(endpoint,options),
  onState:state=>{
    const connected = state === 'connected';
    const text = connected ? '接続済み' : state === 'disconnected' ? '未接続' : '接続中…';
    ui.connection.textContent = `Arduino ${text}`;
    ui.connect.textContent = text;
    ui.connect.setAttribute('aria-pressed', String(connected));
    ui.connect.setAttribute('aria-label', state === 'disconnected' ? 'Arduinoに接続' : 'Arduinoの接続を解除');
    ui.connect.classList.toggle('connected',connected);
    stop();
  },
  onError:showConnectionError
});
function connectArduino() {
  ui.connectionError.textContent = '';
  try { hapticLink.connect(connectionProfile,location.protocol === 'https:'); }
  catch(error) { hapticLink.disconnect(); showConnectionError(error); }
}
ui.connect.addEventListener('click',()=>{
  stop();
  if(hapticLink.client) {hapticLink.disconnect();return;}
  ui.connectionError.textContent = '';
  if(connectionProfile) connectArduino();
  else ui.connectionDialog.showModal();
});
ui.connectionForm.addEventListener('submit',event=>{
  event.preventDefault();
  connectionProfile = {endpoint:ui.mqttEndpoint.value.trim(),username:ui.mqttUsername.value,password:ui.mqttPassword.value,topic:ui.mqttTopic.value.trim()};
  ui.connectionDialog.close();
  connectArduino();
});
ui.cancelConnection.addEventListener('click',()=>ui.connectionDialog.close());
ui.connectionDialog.addEventListener('close',()=>gamepadInput.suspend());

ui.download.addEventListener('click', () => {
  const columns = ['timestamp','browserTimeMs','motion','event','delivery'];
  const csv = '\ufeff' + [columns.join(','), ...logs.map(row => columns.map(key => '"'+String(row[key]).replaceAll('"','""')+'"').join(','))].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a'); link.href = url; link.download = 'footstep-log.csv'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
let previousFrame = performance.now();
const oldPosition = new THREE.Vector3();
function frame(now) {
  const dt = (now - previousFrame) / 1000;
  previousFrame = now;
  // Suspend rather than replay contacts after background throttling or a long stall.
  if(dt > .2) stop();
  gamepadInput.poll(ready && !loading && !document.hidden && document.hasFocus() && !ui.connectionDialog.open);
  const delta = Math.min(dt,.05);
  const speed = Number(ui.speed.value);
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
      for(const marker of crossedContacts(previous,walkTime,activeAction.getClip().duration,config.events,Number(ui.phase.value))) footContact(marker.side);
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
} catch(error) {
  ui.loading.textContent = `初期化エラー: ${error.message}`;
  console.error(error);
}
