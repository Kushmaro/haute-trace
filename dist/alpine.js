import * as T from './vendor/three.module.js';
import { driftScale, snowGrain } from './snow-conditions.js';
import { hasAlps } from './horizon.js';
import { kit } from './kit.js';

// One tile of noise supplies snow crystals, broken rock and high clouds.
export function snowNoise(){
  const noise=new T.DataTexture(snowGrain,256,256,T.RedFormat);
  noise.magFilter=T.LinearFilter;
  noise.minFilter=T.LinearMipmapLinearFilter;
  noise.generateMipmaps=true;
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.userData.elapsed={value:0};
  noise.needsUpdate=true;
  return noise;
}

export function atmosphere(scene,light,evening,arcade=false){
  const noise=snowNoise();
  const sky=new T.Mesh(new T.SphereGeometry(10000,40,22),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{elapsed:noise.userData.elapsed,sun:{value:light.clone().normalize()},grain:{value:noise},
      dusk:{value:Number(!!evening)},haze:{value:scene.fog.color},
      peaks:{value:kit.maps.panorama||null},peaksAlpha:{value:kit.maps.panorama_alpha||null}},
    defines:kit.ready&&(arcade||!hasAlps())?{PEAKS:1,...(arcade?{ARCADE:1}:{})}:{},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform vec3 sun, haze;
      uniform sampler2D grain;
      uniform float dusk,elapsed;
      #ifdef PEAKS
      uniform sampler2D peaks, peaksAlpha;
      #endif
      float cloud(vec2 p){
        vec2 cell=floor(p),t=fract(p);
        return texture2D(grain,(cell+t*t*(3.-2.*t)+.5)/256.).r;
      }
      float cirrus(vec2 p){
        p+=vec2(cloud(p*.63),cloud(p*.75+21.))*1.6;
        mat2 spin=mat2(1.63,-1.23,1.23,1.63);
        float w=cloud(p)*.49;
        p=spin*p; w+=cloud(p)*.27;
        p=spin*p; w+=cloud(p)*.14;
        return w+cloud(spin*p)*.10;
      }
      void main(){
        vec3 n=normalize(ray);
        float h=max(.0,n.y);
        float glow=max(.0,dot(n,sun));
        float forward=pow(glow,6.);
        vec3 high=mix(vec3(.002,.019,.082),vec3(.023,.037,.155),dusk);
        vec3 blue=mix(vec3(.027,.237,.567),vec3(.25,.25,.5),dusk);
        vec3 edge=mix(vec3(.67,.835,1.05),vec3(1.,.44,.21),dusk);
        vec3 sky=mix(high,blue,exp(-h*4.7));
        sky=mix(sky,edge,exp(-h*mix(19.,8.,dusk)));
        // Two cloud decks, projected onto horizontal planes. Soft edges
        // face the sun and the undersides pick up light from the snow.
        vec2 p=n.xz/(h+.041)-vec2(.0018,.0006)*elapsed;
        vec2 wind=vec2(p.x+.38*p.y,p.y*1.5);
        float thin=cirrus(wind*1.7+12.);
        float veil=smoothstep(.52,.92,thin)*smoothstep(.02,.23,h);
        vec2 base=p*1.12+17.;
        float w=cirrus(base)+.28*(cirrus(p*3.4)-.5)+.095*(cirrus(p*13.7)-.5);
        float bank=smoothstep(.565,.72,w)*smoothstep(.0,.07,h)*(1.-smoothstep(.19,.52,h));
        vec3 gold=mix(vec3(1.,.95,.85),vec3(1.,.46,.13),dusk);
        vec3 white=mix(vec3(1.),vec3(1.,.62,.45),dusk);
        // The sunward edge of a bank lights first. Scale the lighting by
        // cloud thickness to leave the fine cirrus almost transparent.
        float rim=clamp(.52+(w-cirrus(base+sun.xz*.14))*3.,0.,1.);
        vec3 shadow=mix(vec3(.26,.41,.62),vec3(.30,.20,.34),dusk);
        vec3 cloudLight=mix(shadow,white*1.38,rim*(1.-.45*smoothstep(.7,.92,w)));
        sky=mix(sky,white,.21*veil);
        sky=mix(sky,cloudLight,bank*.92);
        sky+=gold*(forward*.11+.008/(1.009-glow));
        sky+=vec3(1.,.84,.51)*(.00012/(1.0002-glow)+2.*smoothstep(.99993,.999961,glow));
        gl_FragColor=vec4(mix(haze,sky,smoothstep(-.05,.08,n.y)),1.);
        #ifdef PEAKS
        // Ranges beyond the mapped terrain: a strip from 12 degrees below to 16.125 above the horizon.
        #ifdef ARCADE
        // Arcade is modelled relative to the starting gate at y = 0.
        float elevation=.113+cameraPosition.y/17500.;
        #else
        float elevation=clamp(cameraPosition.y-2450.,-900.,950.)/17500.;
        #endif
        float lift=(asin(clamp(n.y,-1.,1.))+elevation+.20944)/.490874;
        if(lift>0. && lift<1.){
          vec2 at=vec2(.5+atan(n.x,-n.z)*.1591549,1.-lift);
          vec3 range=texture2D(peaks,at).rgb;
          range=mix(range,range*vec3(1.12,.66,.54)+vec3(.045,.036,.091),dusk);
          vec3 mist=mix(haze,gold,dusk*forward*.56);
          range=mix(mist,range,smoothstep(.05,.64,lift)*.72);
          range+=gold*.004/(1.014-glow)*dusk;
          gl_FragColor.rgb=mix(gl_FragColor.rgb,range,texture2D(peaksAlpha,at).r*smoothstep(.0,.16,lift));
        }
        #endif
        #include <colorspace_fragment>
      }`
  }));
  sky.frustumCulled=false;
  sky.renderOrder=999;
  scene.add(sky);
  return noise;
}

// Sweep the height field along the sunlight vector once. Even a distant
// ridgeline outside the camera shadow map can put a valley in shade.
export function reliefShadows(world,light){
  const {columns}=world, field=new Float32Array(columns*901);
  const sx=Math.sign(light.x),sz=Math.sign(light.z);
  // Both resort suns follow integer grid directions. Walk every
  // intersecting ray, starting at its sun-facing edge.
  const east=Math.abs(light.x)>Math.abs(light.z);
  const stride=Math.round(east?Math.abs(light.x/light.z):Math.abs(light.z/light.x));
  const rise=20*stride*light.y/Math.max(Math.abs(light.x),Math.abs(light.z));
  const offset=east?stride*sx+columns*sz:sx+stride*columns*sz;
  const rows=east?columns:901, span=east?901:columns;
  for(let i=0;i<rows;i++){
    const along=(east?sx:sz)>0?rows-1-i:i;
    for(let j=0;j<span;j++){
      const u=east?along:j, v=east?j:along, cross=j+(east?sz:sx);
      const k=u+columns*v;
      const h=world.ground((u-450)*20,(v-450)*20);
      field[k]=i<stride||cross<0||cross>=span?h:Math.max(h,field[k+offset]-rise);
    }
  }
  return (x,z,y)=>{
    const u=Math.max(0,Math.min(columns-1.001,x/20+450)),v=Math.max(0,Math.min(899.999,z/20+450));
    const a=u%1,b=v%1,k=Math.floor(u)+columns*Math.floor(v);
    const top=(field[k]*(1-a)+field[k+1]*a)*(1-b)+(field[k+columns]*(1-a)+field[k+columns+1]*a)*b;
    return T.MathUtils.smoothstep(top-y,0,18);
  };
}

export function alpineSnow(noise,shade){
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  mat.defines={};
  if(kit.ready)mat.defines.SCULPTED=1;
  if(shade)mat.defines.ALPINE=1;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.grain={value:noise};
    shader.uniforms.elapsed=noise.userData.elapsed;
    if(shade){
      shader.uniforms.shelter={value:shade.map};
      shader.uniforms.shelterOrigin={value:shade.origin};
      shader.uniforms.boots={value:shade.boots};
      shader.uniforms.snowSession=shade.session||{value:0};
    }
    if(kit.ready){
      const m=kit.maps;
      Object.assign(shader.uniforms,{
        groomed:{value:m.snow_groomed_normal},drifts:{value:m.snow_powder_normal},cuts:{value:m.snow_cuts},
        banks:{value:m.snow_banks},
        cliff:{value:m.cliff_color},cliffRelief:{value:m.cliff_normal}
      });
    }
    shader.vertexShader=`
      attribute vec4 piste;
      varying vec4 pisteInfo;
      varying vec3 snowPos;
      #ifdef ALPINE
        attribute float sunlight;
        attribute float grooming;
        attribute float drift;
        uniform float snowSession;
        varying vec3 exposure;
      #endif
    `+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      pisteInfo=piste;
      #ifdef ALPINE
        // Level out before the switch to 20 m cells at least 400 m away.
        float bank=drift*(1.-smoothstep(180.,360.,distance(position.xz,cameraPosition.xz)));
        bank*=snowSession>1.5?${driftScale(2)}:snowSession>.5?${driftScale(1)}:1.;
        transformed.y+=bank;
        exposure=vec3(sunlight,grooming,bank);
      #endif
      snowPos=transformed;`);
    shader.fragmentShader=`
      uniform sampler2D grain;
      uniform float elapsed;
      varying vec4 pisteInfo;
      varying vec3 snowPos;
      float noiseAt(vec2 st){return texture2D(grain,st/256.).r-.5;}
      #ifdef ALPINE
        uniform sampler2D shelter;
        uniform vec2 shelterOrigin;
        uniform vec4 boots;
        uniform float snowSession;
        varying vec3 exposure;
      #endif
      #ifdef SCULPTED
      uniform sampler2D groomed, drifts, cuts, banks, cliff, cliffRelief;
      // Transform tangent-space slopes to the surface, even where an
      // oblique piste runs across the gradient of the mountain.
      vec3 bend(vec3 n,vec3 q0,vec3 q1,vec2 uv,vec2 slope){
        vec2 a=dFdx(uv),b=dFdy(uv);
        vec3 u=cross(q1,n)*a.x+cross(n,q0)*b.x, v=cross(q1,n)*a.y+cross(n,q0)*b.y;
        float size=max(dot(u,u),dot(v,v));
        return normalize(n+(u*slope.x+v*slope.y)*inversesqrt(max(size,1.e-16)));
      }
      #endif
    `+shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      vec2 p=snowPos.xz;
      float depth=length(vViewPosition);
      float trail=clamp(pisteInfo.z,0.,1.), powder=1.-trail;
      float shaped=max(0.,pisteInfo.z-1.);
      float sheet=noiseAt(p*.073), patchwork=noiseAt(p*.24);
      float drift=sheet*.18+patchwork*.092+noiseAt(p*1.27)*.053;
      float glint=0., crag=0., ice=0., sunlightMask=1.;
      vec2 folds=vec2(p.x*.75+p.y*.55,-snowPos.y+.18*p.x-.15*p.y);
      // The spread of the old ski cuts is independent of the grooming
      // lanes. Crossings keep their scuffs, even when piste UVs change.
      vec2 worn=mat2(.91,-.415,.415,.91)*p;
      worn.x+=1.2*noiseAt(worn*.11);
      vec2 turns=mat2(.975,.222,-.222,.975)*p;
      turns.x+=2.*noiseAt(turns*.065);
      vec2 lane=pisteInfo.xy;
      float stable=1.;
      #ifdef ALPINE
        stable=smoothstep(.07,.92,exposure.y);
      #endif
      // Finer parallel grooves on the piste, broader raked takeoffs. Use
      // derivatives to suppress shimmering at grazing angles and crossings.
      lane.x*=mix(1.34,.98,shaped);
      float groom=trail*stable*(1.-smoothstep(.016,.05,fwidth(lane.x)));
      float crystal=noiseAt(p*72.);
      float frost=noiseAt(p*20.7);
      float nearSnow=1.-smoothstep(27.,89.,depth);
      float grainy=crystal*.22+frost*.17+noiseAt(p*5.7)*.11;
      vec3 base=normal;
      float polish=0., churn=0., cover=0., wear=1., flutes=1.;
      #ifdef ALPINE
        // Use the two scales sampled by snowAt. Hard scraped patches and
        // soft piles exchange places on the same line as the rider turns.
        float activeSnow=(1.-shaped)*(1.-smoothstep(96.,230.,depth));
        float fleck=.64*sheet+.36*patchwork;
        vec3 aspect=base*mat3(viewMatrix);
        float cold=clamp(.22+(snowPos.y-1750.)/1900.-.62*aspect.z,0.,1.);
        if(snowSession>1.5){
          cover=activeSnow*trail*(.55+.24*fleck+.10*cold);
          wear-=.92*activeSnow;
          flutes-=.94*activeSnow;
        }else if(snowSession>.5){
          float firm=smoothstep(-.025,.25,fleck+.22*(cold-.5)+.32*(1.-aspect.y));
          polish=activeSnow*trail*firm;
          churn=activeSnow*trail*(.87-.46*cold)*(1.-firm);
          wear+=.59*activeSnow;
          flutes-=.89*activeSnow;
        }else{
          wear-=.45*activeSnow;
          flutes+=.12*activeSnow;
        }
        groom*=flutes;
        diffuseColor.rgb*=1.-polish*vec3(.29,.19,.085)+cover*vec3(.060,.052,.044);
      #endif
      #ifdef SCULPTED
        vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition);
        vec3 facing=abs(base*mat3(viewMatrix));
        float turnX=smoothstep(.35,.65,facing.x/(facing.x+facing.z+.0001));
        vec2 faceX=vec2(p.y,-snowPos.y), faceZ=vec2(p.x,-snowPos.y);
        vec3 wind=texture2D(drifts,p/6.).rgb;
        vec3 slab=texture2D(drifts,p/51.).rgb;
        vec3 comb=texture2D(groomed,lane/3.).rgb;
        float rakeFade=1.-smoothstep(.012,.036,fwidth(lane.x));
        float rake=sin(lane.x*104.71976+.24*sheet);
        float rippleLight=.5+.5*cos(lane.x*104.71976+.24*sheet);
        vec3 rut=texture2D(cuts,worn/24.).rgb;
        vec3 carve=texture2D(cuts,turns/vec2(28.,33.)+.34).rgb;
        float ruts=(rut.b-.315)*.82+(carve.b-.315)*.88;
        float cut=trail*nearSnow*(1.-shaped)*wear;
        float beaten=smoothstep(.03,.34,ruts);
        float depthFade=1.-smoothstep(55.,540.,depth);
        float strength=nearSnow*(.47+powder*1.04+1.23*cover+.74*churn);
        groom*=(1.-beaten)*smoothstep(-.51,.1,noiseAt(p*.39)+.24*frost);
        vec2 windNorm=(wind.xy-.5)*strength+(slab.xy-.5)*(.21+1.05*powder)*depthFade;
        // The tall, windward crests break over a bank of softer,
        // wind-packed snow. A second scale avoids a uniform wavelength.
        vec2 curl=vec2(p.x+.35*p.y,p.y-.35*p.x);
        vec3 crust=texture2D(drifts,curl/vec2(13.,3.2)).rgb;
        windNorm+=vec2(.34,.72)*(crust.xy-.5)*nearSnow*powder;
        #ifdef ALPINE
          // A soft windward shoulder and a steeper lee lip. Rotate the two
          // scales independently so the smaller folds break across the bank.
          float fresh=smoothstep(.0,.11,exposure.z)*powder+.67*cover;
          vec2 ripple=mat2(.8,-.6,.6,.8)*p;
          vec2 shift=vec2(noiseAt(p*.097),noiseAt(p*.092+18.));
          vec3 bank=texture2D(banks,(p+shift*1.6)/12.).rgb;
          vec3 roll=texture2D(banks,(ripple-shift*1.9)/vec2(21.,16.)+.28).rgb;
          // Broken ridges pushed aside by ski edges. The crust normal
          // follows the same narrow, oblique ridges as the shading.
          float piles=churn*(1.-smoothstep(24.,80.,depth));
          float clumps=smoothstep(.22,.69,crust.b+.27*patchwork+.17*frost);
          diffuseColor.rgb*=1.+piles*((clumps-.52)*vec3(.79,.62,.44)-.05);
          normal=bend(base,q0,q1,curl,(crust.xy-.5)*vec2(2.28,-2.28)*piles);
          windNorm*=1.-fresh*.72;
          float hollow=.56*bank.b+.44*roll.b;
          diffuseColor.rgb*=1.+fresh*((hollow-.44)*vec3(.87,.64,.34)+.26*(exposure.z-.21)*powder);
          normal=bend(normal,q0,q1,p,(bank.xy-.5)*vec2(2.1,-2.1)*fresh);
          normal=bend(normal,q0,q1,ripple,(roll.xy-.5)*vec2(1.2,-1.2)*fresh);
          // A shallow pocket of compressed powder with a raised, broken rim.
          vec2 foot=p-boots.xy;
          float reach=dot(foot,boots.zw);
          float rim=length(foot-.43*reach*boots.zw)+.28*grainy;
          float dent=(1.-smoothstep(.23,.48,rim))-.28*(1.-smoothstep(.0,.13,abs(rim-.52)));
          diffuseColor.rgb*=1.-vec3(.48,.36,.19)*dent*fresh*dot(boots.zw,boots.zw);
        #endif
        normal=bend(normal,q0,q1,p,windNorm*vec2(1.,-1.));
        normal=bend(normal,q0,q1,worn,(rut.xy-.5)*vec2(.96,-.96)*cut);
        normal=bend(normal,q0,q1,turns,(carve.xy-.5)*vec2(1.09,-1.09)*cut);
        vec2 relief=(comb.xy-.5)*groom*.54;
        relief.x+=.066*rake*rakeFade*groom;
        float ribs=rakeFade*groom*(1.-rippleLight);
        diffuseColor.rgb*=1.-ribs*ribs*vec3(.17,.13,.075);
        normal=bend(normal,q0,q1,lane,relief*vec2(1.,-1.));
        float bounce=(comb.b-.5)*groom*.54+(wind.b-.5)*strength*.5+(slab.b-.5)*.32*powder;
        diffuseColor.rgb*=1.+bounce-vec3(.39,.30,.18)*ruts*cut;
        normal=normalize(mix(normal,base,.69*polish));
        ice=max(polish,beaten*cut);
        #ifdef ALPINE
          // Steep faces expose fractured bedding at two distinct scales.
          float rock=noiseAt(folds*.13)+.58*noiseAt(folds*.7)+.25*noiseAt(folds*2.2);
          float bedding=texture2D(cliffRelief,folds/203.).g-.5;
          float ribslope=noiseAt(p*.031+.72*rock);
          float spur=noiseAt(p*.091+1.5*ribslope);
          float ledge=pisteInfo.w+rock*.23+bedding*.42+.21*ribslope+.13*spur;
          crag=smoothstep(.125,.295,ledge)*smoothstep(.0,.084,pisteInfo.w);
          // Snow fingers in steep gullies share the broad rock strata.
          float flank=smoothstep(.03,.24,pisteInfo.w);
          normal=normalize(normal+mat3(viewMatrix)*vec3(ribslope,.45*bedding,spur)*flank*.35);
          diffuseColor.rgb*=1.+flank*vec3(.52,.44,.28)*(ribslope+.39*spur);
          vec3 stone=mix(texture2D(cliff,faceZ/24.).rgb,texture2D(cliff,faceX/24.).rgb,turnX);
          vec3 broad=texture2D(cliff,folds/203.).rgb;
          stone=mix(stone,broad,.14+.66*smoothstep(50.,750.,depth))*(.65+rock*.65);
          vec2 rx=texture2D(cliffRelief,faceX/24.).xy*2.-1., rz=texture2D(cliffRelief,faceZ/24.).xy*2.-1.;
          normal=bend(normal,q0,q1,faceX,rx*vec2(1.,-1.)*crag*turnX);
          normal=bend(normal,q0,q1,faceZ,rz*vec2(1.,-1.)*crag*(1.-turnX));
          diffuseColor.rgb=mix(diffuseColor.rgb,stone*vec3(.72,.81,.94),crag);
        #endif
      #else
        crag=smoothstep(.12,.38,pisteInfo.w+drift);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.19,.235,.31)*(.68+drift),crag);
        diffuseColor.rgb*=1.+cos(lane.x*104.72)*.06*groom;
      #endif
      float ridge=abs(fract(lane.x/4.86+.5)-.5);
      float seam=(smoothstep(.004,.015,ridge)-smoothstep(.018,.036,ridge))*.061;
      float mogul=sin(lane.y*1.93+sin(lane.x*1.62)*1.5)*cos(lane.x*1.61+drift)*.23;
      float lines=(seam-.112*exp(-ridge*140.)+.018*cos(lane.x*1.293))*trail*(1.-shaped)*flutes;
      diffuseColor.rgb*=1.+drift*(.42+.69*powder)+nearSnow*(grainy+stable*(lines+mogul*max(0.,-pisteInfo.z)));
      // Crystals live in the snow, not on the screen. The viewing angle
      // changes which of them light up as we pass.
      float flash=sin(57.*dot(normalize(vViewPosition)*mat3(viewMatrix),vec3(.6,.4,.7))+36.*frost);
      glint=smoothstep(.284,.46,crystal)*smoothstep(.63,.98,flash)*(1.-smoothstep(6.,27.,depth));
      #ifdef ALPINE
        vec2 local=(p-shelterOrigin)/512.;
        float shade=texture2D(shelter,local).r*(1.-smoothstep(.38,.48,length(local-.5)));
        vec2 driftWind=p-vec2(4.,1.4)*elapsed;
        float cloud=noiseAt(driftWind*.0018)+.53*noiseAt(driftWind*.0041);
        sunlightMask=exposure.x*(1.-.65*smoothstep(.07,.53,cloud))*(1.-shade*.70);
        diffuseColor.rgb*=1.-shade*vec3(.31,.24,.14);
        if(snowSession>1.5)sunlightMask*=.69;
        if(pisteInfo.w<0.){
          float water=smoothstep(.15,.83,-pisteInfo.w);
          vec3 lake=snowPos.y<1900.?vec3(.025,.19,.28)*(1.+drift):vec3(.59,.83,.94)+drift*.28;
          diffuseColor.rgb=mix(diffuseColor.rgb,lake,water);
          ice=water;
        }
      #endif
    `).replace('#include <opaque_fragment>',`
      // Keep mountain occlusion out of the skylight. Hard pack has a
      // tighter forward reflection than powder, with a soft rim at grazing angles.
      vec3 direct=reflectedLight.directDiffuse*sunlightMask;
      vec3 indirect=reflectedLight.indirectDiffuse;
      #if NUM_DIR_LIGHTS > 0
        vec3 eye=normalize(vViewPosition);
        float grazing=1.-max(0.,dot(base,eye));
        float halfCos=clamp(dot(normal,normalize(eye+directionalLights[0].direction)),0.,1.);
        float sheen=pow(halfCos,24.)*.12+pow(halfCos,100.)*ice*.35;
        float spec=sheen+1.24*glint+.1*grazing*grazing;
        // A polished base reflects a strip of sky at glancing angles.
        indirect+=polish*vec3(.065,.098,.14)*grazing*grazing;
        spec+=pow(halfCos,38.)*polish*.6;
        // Ice grains scatter light towards an observer facing the sun.
        float against=pow(max(0.,dot(-eye,directionalLights[0].direction)),5.);
        float velvet=against*(.23+.46*powder)+.065*grazing;
        direct*=1.+(spec+velvet)*(1.-crag);
        indirect*=mix(vec3(.76,.89,1.13),vec3(1.),sunlightMask);
        indirect+=vec3(.011,.026,.043)*(1.-crag)*grazing;
      #endif
      outgoingLight=direct*.87+indirect;
      #if defined(ALPINE) && defined(USE_FOG)
        // Low cloud catches the sun in the valley. Keep peaks above
        // the inversion clear, and feather both edges on the foothills.
        float valley=1.-smoothstep(1580.,2440.,snowPos.y+240.*cloud);
        float haze=valley*smoothstep(320.,3600.,depth);
        outgoingLight=mix(outgoingLight,fogColor,haze*.31);
      #endif
      // Snow close to the camera has the highest contrast. Air between
      // successive ridges lifts the valleys before exponential distance fog.
      #if defined(ALPINE) && defined(USE_FOG)
        float airDepth=1.-exp(-depth*.000060);
        outgoingLight=mix(outgoingLight,fogColor,airDepth*(.74+.26*valley));
      #endif
      #include <opaque_fragment>
    `);
  };
  return mat;
}
