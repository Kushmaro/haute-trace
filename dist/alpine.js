import * as T from './vendor/three.module.js';
import { driftScale, snowGrain } from './snow-conditions.js';
import { cloudLayer, mountainAir, cloudVolume, cloudBank } from './atmosphere.js';
import { hasAlps } from './horizon.js';
import { kit } from './kit.js';
import { snowShadows } from './sun-shadow.js';

// One tile of noise supplies snow crystals, broken rock and high clouds.
export function snowNoise(light=new T.Vector3(-64,34,-32),evening=false){
  const noise=new T.DataTexture(snowGrain,256,256,T.RedFormat);
  noise.magFilter=T.LinearFilter;
  noise.minFilter=T.LinearMipmapLinearFilter;
  noise.generateMipmaps=true;
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.userData.elapsed={value:0};
  noise.userData.parallax={value:true};
  noise.userData.sky={skySun:{value:light.clone().normalize()},sundown:{value:Number(!!evening)}};
  noise.needsUpdate=true;
  return noise;
}

export function atmosphere(scene,light,evening,arcade=false){
  const noise=snowNoise(light,evening);
  const clouds=cloudVolume();
  noise.userData.samples={value:9};
  noise.addEventListener('dispose',()=>clouds.dispose());
  const sky=new T.Mesh(new T.SphereGeometry(10000,40,22),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{...noise.userData.sky,elapsed:noise.userData.elapsed,grain:{value:noise},haze:{value:scene.fog.color},
      cloudCells:{value:clouds},samples:noise.userData.samples,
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
      uniform vec3 haze;
      uniform sampler2D grain;
      uniform float elapsed;
      ${cloudLayer}
      #ifdef PEAKS
      uniform sampler2D peaks, peaksAlpha;
      #endif
      ${cloudBank}
      void main(){
        vec3 n=normalize(ray);
        float h=max(.0,n.y);
        float dusk=sundown;
        float glow=clamp(dot(n,skySun),0.,1.);
        float forward=pow(glow,6.);
        vec3 high=mix(vec3(.002,.016,.063),vec3(.023,.037,.155),dusk);
        vec3 blue=mix(vec3(.009,.106,.315),vec3(.146,.146,.390),dusk);
        vec3 edge=mix(vec3(.58,.82,1.04),vec3(1.18,.342,.102),dusk);
        // Less air overhead on the high glacier. Keep the low horizon
        // bright as the view passes through the valley atmosphere.
        float summit=smoothstep(1550.,3300.,cameraPosition.y);
        vec3 sky=mix(high,blue,exp(-h*3.1));
        sky=mix(sky,edge,exp(-h*mix(12.+6.*summit,9.,dusk)));
        vec2 p=cloudUV(cameraPosition,n);
        vec3 gold=mix(vec3(1.,.95,.85),vec3(1.,.46,.13),dusk);
        vec3 white=mix(vec3(1.),vec3(1.,.59,.36),dusk);
        // Long, fine streaks on a higher, faster-moving deck.
        vec2 shear=.21*vec2(vapour(p*.44+3.),vapour(p*.63-19.));
        vec2 wind=vec2(p.x+.32*p.y,p.y*3.)-.003*elapsed;
        float veil=cloudField(wind*.52+5.+shear)+.22*vapour(wind*7.);
        sky=mix(sky,white,.28*smoothstep(.08,.51,veil)*smoothstep(.015,.23,h));
        sky+=gold*(forward*.069+.006/(1.009-glow));
        float visible=1.;
        if(h>.024){
          vec4 layer=cumulus(n,p,forward);
          float mass=smoothstep(.024,.163,h)*(.66+.34*smoothstep(.105,.4,h));
          visible=mix(1.,layer.a,mass);
          sky=sky*visible+layer.rgb*mass;
        }
        // Resolve solar disc and surrounding aureole separately. Computing
        // separation from the ray difference retains precision at the limb.
        vec3 delta=n-skySun;
        float angle2=dot(delta,delta);
        float disc=1.-smoothstep(.000032,.000066,angle2);
        vec3 corona=mix(vec3(1.,.85,.62),vec3(1.,.51,.13),dusk);
        sky+=visible*(corona*(.00068/(.00033+angle2)+.16*exp(-angle2*116.))
          +vec3(1.,.83,.56)*disc*12.);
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
export function reliefShadows(world,light,noise){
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
  // Along each vertical column the sun can only see above this surface.
  // A 16 m step is smaller than the penumbra used by the aerial pass.
  if(noise){
    const ceiling=new Uint8Array(field.length);
    for(let i=0;i<ceiling.length;i++)ceiling[i]=Math.min(255,Math.round(field[i]/16));
    const lightFloor=new T.DataTexture(ceiling,columns,901,T.RedFormat);
    lightFloor.unpackAlignment=1;
    lightFloor.minFilter=lightFloor.magFilter=T.LinearFilter;
    lightFloor.needsUpdate=true;
    noise.addEventListener('dispose',()=>lightFloor.dispose());
    noise.userData.lightFloor=lightFloor;
  }
  return (x,z,y)=>{
    const u=Math.max(0,Math.min(columns-1.001,x/20+450)),v=Math.max(0,Math.min(899.999,z/20+450));
    const a=u%1,b=v%1,k=Math.floor(u)+columns*Math.floor(v);
    const top=(field[k]*(1-a)+field[k+1]*a)*(1-b)+(field[k+columns]*(1-a)+field[k+columns+1]*a)*b;
    return T.MathUtils.smoothstep(top-y,0,18);
  };
}

// One set per scene, shared between near tiles, horizon strips and park
// geometry. The original bitmap belongs to the cached resort.
export function mountainMaps(world,noise){
  const {hillLight,treeCover,columns}=world;
  noise.userData.deck={baseFrame:{value:new T.Matrix4()},nearBoard:{value:false}};
  const maps=noise.userData.terrain={};
  if(hillLight)maps.hillLight=new T.Texture(hillLight);
  if(treeCover?.pixels)maps.woods=new T.DataTexture(treeCover.pixels,columns-1,900,T.RedFormat);
  for(const map of Object.values(maps)){
    map.flipY=false;
    map.magFilter=T.LinearFilter;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.generateMipmaps=true;
    map.needsUpdate=true;
    noise.addEventListener('dispose',()=>map.dispose());
  }
  noise.userData.span=new T.Vector2((columns-1)*20,18000);
}

export function alpineSnow(noise,shade){
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  mat.defines={};
  if(kit.ready)mat.defines.SCULPTED=1;
  if(shade)mat.defines.ALPINE=1;
  const maps=shade&&noise.userData.terrain;
  if(maps?.hillLight)mat.defines.SURVEY=1;
  if(maps?.woods)mat.defines.WOODLAND=1;
  mat.onBeforeCompile=shader=>{
    snowShadows(shader);
    shader.uniforms.grain={value:noise};
    shader.uniforms.elapsed=noise.userData.elapsed;
    if(shade){
      Object.assign(shader.uniforms,noise.userData.sky);
      shader.uniforms.mapSpan={value:noise.userData.span};
      for(const [name,map] of Object.entries(maps||{}))shader.uniforms[name]={value:map};
      shader.uniforms.shelter={value:shade.map};
      shader.uniforms.shelterOrigin={value:shade.origin};
      shader.uniforms.wearMap={value:shade.wear?.map};
      shader.uniforms.wearOrigin={value:shade.wear?.origin};
      shader.uniforms.mistOrigin={value:shade.wear?.mist};
      shader.uniforms.boots={value:shade.boots};
      Object.assign(shader.uniforms,noise.userData.deck);
      shader.uniforms.snowSession=shade.session||{value:0};
    }
    if(kit.ready){
      const m=kit.maps;
      Object.assign(shader.uniforms,{
        parallax:noise.userData.parallax,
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
        uniform sampler2D hillLight,woods;
        uniform vec2 mapSpan;
        ${cloudLayer}
        ${mountainAir}
        uniform vec2 shelterOrigin;
        uniform sampler2D wearMap;
        uniform vec2 wearOrigin,mistOrigin;
        uniform vec4 boots;
        uniform mat4 baseFrame;
        uniform bool nearBoard;
        uniform float snowSession;
        varying vec3 exposure;
      #endif
      // Scatter one flat crystal through each cell of snow. It flashes only
      // while its face lines up between the sun and the eye.
      float facets(vec2 at,float cell,vec3 halfway,vec3 up){
        vec2 q=at/cell, id=floor(q);
        vec3 r=fract(mod(id.xyx,1021.)*vec3(.1031,.1030,.0973)+cell*7.31);
        r+=dot(r,r.yzx+33.33);
        r=fract((r.xxy+r.yzz)*r.zyx);
        vec3 face=normalize(up+vec3(r.x-.5,0.,r.y-.5)*1.9);
        float flash=smoothstep(.986,.998,dot(face,halfway));
        vec2 off=q-id-.3-.4*fract(r.zx*17.);
        return flash*step(.35,r.z)*smoothstep(.27,.10,length(off));
      }
      #ifdef SCULPTED
      uniform sampler2D groomed, drifts, cuts, banks, cliff, cliffRelief;
      uniform bool parallax;
      // Take gradients before branching so a snowy pixel next to a cliff
      // or crossing a track can skip the other surface's texture reads.
      mat2 gradients(vec2 uv){return mat2(dFdx(uv),dFdy(uv));}
      vec3 readSurface(sampler2D tex,vec2 uv,mat2 span){
        return textureGrad(tex,uv,span[0],span[1]).rgb;
      }
      // Transform tangent-space slopes to the surface, even where an
      // oblique piste runs across the gradient of the mountain.
      vec3 bend(vec3 n,vec3 q0,vec3 q1,mat2 span,vec2 slope){
        vec2 a=span[0],b=span[1];
        vec3 u=cross(q1,n)*a.x+cross(n,q0)*b.x, v=cross(q1,n)*a.y+cross(n,q0)*b.y;
        float size=max(dot(u,u),dot(v,v));
        return normalize(n+(u*slope.x+v*slope.y)*inversesqrt(max(size,1.e-16)));
      }
      // The blue channel in the crossed tracks records pressure. A dark
      // deposit stands above the plane, a compressed rut falls below it.
      float cutHeight(float pressure){
        return (.315-pressure)*(pressure>.315?.033:.081);
      }
      #endif
    `+shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      vec2 p=snowPos.xz;
      float depth=length(vViewPosition);
      float trail=clamp(pisteInfo.z,0.,1.), powder=1.-trail;
      float shaped=max(0.,pisteInfo.z-1.);
      float sheet=noiseAt(p*.073), patchwork=noiseAt(p*.24);
      float drift=sheet*.18+patchwork*.092+noiseAt(p*1.27)*.053;
      float crag=0., ice=0., sunlightMask=1.;
      float crest=0., cavity=0., lee=0.;
      // The spread of the old ski cuts is independent of the grooming
      // lanes. Crossings keep their scuffs, even when piste UVs change.
      const mat2 oldCuts=mat2(.91,-.415,.415,.91);
      const mat2 newCuts=mat2(.975,.222,-.222,.975);
      vec2 worn=oldCuts*p;
      worn.x+=1.2*noiseAt(worn*.11);
      vec2 turns=newCuts*p;
      turns.x+=2.*noiseAt(turns*.065);
      vec2 lane=pisteInfo.xy;
      float stable=1.;
      #ifdef ALPINE
        stable=smoothstep(.07,.92,exposure.y);
      #endif
      // Finer parallel grooves on the piste, broader raked takeoffs. Use
      // derivatives to suppress shimmering at grazing angles and crossings.
      lane.x*=mix(1.34,.98,shaped);
      // The comb outlives its ribs. Once they shrink below a pixel the
      // piste keeps its sheen, and each pass of the groomer its own tone.
      float laneSpan=fwidth(lane.x), combing=trail*stable*(1.-shaped);
      float groom=trail*stable*(1.-smoothstep(.016,.05,laneSpan));
      float crystal=noiseAt(p*72.);
      float frost=noiseAt(p*20.7);
      float nearSnow=1.-smoothstep(27.,89.,depth);
      float grainy=crystal*.22+frost*.17+noiseAt(p*5.7)*.11;
      vec3 base=normal;
      #if defined(SURVEY) || defined(WOODLAND)
        vec2 mapUV=(p+9000.)/mapSpan;
        vec2 boundary=min(mapUV,1.-mapUV)*mapSpan;
        float mapWeight=smoothstep(.0,230.,min(boundary.x,boundary.y))*(1.-shaped);
      #endif
      #ifdef SURVEY
        // Cosine-weighted sky, direct irradiance and wind-scoured rock.
        // Fade into the survey beyond the close, dynamic shadow map.
        vec3 hill=texture2D(hillLight,mapUV).rgb;
        float mapped=mapWeight*smoothstep(82.,280.,depth);
      #endif
      float polish=0., churn=0., cover=0., wear=1., flutes=1.;
      float traffic=0.;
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
        // A passing edge scuffs the comb, repeated braking exposes a
        // smooth blue base. The pressure mask moves in whole texels.
        vec2 contactUv=(p-wearOrigin)/96.;
        float scuffed=texture2D(wearMap,contactUv*vec2(1.,.8)).r;
        // Powder scatters direct sunlight before it reaches the snow.
        vec2 puff=clamp((p-mistOrigin)/16.,.0078125,.9921875);
        float mistShade=texture2D(wearMap,puff*vec2(.25,.2)+vec2(0.,.8)).r;
        diffuseColor.rgb*=1.-mistShade*vec3(.72,.54,.31);
        traffic=scuffed*(1.-smoothstep(27.,35.,depth))*(1.-shaped);
        float scrape=smoothstep(.15,.83,traffic)*trail;
        flutes*=1.-smoothstep(.0,.44,traffic);
        churn+=traffic*(1.-scrape)*.85;
        cover*=1.-traffic;
        polish=mix(polish,.94,scrape);
        groom*=flutes;
        combing*=clamp(flutes,0.,1.);
        diffuseColor.rgb*=1.-traffic*vec3(.18,.12,.065);
        diffuseColor.rgb*=1.-polish*vec3(.29,.19,.085)+cover*vec3(.060,.052,.044);
      #endif
      #ifdef SCULPTED
        vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition);
        // World space anchors the grain. Differentiate locally: a millimetre
        // of rounding on a distant 9 km coordinate would stipple the normals.
        vec3 localPos=-vViewPosition*mat3(viewMatrix);
        vec2 relative=localPos.xz;
        // Offset by the height intersected along the eye ray. The 3D
        // displacement of the larger wind slab is already in the mesh.
        vec3 eyeRay=normalize(vViewPosition);
        float rise=dot(eyeRay,base);
        float closeUp=parallax?1.-smoothstep(8.,24.,depth):0.;
        vec2 lateral=((eyeRay-base*rise)*mat3(viewMatrix)).xz*(closeUp/max(.48,rise));
        mat2 footprint=gradients(relative);
        vec3 facing=abs(base*mat3(viewMatrix));
        float turnX=smoothstep(.35,.65,facing.x/(facing.x+facing.z+.0001));
        vec2 faceX=vec2(p.y,-snowPos.y), faceZ=vec2(p.x,-snowPos.y);
        // Shear the old wind slab under the grain. The long ridges break
        // up over the contours rather than repeating at the tile interval.
        vec2 warped=p+vec2(sheet,noiseAt(p*.087+36.))*2.35;
        vec3 wind=texture2D(drifts,warped/6.).rgb;
        vec3 slab=texture2D(drifts,(p+.43*warped.yx)/57.).rgb;
        // The tiller wanders by a few centimetres. Drift the comb across
        // the pass without letting the snow grain move with the camera.
        vec2 cord=lane+vec2(.082*sheet+.054*patchwork,.8*sheet);
        mat2 rake=gradients(lane),teeth=gradients(cord/3.);
        vec3 comb=vec3(.5);
        if(groom>0.)comb=readSurface(groomed,cord/3.,teeth);
        if(closeUp*groom>.01&&abs(determinant(footprint))>1.e-10){
          vec2 offset=rake*inverse(footprint)*lateral*(comb.b-.5)*.017;
          // Widen the footprint by 47% to filter the foreshortened side of a tooth.
          comb=readSurface(groomed,(cord+offset)/3.,rake*.49);
        }
        vec3 filled=vec3(.5,.5,.315),rut=filled,carve=filled;
        vec2 span=vec2(28.,33.);
        mat2 first=gradients(worn/24.),second=gradients(turns/span);
        if(trail*nearSnow>0.){
          rut=readSurface(cuts,worn/24.,first);
          carve=readSurface(cuts,turns/span+.34,second);
          // Avoid a second fetch for untouched snow between marks.
          if(closeUp*abs(rut.b-.315)>.017)
            rut=readSurface(cuts,(worn+oldCuts*lateral*cutHeight(rut.b))/24.,oldCuts*footprint/24.);
          if(closeUp*abs(carve.b-.315)>.017)
            carve=readSurface(cuts,(turns+newCuts*lateral*cutHeight(carve.b))/span+.34,
              mat2(newCuts*footprint[0]/span,newCuts*footprint[1]/span));
        }
        // Wind fills the two generations of tracks at different rates.
        // Fade both the trough and its normal across each drift.
        rut=mix(filled,rut,smoothstep(-.36,.06,sheet-.46*patchwork));
        carve=mix(filled,carve,smoothstep(-.37,.11,-sheet-.52*patchwork));
        float ruts=(rut.b-.315)*.82+(carve.b-.315)*.88;
        float cut=trail*nearSnow*(1.-shaped)*wear*(1.-.75*traffic);
        float beaten=smoothstep(.03,.34,ruts)*nearSnow;
        float depthFade=1.-smoothstep(55.,540.,depth);
        float strength=nearSnow*(.43+powder*.34+.80*cover+.74*churn);
        float combed=smoothstep(-.38,.13,sheet+.54*patchwork+.17*frost);
        groom*=(1.-beaten)*(.29+.77*combed);
        vec2 windNorm=(wind.xy-.5)*strength+(slab.xy-.5)*(.21+.48*powder)*depthFade;
        // The tall, windward crests break over a bank of softer,
        // wind-packed snow. A second scale avoids a uniform wavelength.
        vec2 curl=vec2(p.x+.35*p.y,p.y-.35*p.x);
        vec3 crust=texture2D(drifts,curl/vec2(13.,3.2)).rgb;
        windNorm+=vec2(.12,.20)*(crust.xy-.5)*nearSnow*powder;
        #ifdef ALPINE
          // A soft windward shoulder and a steeper lee lip. Rotate the two
          // scales independently so the smaller folds break across the bank.
          float fresh=smoothstep(.0,.11,exposure.z)*powder*(1.-.86*traffic)+.67*cover;
          vec2 ripple=mat2(.8,-.6,.6,.8)*p;
          vec2 shift=vec2(noiseAt(p*.097),noiseAt(p*.092+18.));
          vec2 bankUV=(p+shift*1.6)/12.;
          vec2 rollUV=(ripple-shift*1.9)/vec2(21.,16.)+.28;
          mat2 bankGrad=gradients(bankUV),rollGrad=gradients(rollUV);
          vec3 bank=vec3(.5),roll=vec3(.5);
          if(fresh>0.){
            bank=readSurface(banks,bankUV,bankGrad);
            roll=readSurface(banks,rollUV,rollGrad);
          }
          if(closeUp*fresh>.01){
            float height=(bank.b-.416)*.36+(roll.b-.416)*.14;
            vec2 offset=lateral*height*fresh;
            bankUV+=offset/12.;
            bank=readSurface(banks,bankUV,footprint/12.);
            vec3 shifted=readSurface(drifts,(warped+offset)/6.,footprint/6.);
            windNorm+=(shifted.xy-wind.xy)*strength;
            wind=shifted;
          }
          // Broken ridges pushed aside by ski edges. The crust normal
          // follows the same narrow, oblique ridges as the shading.
          float piles=min(1.,churn)*(1.-smoothstep(24.,80.,depth));
          float clumps=smoothstep(.22,.69,crust.b+.27*patchwork+.17*frost);
          diffuseColor.rgb*=1.+piles*((clumps-.52)*vec3(.94,.74,.53)-.065);
          normal=bend(base,q0,q1,mat2(1.,-.35,.35,1.)*footprint,(crust.xy-.5)*vec2(2.28,-2.28)*piles);
          windNorm*=1.-fresh*.64;
          float hollow=.56*bank.b+.44*roll.b;
          float pockets=smoothstep(.2,.53,hollow+.09*frost);
          // A short sun ray through the displaced bank. A high neighbour
          // shelters the trough. A falling lip lets light through the snow.
          float trace=fresh*nearSnow;
          if(trace>.01){
            float ahead=readSurface(banks,bankUV+skySun.xz*(.29/12.),footprint/12.).b;
            float thickness=.36*(ahead-bank.b)*fresh-.29*dot(aspect,skySun)/max(.45,aspect.y);
            lee=trace*smoothstep(-.012,.059,thickness);
            crest=trace*smoothstep(.41,.68,bank.b)*smoothstep(.0,.13,-thickness);
          }
          cavity=fresh*(1.-pockets);
          diffuseColor.rgb*=1.+fresh*((hollow-.44)*vec3(.62,.46,.20)+.26*(exposure.z-.21)*powder
            -(1.-pockets)*vec3(.10,.068,.026));
          normal=bend(normal,q0,q1,footprint,(bank.xy-.5)*vec2(1.05,-1.05)*fresh);
          normal=bend(normal,q0,q1,mat2(.8,-.6,.6,.8)*footprint,(roll.xy-.5)*vec2(.86,-.86)*fresh);
          // At junctions a groomer crosses the old corduroy. Run the
          // broken final pass in a fixed direction near the fall line,
          // fading before a change of heading instead of stretching UVs.
          float crossover=trail*(1.-stable)*(1.-shaped)*flutes*(1.-beaten)*nearSnow;
          if(crossover>.01){
            float angle=atan(aspect.x,aspect.z+1.e-6)*2.546479;
            float pass=floor(angle+.5);
            float c=cos(pass*.3926991),s=sin(pass*.3926991);
            mat2 across=mat2(c,s,-s,c);
            mat2 change=across*footprint;
            vec2 track=across*p+vec2(.068*sheet+.049*patchwork,.73*sheet);
            float width=abs(change[0].x)+abs(change[1].x);
            float marks=crossover*(1.-smoothstep(.013,.041,width))*smoothstep(.016,.14,length(aspect.xz));
            marks*=1.-smoothstep(.26,.5,abs(angle-pass));
            vec3 crossing=readSurface(groomed,track/3.,change/3.);
            windNorm+=across*(crossing.xy-.5)*.39*marks;
            diffuseColor.rgb*=1.+(crossing.b-.55)*.44*marks;
          }
          // A shallow pocket of compressed powder with a raised, broken rim.
          vec2 foot=p-boots.xy;
          float reach=dot(foot,boots.zw);
          float rim=length(foot-.43*reach*boots.zw)+.28*grainy;
          float dent=(1.-smoothstep(.23,.48,rim))-.28*(1.-smoothstep(.0,.13,abs(rim-.52)));
          diffuseColor.rgb*=1.-vec3(.48,.36,.19)*dent*fresh*dot(boots.zw,boots.zw);
        #endif
        normal=bend(normal,q0,q1,footprint,windNorm*vec2(1.,-1.));
        normal=bend(normal,q0,q1,oldCuts*footprint,(rut.xy-.5)*vec2(.96,-.96)*cut);
        normal=bend(normal,q0,q1,newCuts*footprint,(carve.xy-.5)*vec2(1.09,-1.09)*cut);
        // Softened ribs and chipped edges come from the same pressed
        // surface. A rut in the trough receives less bounced skylight.
        vec2 relief=(comb.xy-.5)*groom*.82;
        float ribs=clamp((.51-comb.b)*3.,0.,1.)*groom;
        cavity=max(cavity,max(ribs*ribs,beaten*cut));
        crest=max(crest,smoothstep(.035,.21,-ruts)*cut);
        diffuseColor.rgb*=1.-ribs*ribs*vec3(.14,.11,.064);
        normal=bend(normal,q0,q1,rake,relief*vec2(1.,-1.));
        // Carry the wind slab out past the fine grain, letting exposure
        // and the broad, oblique ridges take over from individual teeth.
        float bounce=(comb.b-.5)*groom*.67+(wind.b-.5)*strength*.5+
          (slab.b-.5)*(.14*powder+depthFade*(1.-nearSnow)*.20);
        diffuseColor.rgb*=1.+bounce-vec3(.53,.40,.25)*ruts*cut;
        normal=normalize(mix(normal,base,.69*polish));
        ice=max(polish,beaten*cut);
        #ifdef ALPINE
          // Project across the dominant face of each outcrop. A single
          // diagonal projection collapses into stripes on parallel walls.
          vec2 bendRock=vec2(noiseAt(p*.0082),noiseAt(p*.013+35.));
          float ribslope=noiseAt(p*.031+bendRock);
          float spur=noiseAt(p*.091+1.5*ribslope);
          vec2 fault=44.*bendRock+vec2(ribslope,spur)*6.;
          vec2 ledgeX=(faceX+fault)/vec2(167.,158.);
          vec2 ledgeZ=(faceZ-fault.yx)/vec2(194.,171.);
          float rock=.9*ribslope+.56*spur+.47*sheet+.32*patchwork;
          float bedding=mix(texture2D(cliffRelief,ledgeZ).g,texture2D(cliffRelief,ledgeX).g,turnX)-.5;
          float ledge=pisteInfo.w+rock*.25+bedding*.42+.21*bendRock.y;
          crag=smoothstep(.103,.302,ledge)*smoothstep(.0,.084,pisteInfo.w);
          #ifdef SURVEY
            float bed=max(hill.b,pisteInfo.w*1.14);
            float outcrop=smoothstep(.118,.49,bed+rock*.33+bedding*.48+.20*bendRock.y);
            crag=mix(crag,outcrop*smoothstep(.0,.075,bed),mapped*.84);
          #endif
          // A lip visibly raised out of the survey is snow, even above
          // weathered bedrock. Leave a broken edge as it thins out.
          crag*=1.-smoothstep(.013,.083,exposure.z+.017*patchwork);
          float flank=smoothstep(.03,.24,pisteInfo.w);
          normal=normalize(normal+mat3(viewMatrix)*vec3(ribslope,.45*bedding,spur)*flank*.41);
          diffuseColor.rgb*=1.+flank*vec3(.56,.47,.30)*(ribslope+.39*spur);
          faceX=(faceX+fault*.113)/24.;
          faceZ=(faceZ-fault.yx*.113)/24.;
          mat2 gradX=gradients(faceX),gradZ=gradients(faceZ);
          mat2 broadX=gradients(ledgeX),broadZ=gradients(ledgeZ);
          mat2 wallX=gradients(vec2(localPos.z,-localPos.y)),wallZ=gradients(vec2(localPos.x,-localPos.y));
          if(crag>0.){
            vec3 stone=mix(readSurface(cliff,faceZ,gradZ),readSurface(cliff,faceX,gradX),turnX);
            vec3 broad=mix(readSurface(cliff,ledgeZ,broadZ),readSurface(cliff,ledgeX,broadX),turnX);
            stone=mix(stone,broad,.14+.61*smoothstep(50.,750.,depth))*(.63+rock*.55);
            vec2 rx=readSurface(cliffRelief,faceX,gradX).xy*2.-1., rz=readSurface(cliffRelief,faceZ,gradZ).xy*2.-1.;
            normal=bend(normal,q0,q1,wallX,rx*vec2(1.,-1.)*crag*turnX);
            normal=bend(normal,q0,q1,wallZ,rz*vec2(1.,-1.)*crag*(1.-turnX));
            diffuseColor.rgb=mix(diffuseColor.rgb,stone*vec3(.72,.81,.94),crag);
          }
        #endif
      #else
        crag=smoothstep(.12,.38,pisteInfo.w+drift);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.19,.235,.31)*(.68+drift),crag);
        diffuseColor.rgb*=1.+cos(lane.x*104.72)*.06*groom;
      #endif
      float ridge=abs(fract(lane.x/4.86+.5)-.5);
      float seam=(smoothstep(.004,.015,ridge)-smoothstep(.018,.036,ridge))*.061;
      float pass=sin(lane.x*.64627);
      pass=clamp(pass*3.2,-1.,1.)*(1.-smoothstep(.5,1.9,laneSpan))*smoothstep(4.,26.,depth);
      diffuseColor.rgb*=1.+pass*combing*vec3(.066,.052,.030);
      float mogul=sin(lane.y*1.93+sin(lane.x*1.62)*1.5)*cos(lane.x*1.61+drift)*.23;
      float lines=(seam-.112*exp(-ridge*140.)+.018*cos(lane.x*1.293))*trail*(1.-shaped)*flutes;
      diffuseColor.rgb*=1.+drift*(.42+.69*powder)+nearSnow*(grainy+stable*(lines+mogul*max(0.,-pisteInfo.z)));
      #ifdef ALPINE
        #ifdef WOODLAND
          // Beyond the individual crowns, resolve the forest as a textured
          // canopy. Preserve openings and break up the tree line with snow.
          float forest=texture2D(woods,mapUV).r*mapWeight;
          float cluster=noiseAt(p*.039+sheet);
          float crowns=noiseAt(p*.163+cluster);
          float grove=smoothstep(.08,.81,forest+.28*cluster+.19*crowns);
          grove*=smoothstep(145.,535.,depth)*(1.-smoothstep(2260.,2490.,snowPos.y));
          float cap=smoothstep(-.30,.65,crowns+.53*cluster+.26*sheet);
          vec3 stand=mix(vec3(.027,.059,.071),vec3(.37,.445,.53),cap*cap);
          diffuseColor.rgb=mix(diffuseColor.rgb,stand,grove);
          crag=max(crag,grove);
        #endif
        // Fine snow streams along the wind direction over exposed snow.
        // Two moving scales give the loose crystals a short breaking front.
        float loft=smoothstep(2120.,2770.,snowPos.y)*(1.-crag)*(1.-shaped);
        vec2 gust=mat2(.94,-.34,.34,.94)*p;
        float plume=noiseAt(vec2(gust.x-6.2*elapsed,gust.y)*vec2(.115,.68));
        float streak=noiseAt(vec2(gust.x-8.3*elapsed,gust.y)*vec2(.58,6.1));
        float veil=smoothstep(.16,.52,plume+.15*streak+.18*sheet);
        float lifting=loft*veil*smoothstep(1.,8.,depth)*(1.-smoothstep(38.,102.,depth));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.28,1.39,1.56),
          lifting*(.05+.13*powder+.19*cover)*(1.-polish));
      #endif
      // Fade isolated crystals into the broad lobe as a pixel grows
      // larger than a grain. Use local metre derivatives at all altitudes.
      vec2 grainSpan=fwidth((-vViewPosition*mat3(viewMatrix)).xz);
      float grainSize=max(grainSpan.x,grainSpan.y);
      float sparkle=(1.-smoothstep(.008,.025,grainSize))*smoothstep(.272,.43,crystal);
      #ifdef ALPINE
        vec2 local=(p-shelterOrigin)/512.;
        float shade=texture2D(shelter,local).r*(1.-smoothstep(.38,.48,length(local-.5)));
        shade*=.64+.36*smoothstep(18.,48.,depth);
        float directSky=(1.-cloudShadow(snowPos))*(1.-shade*.70);
        sunlightMask=exposure.x*directSky;
        diffuseColor.rgb*=1.-shade*vec3(.39,.32,.22);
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
        #ifdef SURVEY
          float detail=dot(normal-base,directionalLights[0].direction);
          float bevel=clamp(hill.g+detail*smoothstep(.0,.16,hill.g),0.,1.);
          vec3 light=directionalLights[0].color*diffuseColor.rgb*RECIPROCAL_PI;
          direct=mix(direct,light*bevel*directSky*(snowSession>1.5?.69:1.),mapped);
          float sky=clamp(hill.r,0.,1.);
          indirect*=mix(1.,.34+.76*sky*sky,mapWeight*smoothstep(24.,156.,depth));
        #endif
        vec3 eye=geometryViewDir, sun=directLight.direction;
        float grazing=1.-saturate(dot(base,eye));
        float against=pow(saturate(dot(-eye,sun)),5.);
        float loose=saturate(powder+cover+.65*churn);
        float snow=1.-crag;
        float lowSun=1.-smoothstep(.04,.63,dot(base,sun));
        float shadeLip=saturate(lee*.57+cavity*(.08+.22*lowSun))*snow;
        direct*=(1.-shadeLip)*(1.+snow*(against*(.19+.23*loose)+.10*grazing));
        indirect*=mix(vec3(.76,.89,1.13),vec3(1.),sunlightMask);
        indirect*=1.-vec3(.24,.17,.082)*cavity*snow;
        indirect+=vec3(.011,.026,.043)*snow*grazing;
        // GGX with wider slopes across the tiller than along it. Filter
        // the roughness using the normal variance within a pixel.
        vec3 dn=fwidth(normal);
        if(depth<230. && snow>.01){
          float fade=1.-smoothstep(85.,230.,depth);
          vec3 h=eye+sun;
          h*=inversesqrt(max(dot(h,h),1.e-6));
          float nh=saturate(dot(normal,h)), nl=saturate(dot(normal,sun)), nv=saturate(dot(normal,eye));
          float smoothIce=saturate(ice*.65+.35*polish);
          float alpha=mix(.34+.22*loose+.09*patchwork,.105,smoothIce);
          float a2=alpha*alpha+min(.16,.18*dot(dn,dn));
          float radial=1.-nh*nh;
          #ifdef SCULPTED
            vec3 across=cross(q1,normal)*rake[0].x+cross(normal,q0)*rake[1].x;
            float across2=pow2(dot(across,h))/max(1.e-16,dot(across,across));
            float spread=1.+.83*max(groom,.8*combing);
            radial=spread*max(.0,radial-across2)+across2/spread;
          #endif
          float distribution=a2*RECIPROCAL_PI/pow2(radial+nh*nh*a2);
          float visible=.5*nl/max(.025,mix(2.*nl*nv,nl+nv,alpha));
          float fresnel=.018+.982*pow(1.-saturate(dot(eye,h)),5.);
          float shine=distribution*visible*fresnel;
          // Glints are fixed to the slope and flash as the observer moves.
          float flash=dot(eye*mat3(viewMatrix),vec3(.6,.4,.7));
          float glint=sparkle*smoothstep(.42,.99,sin(29.*flash+13.*frost));
          // Beyond the single grains, light the few facets that happen to
          // face halfway to the sun. Cells grow with the pixel, so their
          // number on screen holds steady with distance.
          float level=log2(max(grainSize,.004)*2.6), octave=floor(level);
          vec3 halfway=h*mat3(viewMatrix), upward=base*mat3(viewMatrix);
          float stars=mix(facets(p,exp2(octave),halfway,upward),facets(p,exp2(octave+1.),halfway,upward),level-octave);
          stars*=(1.-smoothstep(26.,70.,depth))*(1.-.8*smoothIce)*(1.-max(cavity,traffic*.6));
          float spec=(shine/(1.+shine*2.7)+(.33*glint+22.*stars)*nl)*(1.-shadeLip);
          // The same shadowed sunlight reaches the thin lips of a drift
          // or the loose ridges beside an old cut, even on their lee face.
          float scatter=crest*(.018+.12*against)*(.3+.7*lowSun);
          vec3 beam=directLight.color*(sunlightMask*fade*snow);
          direct+=beam*(spec+vec3(.64,.87,1.)*scatter);
          #ifdef ALPINE
            vec3 mirror=reflect(-eye,normal)*mat3(viewMatrix);
            float horizon=1.-smoothstep(.0,.56,abs(mirror.y));
            vec3 skyStrip=mix(vec3(.33,.56,.94),vec3(1.,.51,.31),sundown*horizon);
            if(snowSession>1.5)skyStrip=vec3(.51,.61,.74);
            indirect+=skyStrip*((.047+.24*horizon)*pow2(1.-nv)*smoothIce*fade*snow);
          #endif
        }
      #endif
      #ifdef ALPINE
        // Occlude skylight at the actual contact patch. The short axis
        // turns onto the working edge, the other follows a raised shovel.
        if(nearBoard&&depth<16.){
          vec3 q=(baseFrame*vec4(snowPos,1.)).xyz;
          vec2 offset=max(abs(q.xz)-vec2(.115,.64),vec2(0.));
          float d=dot(offset,offset)+q.y*q.y;
          float seal=(1.-smoothstep(.0,.13,d))*(.46+.54/(1.+225.*d));
          direct*=1.-seal*vec3(.39,.32,.23);
          indirect*=1.-seal*vec3(.83,.74,.62);
        }
      #endif
      outgoingLight=direct*.84+indirect;
      #if defined(ALPINE) && defined(FOG_EXP2)
        outgoingLight=airLight(outgoingLight,snowPos,fogColor,fogDensity);
      #endif
      #include <opaque_fragment>
    `).replace('#include <fog_fragment>',`
      #if !defined(ALPINE) || !defined(FOG_EXP2)
        #include <fog_fragment>
      #endif
    `);
  };
  return mat;
}
