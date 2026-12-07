import {resolveLocomotion} from './locomotion.js';
const clamp = value => Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
const pressed = (pad, index) => Boolean(pad.buttons?.[index]?.pressed);
export function decodeGamepad(pad, deadZone = .2) {
  const axis = value => {
    value = clamp(value);
    return Math.abs(value) <= deadZone ? 0 : Math.sign(value) * (Math.abs(value) - deadZone) / (1 - deadZone);
  };
  let turn = axis(pad.axes?.[0]);
  let moveZ = -axis(pad.axes?.[1]);
  if(pressed(pad,14) || pressed(pad,15)) turn = Number(pressed(pad,15)) - Number(pressed(pad,14));
  if(pressed(pad,12) || pressed(pad,13)) moveZ = Number(pressed(pad,12)) - Number(pressed(pad,13));
  const rate = Math.max(Math.abs(turn), Math.abs(moveZ));
  const motion = rate === 0 ? null : Math.abs(moveZ) >= Math.abs(turn) ? (moveZ > 0 ? 'forward' : 'backward') : (turn < 0 ? 'left' : 'right');
  return {moveZ,turn,rate,motion,lookX:axis(pad.axes?.[2]),lookY:axis(pad.axes?.[3]),stop:pressed(pad,1)};
}
export class GamepadInput {
  constructor({getPads,onMove,onStop,onStatus,onLook = ()=>{}}) {
    Object.assign(this,{getPads,onMove,onStop,onStatus,onLook});
    this.padIndex = null;
    this.active = false;
    this.needsNeutral = true;
    this.stopHeld = false;
    this.lastStatus = '';
    this.previousMotion = null;
    this.lookNeedsNeutral = true;
  }
  status(value) { if(value !== this.lastStatus) { this.lastStatus = value; this.onStatus(value); } }
  suspend() {
    this.needsNeutral = true; this.active = false; this.previousMotion = null;
    this.lookNeedsNeutral = true; this.onLook({x:0,y:0});
  }
  poll(enabled = true) {
    let pads;
    try { pads = this.getPads(); } catch { pads = null; }
    if(!pads) { if(this.active) this.onStop('unavailable'); this.suspend(); this.status('unsupported'); return; }
    const available = Array.from(pads).filter(pad => pad?.connected);
    const pad = available.find(pad => pad.index === this.padIndex) || available[0];
    if(!pad) {
      if(this.active) this.onStop('disconnect');
      this.suspend(); this.padIndex = null; this.status('disconnected'); return;
    }
    if(pad.index !== this.padIndex) {
      if(this.active) this.onStop('change');
      this.suspend(); this.padIndex = pad.index;
    }
    this.status('connected');
    if(!enabled) { if(this.active) this.onStop('disabled'); this.suspend(); return; }
    const command = decodeGamepad(pad);
    if(command.stop) {
      if(this.active || !this.stopHeld) this.onStop('button');
      this.suspend(); this.stopHeld = true; return;
    }
    this.stopHeld = false;
    if(command.lookX === 0 && command.lookY === 0) this.lookNeedsNeutral = false;
    this.onLook(this.lookNeedsNeutral ? {x:0,y:0} : {x:command.lookX,y:command.lookY});
    if(!command.motion) {
      if(this.active) this.onStop('release');
      this.active = false; this.needsNeutral = false; this.previousMotion = null; return;
    }
    if(this.needsNeutral) return;
    command.motion = resolveLocomotion(command.moveZ,command.turn,this.previousMotion);
    this.previousMotion = command.motion;
    this.active = true;
    this.onMove(command);
  }
}
