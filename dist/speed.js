import { valleyLight } from './valley.js';
import { temporalResolve } from './temporal.js';
import * as T from './vendor/three.module.js';

// Speed is always in m/s. Preserve actual travel time and progressively bring
// the camera closer to the snow as the rider accelerates through 80 and 100.
const smooth=(v,a,b)=>T.MathUtils.smoothstep(v,a,b);
export const paceAt=speed=>.23*smooth(speed,5,18)+.37*smooth(speed,15,24)+.40*smooth(speed,21,30);

export function lens(mode,pace,portrait){
  const back=[5.18,.22,3.8,10][mode],rise=[2.14,1.56,1.92,4.7][mode];
  const base=mode===1?87:mode===0?51:mode===3?55:57;
  return {
    back:mode===1?back:back*(1-.28*pace),
    rise:rise*(1-(mode===1?.12:.38)*pace),
    fov:base+(portrait?9:0)+(mode===1?7:22)*pace
  };
}

// A short virtual shutter projects the snow's motion from the depth buffer.
// Keep the rider, trail ahead and distant landmarks legible at full speed.
export function speedPass(renderer,light,tier,noise){
  const hdr=tier>0&&renderer.extensions.has('EXT_color_buffer_float');
  const bloom=hdr&&tier>=2;
  // Half-float rendering and multisampling have separate device limits.
  const gl=renderer.getContext();
  const msaa=tier>=2&&gl.getInternalformatParameter(gl.RENDERBUFFER,hdr?gl.RGBA16F:gl.SRGB8_ALPHA8,gl.SAMPLES)?.some(n=>n>=2);
  const frame=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1),
    type:hdr?T.HalfFloatType:T.UnsignedByteType,samples:msaa?2:0});
  if(!hdr)frame.texture.colorSpace=T.SRGBColorSpace;
  const screen=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const size=new T.Vector2(),previous=new T.Matrix4();
  let ready=false;
  const vertexShader=`
    varying vec2 coord;
    void main(){coord=uv; gl_Position=vec4(position.xy,0.,1.);}
  `;
  // Extract light above diffuse snow white at quarter resolution. Blurring
  // only the excess keeps the piste texture sharp and dark goggles dark.
  const glow=bloom?new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false}):null;
  const highlights=new T.Scene();
  const uniforms={
    colorMap:{value:frame.texture},glowMap:{value:glow?.texture},pixel:{value:new T.Vector2()},depthMap:{value:frame.depthTexture},
    toLastFrame:{value:new T.Matrix4()},clip:{value:new T.Vector2()},shutter:{value:0},focus:{value:new T.Vector2()},
    projection:{value:new T.Vector2()},sun:{value:new T.Vector3()},helmet:{value:false},storm:{value:false},
    toneMappingExposure:{value:1.04},evening:{value:noise?.userData.sky?.sundown.value||0}
  };
  const geometry=new T.PlaneGeometry(2,2);
  const history=bloom&&noise?.userData.lightFloor?temporalResolve(geometry,vertexShader,uniforms):null;
  const shafts=bloom&&noise?.userData.lightFloor?valleyLight(noise,geometry,vertexShader,uniforms.projection):null;
  if(shafts)Object.assign(uniforms,{
    iceMap:{value:shafts.target.textures[0]},sunMap:{value:shafts.target.textures[1]},
    sundown:noise.userData.sky.sundown,beamDir:{value:new T.Vector3()}
  });
  const shader=new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,toneMapped:false,vertexShader,
    defines:{...(tier>0?{CONTACT:1}:{}),...(bloom?{BLOOM:1}:{}),...(shafts?{SHAFTS:1}:{}),...(history?{TEMPORAL:1}:{})},
    fragmentShader:`
      #include <tonemapping_pars_fragment>
      varying vec2 coord;
      uniform sampler2D colorMap, depthMap, glowMap;
      uniform vec2 pixel;
      uniform vec2 clip, focus, projection;
      uniform vec3 sun;
      uniform float shutter,evening;
      uniform mat4 toLastFrame;
      uniform bool helmet,storm;
      #ifdef SHAFTS
        uniform sampler2D iceMap,sunMap;
        uniform vec3 beamDir;
        uniform float sundown;
      #endif
      float distanceAt(vec2 uv){
        float z=texture2D(depthMap,uv).r;
        return 1./mix(clip.x,clip.y,z);
      }
      // Opposite samples cancel on a sloping plane. Keep only the
      // nearby surfaces that actually block skylight in a crevice.
      float shelter(vec2 axis,float radius,float depth){
        vec2 shift=axis*projection*(radius/depth);
        vec2 dz=depth-vec2(distanceAt(coord+shift),distanceAt(coord-shift));
        vec2 slope=dz*inversesqrt(radius*radius+dz*dz);
        float fade=1.-smoothstep(1.7,4.2,max(abs(dz.x),abs(dz.y))/radius);
        return max(0.,slope.x+slope.y-.12)*fade;
      }
      void main(){
        float depth=distanceAt(coord);
        vec4 color=texture2D(colorMap,coord);
        if(shutter>0.){
          // Reproject this surface into the previous camera. A lateral carve
          // and a straight fall line sweep the piste in different directions.
          vec3 here=vec3((coord-.5)/projection,-1.)*depth;
          vec4 prior=toLastFrame*vec4(here,1.);
          vec2 motion=.5+.5*prior.xy/max(.01,prior.w)-coord;
          float edge=smoothstep(.08,.51,length((coord-focus)*vec2(1.15,.94)));
          float lockOn=smoothstep(.2,.48,1./depth)*(1.-smoothstep(.08,.21,abs(coord.x-.5)));
          if(helmet)lockOn=1.-smoothstep(.94,2.1,depth);
          // Preserve the line of sight to signs, riders and the skyline.
          float weight=mix(.16,1.,edge)*(1.-lockOn)*(1.-.94*smoothstep(4.,24.,depth));
          // The wearer is marked in the spare alpha channel of the HDR
          // buffer. Keep the board sharp and its colours out of the trail.
          weight*=clamp(2.-color.a,0.,1.);
          vec2 span=motion*min(shutter*weight,.021/max(.0001,length(motion)));
          if(dot(span,span)>.00000036){
            vec3 sum=color.rgb;
            float total=1.;
            // Stagger the samples, or a bright grain leaves a row of dots.
            float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
            for(int i=-3;i<=3;i++){
              if(i==0)continue;
              vec4 tap=texture2D(colorMap,coord+span*((float(i)+jitter)/6.));
              float w=clamp(2.-tap.a,0.,1.);
              sum+=tap.rgb*w;
              total+=w;
            }
            color.rgb=sum/total;
          }
        }
        float wearer=clamp(color.a-1.,0.,1.);
        // Falling flakes lower alpha by their own cover. They write no
        // depth, so without this the mist behind would hide them too.
        float flake=storm?clamp(1.-color.a,0.,1.):0.;
        color.a=storm?1.:min(1.,color.a);
        #ifdef CONTACT
        if(depth<260.){
          float r=clamp(.0025*depth,.02,.28);
          float ao=shelter(vec2(.96,.28),r,depth)+shelter(vec2(-.28,.96),1.6*r,depth)
                  +shelter(vec2(.59,.81),3.7*r,depth)+shelter(vec2(-.81,.59),5.4*r,depth);
          color.rgb*=1.-min(.36,ao*.116)*(1.-smoothstep(85.,260.,depth))*vec3(1.,.89,.76);
        }
        #endif
        // Only open sky can feed the sun shafts. Follow light through the
        // gaps in ridges and branches without picking up bright foreground
        // snow, helmet stripes or white buildings.
        vec2 delta=(sun.xy-coord)/projection;
        float halo=max(0.,1.-length(delta)*2.1);
        if(sun.z<0. && halo>0.&&!storm){
          float air=0.;
          float phase=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          for(int i=1;i<=8;i++){
            vec2 uv=mix(coord,sun.xy,(float(i)-phase)*.108);
            vec2 inset=min(uv,1.-uv);
            float visible=smoothstep(.0,.018,min(inset.x,inset.y))*step(.99999997,texture2D(depthMap,uv).r);
            air+=visible*smoothstep(.63,1.,texture2D(colorMap,uv).r);
          }
          float reach=.19+.81*smoothstep(8.,330.,depth);
          color.rgb+=mix(vec3(1.,.88,.70),vec3(1.,.54,.18),evening)*air*halo*halo*.036*reach;
        }
        #ifdef BLOOM
          vec2 offset=vec2(4.5,1.5)*pixel;
          vec4 haloLight=texture2D(glowMap,coord)*2.;
          haloLight+=texture2D(glowMap,coord+offset)+texture2D(glowMap,coord-offset);
          offset=vec2(-1.5,4.5)*pixel;
          haloLight+=texture2D(glowMap,coord+offset)+texture2D(glowMap,coord-offset);
          // Use the luminance carried with the bloom to retain small changes
          // across bright ribs. Ignore silhouettes and dark clothing.
          float average=haloLight.a/6.;
          float y=dot(color.rgb,vec3(.2126,.7152,.0722));
          float difference=(y-average)/(.16+average);
          float textureContrast=smoothstep(.22,.82,y)*(1.-smoothstep(.15,.43,abs(difference)));
          color.rgb*=1.+difference*textureContrast*.78;
          color.rgb+=haloLight.rgb*.019;
        #endif
        #ifdef SHAFTS
        if(depth>100.&&!storm){
          vec3 ray=vec3((coord-.5)/projection,-1.);
          float inverseLength=inversesqrt(dot(ray,ray));
          float range=depth/inverseLength;
          vec4 t=clamp((range-vec4(0.,1000.,2800.,5400.))/vec4(1000.,1800.,2600.,3400.),0.,1.);
          vec4 layers=t-vec4(t.yzw,0.);
          float mass=dot(texture2D(iceMap,coord),layers);
          float lit=dot(texture2D(sunMap,coord),layers)/(mass+.001);
          float angle=max(0.,dot(ray*inverseLength,beamDir));
          float forward=pow(angle,8.);
          float strength=(1.-exp(-mix(.000114,.000172,sundown)*mass))*smoothstep(100.,820.,range);
          vec3 shade=mix(vec3(.026,.081,.19),vec3(.061,.035,.117),sundown);
          vec3 light=mix(vec3(.34,.50,.76),vec3(.38,.21,.33),sundown);
          light+=mix(vec3(1.,.96,.89),vec3(1.,.42,.12),sundown)*(.085+.93*forward+.011/(1.021-angle));
          color.rgb=mix(color.rgb,mix(shade,light,lit*lit),strength);
        }
        #endif
        // Visibility drops through successive layers of airborne crystals.
        if(storm){
          float mist=1.-exp(-.0017*depth);
          // The cloud is brightest near the snow it hangs over.
          vec3 diffuse=mix(vec3(.54,.64,.77),vec3(.30,.37,.47),smoothstep(.42,1.,coord.y));
          color.rgb=mix(color.rgb,diffuse,mist*.91*(1.-flake));
        }
        vec2 lens=coord-.5;
        color.rgb*=1.-.42*dot(lens,lens);
        // One scene-linear fit, after aerial perspective and bloom. Daylight
        // keeps sunlit snow near white and rolls off only the glints. The
        // evening keeps the softer ACES shoulder for its alpenglow.
        vec3 radiance=max(color.rgb,vec3(0.));
        radiance+=vec3(.005,.007,.010)*(1.-smoothstep(.0,.11,dot(radiance,vec3(.21,.72,.07))));
        float dusk=storm?0.:evening;
        float soft=storm?1.:mix(.45,1.,evening);
        color.rgb=mix(NeutralToneMapping(radiance*1.40),
          ACESFilmicToneMapping(radiance*(storm?1.12:mix(1.65,1.,evening))),soft);
        float luma=dot(color.rgb,vec3(.2126,.7152,.0722));
        // Sunlight is warm, but the brightest snow should still read white.
        // Leave strong colours alone, or a yellow jacket would bleach in the sun.
        if(!storm){
          float high=max(color.r,max(color.g,color.b)),low=min(color.r,min(color.g,color.b));
          float pale=1.-smoothstep(.12,.35,(high-low)/max(high,.001));
          color.rgb=mix(color.rgb,vec3(luma)*vec3(1.012,1.,.982),(1.-evening)*.62*pale*smoothstep(.58,.86,luma));
        }
        color.rgb=mix(vec3(luma),color.rgb,1.015+.092*smoothstep(.45,.87,luma));
        color.rgb+=luma*(1.-luma)*mix(vec3(-.018,.006,.020),vec3(.038,.002,-.019),dusk);
        color.rgb+=vec3(.002,.003,.006)*(1.-smoothstep(.0,.09,luma));
        if(helmet){
          // A lightly amber lens with a cool reflected sky at grazing angles.
          // Leave the middle neutral so piste colours remain easy to read.
          vec2 uv=2.*abs(lens);
          float border=dot(uv*uv,uv*uv);
          float rim=border+.19*max(0.,1.-uv.x*4.)*max(0.,1.-coord.y*7.);
          color.rgb*=mix(vec3(1.),vec3(1.025,.99,.915),smoothstep(.02,.85,border));
          color.rgb+=vec3(.014,.028,.052)*smoothstep(.68,1.14,border);
          color.rgb=mix(color.rgb,vec3(.012,.021,.036),.90*smoothstep(1.01,1.24,rim));
        }
        color.rgb=clamp(color.rgb,0.,1.);
        #ifdef TEMPORAL
          // The history stores perceptual colour and a logarithmic depth.
          // Zero reserves the animated wearer, who moves independently.
          gl_FragColor=sRGBTransferOETF(color);
          gl_FragColor.a=wearer>.025?0.:min(1.,log2(2.+depth)/16.);
        #else
          gl_FragColor=color;
          #include <colorspace_fragment>
        #endif
        float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        gl_FragColor.rgb+=(dither-.5)/255.;
      }
    `
  });
  const quad=new T.Mesh(geometry,shader);
  quad.frustumCulled=false;screen.add(quad);
  if(bloom){
    const material=new T.ShaderMaterial({
      vertexShader,uniforms:{colorMap:uniforms.colorMap,pixel:uniforms.pixel},
      depthTest:false,depthWrite:false,
      fragmentShader:`
        varying vec2 coord;
        uniform vec2 pixel;
        uniform sampler2D colorMap;
        vec4 bright(vec2 at){
          vec3 c=texture2D(colorMap,at).rgb;
          float luma=dot(c,vec3(.2126,.7152,.0722));
          return vec4(min(vec3(3.),c*smoothstep(1.02,1.85,luma)),min(3.,luma));
        }
        void main(){
          vec4 light=vec4(0.);
          for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
            light+=bright(coord+pixel*vec2(float(i),float(j))*2.);
          }
          gl_FragColor=light/9.;
        }`
    });
    highlights.add(new T.Mesh(quad.geometry,material));
  }
  return {
    frame,
    adaptLight(light,dt,reset){
      const current=uniforms.toneMappingExposure.value, target=1.04+.26*(1-light);
      // Recover bright detail quickly on emerging from shade. Adapt more
      // gradually on entering a shadow so the transition remains legible.
      const rate=target<current?5.2:1.75;
      uniforms.toneMappingExposure.value=reset?target:target+(current-target)*Math.exp(-dt*rate);
    },
    compile(){
      if(history)renderer.setRenderTarget(history.target);
      renderer.compile(screen,camera);
      renderer.setRenderTarget(null);
      if(history)renderer.compile(history.scene,camera);
      if(bloom)renderer.compile(highlights,camera);
      if(shafts)renderer.compile(shafts.scene,camera);
    },
    render(scene,eye,pace,turn,helmet=false,storm=false,dt=0){
      renderer.getDrawingBufferSize(size);
      const continuous=ready&&dt>0&&dt<.1&&frame.width===size.x&&frame.height===size.y&&
        uniforms.helmet.value===helmet&&uniforms.storm.value===storm;
      frame.setSize(size.x,size.y);
      uniforms.shutter.value=continuous?.0105*smooth(pace,0,.36)/dt:0;
      uniforms.helmet.value=helmet;
      uniforms.storm.value=storm;
      uniforms.clip.value.set(1/eye.near,1/eye.far);
      uniforms.focus.value.set(.5+.06*turn,.58);
      renderer.setRenderTarget(frame);
      renderer.render(scene,eye);
      uniforms.toLastFrame.value.multiplyMatrices(previous,eye.matrixWorld);
      previous.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse);
      ready=true;
      if(bloom){
        uniforms.pixel.value.set(1/size.x,1/size.y);
        glow.setSize(Math.ceil(size.x/4),Math.ceil(size.y/4));
        renderer.setRenderTarget(glow);
        renderer.render(highlights,camera);
      }
      const projection=eye.projectionMatrix.elements;
      uniforms.projection.value.set(.5*projection[0],.5*projection[5]);
      const sun=uniforms.sun.value.copy(light).transformDirection(eye.matrixWorldInverse);
      if(shafts&&!storm){
        uniforms.beamDir.value.copy(sun);
        shafts.render(renderer,camera,eye,size);
      }
      if(history)history.target.setSize(size.x,size.y);
      renderer.setRenderTarget(history?history.target:null);
      if(sun.z<0.){
        sun.x=.5-sun.x*uniforms.projection.value.x/sun.z;
        sun.y=.5-sun.y*uniforms.projection.value.y/sun.z;
      }
      renderer.render(screen,camera);
      if(history)history.resolve(renderer,camera,continuous);
    },
    dispose(){history?.dispose();shafts?.dispose();glow?.dispose();highlights.children[0]?.material.dispose();frame.dispose();quad.geometry.dispose();shader.dispose();}
  };
}
