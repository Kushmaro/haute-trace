import { clamp } from './course.js';

// Radius in metres, relative torsional stiffness, drag in unconsolidated snow.
export const boards={
  'all-mountain':{name:'All-mountain',radius:8.1,stiffness:1,sink:1},
  freestyle:{name:'Freestyle',radius:7.1,stiffness:.81,sink:1.16},
  powder:{name:'Powder',radius:9.2,stiffness:1.09,sink:.55}
};
const {abs,sign,min,max,exp,cos,sin}=Math;
const ease=(a,b,h)=>a+(b-a)*(1-exp(-h));

// Keep the free shovel within one turn per second on release, including
// a pop just short of 90 degrees. Ease the final few degrees into line.
export function unwindButter(turn,dt){
  return turn-sign(turn)*min(dt,abs(turn)*(1-exp(-dt*16)));
}

// Tap to correct the lean. Hold past the tap window to pivot instead.
// The loaded foot stays put through a 180, so the drift stays continuous.
function balancePress(r,steer,counter,dt){
  if(!r.pressTime)r.balance=0;
  r.pressTime+=dt;
  const difficulty=r.pressDifficulty;
  const side=abs(steer)>.25?sign(steer):0;
  // Carry the spin through a brief opposite tap or a stick crossing neutral.
  if(side!==r.pressSteer){r.pressSteer=side;r.pressSteerTime=0;}
  r.pressSteerTime+=dt;
  if(r.charge)r.pressPivot=0;
  else if(r.pressSteerTime>.16)r.pressPivot=side?steer:0;
  if(counter)steer=-sign(r.pressPivot);
  // A slow shift of weight becomes a faster wobble. The farther off
  // centre the rider gets, the faster they tip towards the edge.
  const sway=sin(r.pressTime*(3+difficulty));
  const drift=r.pressFoot*(.1+.3*difficulty+(.12+1.24*difficulty)*sway);
  const correction=steer*(r.pressPivot*steer>0?.08:2.4)*min(1,r.pressTime*3);
  r.balance+=dt*(r.balance*(.16+1.65*difficulty)+drift+correction);
}

