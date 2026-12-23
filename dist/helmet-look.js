// Look independently of the direction of travel. Only capture a drag that
// started on the slope, so a second finger can still steer or hold a trick.
export function helmetLook(element,enabled){
  const win=element.ownerDocument.defaultView;
  const keys=new Set(),look={yaw:0,pitch:0};
  let drag=null;
  element.addEventListener('pointerdown',e=>{
    if(!enabled()||drag||e.button!==0||e.target!==element&&!e.target.matches('#sky,#game'))return;
    element.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:look.yaw,pitch:look.pitch};
  });
  const limit=(v,max)=>Math.max(-max,Math.min(v,max));
  element.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id)return;
    const span=Math.min(element.clientWidth,element.clientHeight*1.65);
    drag.yaw=limit(drag.yaw+(e.clientX-drag.x)*3.6/span,1.75);
    drag.pitch=limit(drag.pitch+(drag.y-e.clientY)*2/element.clientHeight,.8);
    drag.x=e.clientX;drag.y=e.clientY;
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture']){
    element.addEventListener(name,e=>{if(e.pointerId===drag?.id)drag=null;});
  }
  win.addEventListener('keydown',e=>{
    if(!enabled()||e.metaKey||e.ctrlKey||e.altKey||e.repeat)return;
    if(e.code==='BracketLeft'||e.code==='BracketRight')keys.add(e.code);
  });
  win.addEventListener('keyup',e=>keys.delete(e.code));
  function reset(){
    if(drag&&element.hasPointerCapture(drag.id))element.releasePointerCapture(drag.id);
    drag=null;
    keys.clear();
    look.yaw=look.pitch=0;
  }
  function update(dt,glance=0){
    if(!enabled()){reset();return look;}
    const yaw=drag?drag.yaw:1.26*(glance||keys.has('BracketRight')-keys.has('BracketLeft'));
    const ease=1-Math.exp(-(drag?26:11)*dt);
    look.yaw+=(yaw-look.yaw)*ease;
    look.pitch+=((drag?.pitch||0)-look.pitch)*ease;
    return look;
  }
  return {update,reset};
}
