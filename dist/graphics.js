// Fixed presets are useful for repeatable comparisons. Auto changes only
// resolution while riding so shaders never recompile in the middle of a turn.
export const graphics={
  auto:'Auto', low:'Low', medium:'Medium', high:'High', ultra:'Ultra'
};
const budgets=[1050000,1950000,3600000,5800000];
export class Graphics {
  constructor(name,phone=false){
    this.phone=phone;
    this.name=Object.hasOwn(graphics,name)?name:'auto';
    this.auto=this.name==='auto';
    this.tier=this.auto?(phone?1:2):Object.keys(graphics).indexOf(this.name)-1;
    this.scale=1;
    this.reset();
  }
  reset(recovery=4){
    this.warmup=45;
    this.recovery=recovery;
    this.frames=this.slow=this.good=this.strained=0;
  }
  ratio(width,height,dpr){
    const limit=this.auto?(this.phone?2100000:5800000):budgets[this.tier];
    return this.scale*Math.min(dpr,Math.sqrt(limit/(width*height)),4096/Math.max(width,height));
  }
  // Hysteresis avoids repeatedly allocating full-size render targets. Drop
  // a step for sustained misses. If smaller groups of frames keep missing,
  // trim a half step. At the top two steps a resize can cost several
  // frames, so only try a larger buffer after a clean stretch.
  sample(dt){
    if(!this.auto||dt<=0||dt>.15)return false;
    if(this.warmup>0){this.warmup--;return false;}
    if(dt>.020)this.slow++;
    if(++this.frames<60)return false;
    const before=this.scale;
    this.good=this.slow<=(before>=.88?0:2)?this.good+1:0;
    this.strained=this.slow>=3?this.strained+1:0;
    if(this.slow>10)this.scale-=.12;
    else if(this.strained>=3)this.scale-=.06;
    else if(this.good>=(before>=.94?12:this.recovery))this.scale+=.06;
    this.scale=Math.min(1,Math.max(.56,Math.round(this.scale*100)/100));
    this.frames=this.slow=0;
    if(before===this.scale)return false;
    // If even the lower resolution was too expensive, give the next
    // step time to settle before retrying it. Recover low settings quickly.
    this.reset(this.scale<before&&before<1&&this.scale>=.82?16:4);
    return true;
  }
  get shadows(){return [1024,2048,3072,4096][this.tier];}
}
