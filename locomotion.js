// Turn clips contain baked root yaw. Remove its accumulated drift while keeping
// the hips' tilt and all limb tracks for an in-place loop.
export function prepareTurnClip(source) {
  const clip = source.clone();
  if(!['left','right'].includes(clip.name)) return clip;
  const track = clip.tracks.find(track=>/Hips\.quaternion$/.test(track.name));
  if(!track || track.times.length < 2) return clip;
  const headings = [];
  for(let i=0;i<track.times.length;i++) {
    const [x,y,z,w] = track.values.slice(i*4,i*4+4);
    let heading = Math.atan2(2*(x*z+w*y),1-2*(x*x+y*y));
    if(i) {
      while(heading-headings[i-1] > Math.PI) heading -= Math.PI*2;
      while(heading-headings[i-1] < -Math.PI) heading += Math.PI*2;
    }
    headings.push(heading);
  }
  for(let i=0;i<track.times.length;i++) {
    const rootYaw = headings[i]-headings[0];
    const sine = Math.sin(-rootYaw/2), cosine = Math.cos(-rootYaw/2);
    const [x,y,z,w] = track.values.slice(i*4,i*4+4);
    const q = [cosine*x+sine*z,cosine*y+sine*w,cosine*z-sine*x,cosine*w-sine*y];
    const length = Math.hypot(...q);
    for(let j=0;j<4;j++) q[j] /= length;
    if(i && q.reduce((dot,value,j)=>dot+value*track.values[(i-1)*4+j],0) < 0) {
      for(let j=0;j<4;j++) q[j] *= -1;
    }
    track.values.set(q,i*4);
  }
  return clip;
}

// Hysteresis prevents repeated clip resets when a diagonal stick input jitters
// around the boundary between walking and turning.
export function resolveLocomotion(moveZ,turn,previousMotion = null) {
  const forward = Math.abs(moveZ), rotation = Math.abs(turn);
  if(Math.max(forward,rotation) === 0) return null;
  const walking = moveZ > 0 ? 'forward' : 'backward';
  const turning = turn < 0 ? 'left' : 'right';
  if(previousMotion === walking && forward > 0 && forward >= rotation-.15) return walking;
  if(previousMotion === turning && rotation > 0 && rotation >= forward-.15) return turning;
  return forward >= rotation ? walking : turning;
}
