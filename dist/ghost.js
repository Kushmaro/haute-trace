// Sample the best descent at 10 Hz. Integer decimeters keep all eight
// recordings small enough to live alongside the times in local storage.
export function record(samples, run) {
  if (run.time < samples.length / 10 || samples.length>=3000) return;
  const {s,offset,turn,tuck,air,spin,flip}=run;
  samples.push([s*10,offset*10,turn*100,tuck*100,air*10,spin*100+(run.switchStance?50:0),flip*100].map(Math.round));
}

export function playback(samples, time, course) {
  const pos=time*10, i=Math.floor(pos), a=samples[i], b=samples[i+1];
  if (!b) return null;
  const [dist,offset,turn,tuck,height,spin,flip]=a.map((v,k)=>{
    // Rotation counters reset at touchdown. A switch landing ends at half a turn.
    if(k>=5&&(b[k]===0||Math.abs(v-b[k])>50))return b[k];
    return v+(b[k]-v)*(pos-i);
  });
  const s=dist/10;
  const yaw=Math.atan((course.center(s+1)-course.center(s-1))/2+turn*.0076);
  return {time,s,x:course.center(s)+offset/10,turn:turn/100,tuck:tuck/100,air:height/10,
    spin:spin/100,flip:flip/100,yaw,speed:b[0]-a[0]};
}
