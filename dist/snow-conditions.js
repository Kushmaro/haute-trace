import { clamp, randomSeed } from './course.js';

// Physics samples the same repeating 8-bit texture as the terrain shader.
const random=randomSeed(42);
export const snowGrain=new Uint8Array(256*256);
for(let i=0;i<snowGrain.length;i++)snowGrain[i]=random()*256;

// WebGL linear filtering measures from the centre of each texel.
export function grain(x,z){
  const i=Math.floor(x-.5),j=Math.floor(z-.5);
  const a=x-.5-i,b=z-.5-j,l=i&255,r=(i+1)&255,t=(j&255)*256,u=((j+1)&255)*256;
  return ((snowGrain[t+l]*(1-a)+snowGrain[t+r]*a)*(1-b)
        +(snowGrain[u+l]*(1-a)+snowGrain[u+r]*a)*b)/255-.5;
}

export const driftScale=session=>session===2?1.42:session===1?.83:1;

// Simulated snow. Only the loose cover changes thickness.
// Shaped takeoffs and the baseline morning ride keep their original handling.
export function snowAt({course,x,z,piste,powder,snowSession=0}){
  const bumps=piste?.surface==='mogul';
  if(!snowSession||piste?.park)return {
    grip:1,drag:0,firm:0,loose:powder?.68:0,rough:bumps?.78:0,
    label:bumps?'Moguls':powder?'Powder':'Groomed'
  };
  const h=course.ground;
  const dx=(h(x-6,z)-h(x+6,z))/12,dz=(h(x,z-6)-h(x,z+6))/12;
  // The map's positive z points south. Lower, sunnier slopes soften first.
  const up=1/Math.hypot(dx,1,dz);
  const cold=clamp(.22+(h(x,z)-1750)/1900-.62*dz*up,0,1);
  const fleck=.64*grain(x*.073,z*.073)+.36*grain(x*.24,z*.24);
  const fresh=snowSession===2;
  // Braking on the steeper pitches scrapes through to the compact layer.
  const wear=clamp((fleck+.22*(cold-.5)+.32*(1-up)+.025)/.275,0,1);
  const firm=fresh||powder||bumps?0:wear*wear*(3-2*wear);
  const loose=fresh?Math.min(1,(powder?.92:.55)+.24*fleck+.10*cold):
    powder?.54+.32*fleck:(.87-.46*cold)*(1-firm);
  const rough=bumps?.78:fresh?.07:.11+.64*loose;
  const label=bumps?'Moguls':powder?'Powder':fresh?'Fresh snow':firm>.55?'Firm':loose>.4?'Chopped':'Packed';
  return {firm,loose,rough,label,
    grip:1-.53*firm-.12*loose,
    drag:(powder?.46:.76)*loose-.12*firm};
}