// Roll onto a contact edge before it starts driving the turn. The direction
// of the board (yaw) can swing much further than the track it cuts (heading).
export function boardTurn(r,keys,dt,cross,resistance=0){
  const {speed,snow,brakeAmount:brake}=r, deck=boards[r.boardType];
  const moving=min(1,speed/6),loose=r.powder?snow.loose:0;
  let surf=0;
  if(r.powder){
    // Lift builds with speed along the base. The wider powder nose planes
    // earlier, but turning broadside sinks the board back into the snow.
    const sink=r.switchStance&&r.boardType==='powder'?1:deck.sink;
    const along2=(speed*cos(r.slip))**2;
    const lift=along2/(along2+(6*sink)**2);
    resistance*=sink*(1-.78*lift);
    surf=lift*(.5+.5*loose)*(1-brake);
  }
  const foot=(r.goofy?-1:1)*(r.switchStance?-1:1);
  const steer=keys.steer||0;
  const held=keys.carve&&!r.brake;
  r.sideslip=r.brake&&!!keys.carve;
  const pressing=keys.grind&&!r.piste?.features&&!r.brake&&speed>1.5;
  const end=pressing&&keys.railDir?.startsWith('up')?1:pressing&&keys.railDir?.startsWith('down')?-1:0;
  if(!end&&r.pressTime)r.clearPress();
  if(end!==r.pressInput){
    r.pressInput=end;
    r.pressFoot=end*foot;
  }
  if(end||r.butter){
    r.press=ease(r.press,r.pressFoot*foot,dt*11/deck.stiffness);
    r.butter=abs(r.press)>.01?abs(r.press):0;
    if(!r.butter)r.press=0;
  }
  // Pivot over the loaded contact point. Cross 90° and the other end
  // becomes the nose, with the remaining rotation carried through switch.
  if(end)balancePress(r,steer,keys.counter,dt);
  if(r.pressPivot){
    const pivot=r.butter*clamp((abs(r.pressPivot)-.25)*1.6,0,1);
    r.butterSpin+=dt*sign(r.pressPivot)*pivot*.80/deck.stiffness;
    if(abs(r.butterSpin)>=.25){
      r.butterSpin-=sign(r.butterSpin)*.5;
      r.switchStance=!r.switchStance;
      r.press=-r.press;
      r.signal('trick',(end>0?'Nose':'Tail')+' butter 180',r.switchStance?'Switch':'Riding out');
    }
  }else r.butterSpin=unwindButter(r.butterSpin,dt);

  const toe=steer*foot>0, switchWeight=r.switchStance&&r.boardType!=='freestyle'?.89:1;
  const rate=steer*r.edge<=0?9:toe?5.9:5.1;
  r.turn=ease(r.turn,end?0:steer,dt*rate*switchWeight*(1+.3*surf));
  const demand=abs(r.turn);
  const grip=snow.grip*(1-.19*loose+.21*surf)*switchWeight;
  const angle=(held?1.19:.90-.20*demand**2)*(toe?1:.92);
  const load=moving*r.turn*angle*(1-.62*brake)*(1-.6*r.butter);
  // The head and chest start across the board before it goes flat. Keep
  // their motion smooth through the much quicker change of edge below.
  const lead=end?0:steer*moving*angle*(1-.62*brake);
  r.inclination=ease(r.inclination,.6*load+.4*lead,dt*6);
  r.edge=ease(r.edge,load,dt*(r.edge*load<=0?15:10)/deck.stiffness);
  const pressure=clamp(speed*abs(r.edge)/16,0,1);
  const flex=clamp((pressure+.55*r.charge+.46*r.butter+.62*r.landing)/deck.stiffness,0,1);
  r.release=max(r.release*exp(-dt*9),max(0,r.flex-flex));
  r.flex=ease(r.flex,flex,dt*9);

  // The turning radius shortens as the board bends. Limit lateral
  // acceleration at speed and let excess steering wash the tail out.
  const radius=deck.radius*(1-.17*r.flex)*max(.62,cos(r.edge));
  const bite=clamp(speed*speed/radius,0,12.6*grip*Math.sqrt(8.1/deck.radius));
  const arc=sin(r.edge)*bite/max(1,speed);
  const pivotRate=r.turn*1.94/(1+.032*speed);
  const track=(held?.88:.34+.29*(1-demand))-.15*surf;
  const yawRate=pivotRate*(1-track*moving)+arc*track*moving;
  const drift=cross*max(0,1-abs(r.edge)*2)*.22*moving;
  r.heading+=(yawRate*(1-.64*brake)+drift)*dt;
  if(!r.brake)r.checkSide=abs(r.turn)>.12?sign(r.turn):-foot;
  const skid=held?.018+.032*surf:.04+(.30+.05*surf)*demand**2;
  const slide=moving*r.turn*skid/max(.35,grip);
  const check=(abs(steer)>.2?sign(steer):r.checkSide)*1.24*(r.sideslip?1:brake);
  r.slip=ease(r.slip,slide*(1-brake)+check,dt*(r.brake?12:9));
  r.yaw=r.heading+r.slip;
  r.carving=abs(r.edge)>.15&&abs(r.slip)<.085&&speed>5&&!r.brake&&!r.butter;
  // The tail can slash through loose snow. Deliberate braking still
  // brings the deck across the slope and digs in fully.
  const friction=abs(sin(r.slip))*(3.1+speed*.61)*(1-.52*brake)*(1-.68*surf);
  const drag=friction+brake*10.8*(1-.27*snow.firm);
  return resistance+(r.sideslip?.23*drag:drag)+r.butter*.65;
}
