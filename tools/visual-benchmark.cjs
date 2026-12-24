// Run with Playwright and local Chrome. Supply an output folder and optionally
// an alternate dist/ directory, e.g. one extracted from a previous git revision.
// Serve an instrumented copy in memory. Nothing is exposed by the shipped game.
const {chromium}=require('playwright');
const fs=require('node:fs/promises'), path=require('node:path');
const [out,root='dist',quality='auto']=process.argv.slice(2);
const mobile=!!process.env.MOBILE;
const routes=['double-m','la-daille','alpha-park','les-arcs'];
if(process.env.EXTENDED)routes.push('powder','traffic','helmet','switch','tracked','edge-change','nose-grab');
const hook=`
  const defaultSnow=snowSession;
  window.benchmark=async (id,frames)=>{
    snowSession=id==='powder'?2:id==='tracked'?1:defaultSnow;
    const world=await loadRide(id==='les-arcs'?'les-arcs':'tignes');
    if(view?.graphics?.auto&&view.graphics.scale<1){
      view.graphics.scale=1;
      view.resize();
    }
    const park=id==='alpha-park', nose=id==='nose-grab', link=id==='edge-change';
    mode=id==='helmet'||nose?1:0;
    const feature=park||nose?world.parkLines.find(l=>l.name.endsWith(nose?'· M':'L / XL')):world.start;
    start(world,feature);
    state='benchmark';
    if(id==='la-daille')run.place(4818.74,-34.85,Math.atan2(59.09,47.49));
    if(id==='powder')run.place(-49.07,3207.93,.76535);
    if(id==='traffic')run.setRiders(maxRiders);
    if(id==='switch'){run.switchStance=true;run.stance=1;}
    run.speed=park?15:id==='powder'?16:link?23:id==='switch'||id==='helmet'?21:11;
    if(nose){
      run.setRiders(0);
      const start=feature.features[0].s-18;
      run.place(feature.x+feature.fx*start,feature.z+feature.fz*start,feature.yaw);
      run.speed=14;
    }
    view.reset();
    const step=async ()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const advance=(dt,input={})=>{
      for(let i=0;i<3;i++)run.step(dt/3,input);
      view.draw(run,dt,mode);
      hud();
    };
    const noseInput=()=>({
      jump:(run.x-feature.x)*feature.fx+(run.z-feature.z)*feature.fz<feature.features[0].s-1,
      grabDir:run.air&&run.airTime<.55?'up':''
    });
    for(let i=0;i<40;i++){
      await step();
      const carve=link||['double-m','helmet','powder','switch'].includes(id);
      if(nose)advance(1/60,noseInput());
      else advance(1/30,{steer:carve&&i>=(link?26:22)?id==='powder'?-.72:-.9:0,carve:true});
    }
    if(nose&&!frames){
      for(let i=0;i<120&&run.airTime<.45;i++){await step();advance(1/60,noseInput());}
      if(run.grip<.99||run.air<.2)throw Error('Missing helmet grab');
    }
    if(id==='powder'&&!run.powder)throw Error('Missing off-piste powder');
    if(id==='traffic'&&run.riders.length<maxRiders)throw Error('Missing traffic');
    if(park){
      // A charged 360 and a grab on the medium line, released at its lip.
      window.jump=async phase=>{
        if(phase==='air'){
          const line=world.parkLines.find(l=>l.name.endsWith('· M'));
          start(world,line);state='benchmark';
          run.setRiders(0);
          const along=line.features[0].s-18;
          run.place(line.x+line.fx*along,line.z+line.fz*along,line.yaw);
          run.speed=14;
          for(let i=0;i<150&&run.airTime<.51;i++){
            const jump=(run.x-line.x)*line.fx+(run.z-line.z)*line.fz<along+17;
            await step();
            advance(1/60,{jump,trickDir:jump?'left':'',grabDir:run.air?'up-left':''});
          }
          if(run.air<.2)throw Error('Missing takeoff');
        }else{
          for(let i=0;i<200&&(run.air||run.time-run.touchdown<.1);i++){
            await step();
            advance(1/60);
          }
          if(run.air||run.falls||!run.score)throw Error('Failed landing');
        }
        return {height:run.air,score:run.score,landing:run.landingGrade};
      };
    }
    const result={piste:run.piste?.name,x:run.x,z:run.z,air:run.air,kmh:Math.round(run.speed*3.6),
      powder:run.powder,riders:run.riders.length,switch:run.switchStance};
    const timings=[];
    if(frames){
      let left=0,right=0;
      let prev=await step();
      for(let i=0;i<frames;i++){
        advance(1/60,nose?noseInput():link?{steer:i<60||i>=150?.93:-.93,carve:true}:
          id==='powder'&&i<6?{steer:-.72,carve:true}:{});
        if(link){left=Math.min(left,run.edge);right=Math.max(right,run.edge);}
        let t=await step();
        view.adapt?.((t-prev)/1000);
        timings.push(t-prev);
        prev=t;
      }
      if(link&&frames>=180&&(left>-.95||right<.95))throw Error('Missing loaded edge change');
    }
    if(nose&&frames>=180&&(!run.score||run.air))throw Error('Missing helmet landing');
    const c=view.renderer.domElement;
    if(view.renderer.getContext().isContextLost())throw Error('Lost WebGL context');
    return {...result,falls:run.falls,pixels:[c.width,c.height],timings};
  };
`;
async function main(){
  await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
  try{
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},hasTouch:mobile,deviceScaleFactor:2,
      reducedMotion:process.env.REDUCED?'reduce':'no-preference'});
    const errors=[];
    page.on('console',m=>{if(m.type()==='error'||/unavailable|GL_INVALID|GLSL|WebGL: INVALID|GL_.*ERROR/i.test(m.text())) errors.push(m.text());});
    page.on('pageerror',e=>errors.push(e.stack));
    await page.route('http://localhost/**',async route=>{
      const file=new URL(route.request().url()).pathname.slice(1)||'index.html';
      const local=path.resolve(root,file);
      if(!local.startsWith(path.resolve(root)+path.sep))return route.abort();
      if(file==='main.js')return route.fulfill({contentType:'text/javascript',body:await fs.readFile(local,'utf8')+hook});
      try{await route.fulfill({path:local});}catch{await route.fulfill({status:404});}
    });
    await page.addInitScript(([quality,snow])=>{
      localStorage.setItem('haute-trace',JSON.stringify({quality,snow,board:true,mute:true}));
      let n=42;
      Math.random=()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
    },[quality,Number(process.env.SNOW)||0]);
    await page.goto('http://localhost/');
    await page.locator('#loading').waitFor({state:'hidden',timeout:45000});
    for(const id of routes){
      if(process.env.ONLY&&!process.env.ONLY.split(',').includes(id))continue;
      const run=frames=>page.evaluate(([id,n])=>window.benchmark(id,n),[id,frames]);
      const info=await run(0);
      await page.screenshot({path:path.join(out,id+'.jpg'),quality:96,scale:'css'});
      if(id==='alpha-park')for(const phase of ['air','landing']){
        info[phase+"Check"]=await page.evaluate(phase=>window.jump(phase),phase);
        await page.screenshot({path:path.join(out,id+'-'+phase+'.jpg'),quality:96,scale:'css'});
        console.log(phase,info[phase+"Check"]);
      }
      if(process.env.FRAMES){
        const {timings,pixels,falls}=await run(Number(process.env.FRAMES));
        if(falls)throw Error(id+' benchmark ended in a fall');
        timings.sort((a,b)=>a-b);
        const percentile=p=>+timings[Math.floor(p*timings.length)].toFixed(1);
        console.log(id,pixels,'frame ms p50',percentile(.5),'p95',percentile(.95));
        info.timings=timings;info.endPixels=pixels;
      }
      console.log(id,info.piste,info.kmh,'km/h',info.air.toFixed(2),'m air',info.pixels);
      await fs.writeFile(path.join(out,id+'.json'),JSON.stringify(info));
      if(errors.length)throw Error(errors.slice(0,3).join('\n'));
    }
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
