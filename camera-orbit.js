// Orbit a Y-up camera around the character without changing zoom distance.
export function orbitOffset(offset,look,delta,{minPolarAngle=.15,maxPolarAngle=Math.PI/2-.03,angularSpeed=1.8}={}) {
  const radius=Math.hypot(offset.x,offset.y,offset.z);
  if(!(radius>0) || !(delta>0) || (!look.x && !look.y)) return {...offset};
  const clamp=value=>Number.isFinite(value)?Math.max(-1,Math.min(1,value)):0;
  const theta=Math.atan2(offset.x,offset.z)-clamp(look.x)*angularSpeed*delta;
  const phi=Math.max(minPolarAngle,Math.min(maxPolarAngle,
    Math.acos(Math.max(-1,Math.min(1,offset.y/radius)))-clamp(look.y)*angularSpeed*delta));
  return {x:radius*Math.sin(phi)*Math.sin(theta),y:radius*Math.cos(phi),z:radius*Math.sin(phi)*Math.cos(theta)};
}
