import { padDirection } from './freestyle.js';

// Standard Gamepad API layout. Keep the bitmask between frames so holding a
// menu button generates one action while movement, jumps and grabs stay live.
export function gamepad(pad,previousButtons=0){
  if(pad?.mapping!=='standard'||pad.connected===false)pad=null;
  let buttons=0;
  if(pad)for(let i=0;i<pad.buttons.length;i++){
    const b=pad.buttons[i];
    if(i===6||i===7 ? b.value>=.25 : b.pressed)buttons|=1<<i;
  }
  const held=i=>!!(buttons&(1<<i));
  const tapped=i=>held(i)&&!(previousButtons&(1<<i));
  const [x=0,y=0,rx=0,ry=0]=pad?.axes||[];
  const steer=Math.abs(x)<=.16 ? 0 : Math.sign(x)*(Math.abs(x)-.16)/.84;
  // Half a stick throw reaches the same direction threshold as a 10 px drag.
  const dir=padDirection(20*rx,20*ry);
  const left=held(6),right=held(7),grab=left||right;
  const brake=held(1)||y>.45,grind=held(2);
  const input={
    steer,tuck:y<-.45&&!brake,brake,boost:held(10),carve:held(4)||held(5),
    brakePressure:brake?(held(1)?1:Math.min(1,(y-.35)/.65)):0,
    jump:held(0),grind,railDir:grind&&!grab?dir:'',flip:0,tweak:+held(5)-held(4),
    trick:!!dir&&!grab&&!grind,trickDir:grab||grind?'':dir,
    grab,grabDir:grab ? dir||(left&&right?'up':left?'left':'right') : ''
  };
  return {input,buttons,pause:tapped(9),camera:tapped(3),recover:tapped(13),glance:+held(15)-held(14),
    rewind:held(12),mark:tapped(8),retry:tapped(11)};
}
