import * as T from './vendor/three.module.js';
import { randomSeed } from './course.js';

// A volume of snow moving in world space. Wrap behind the eye, not at
// the edge of the viewport, so each flake has parallax as we ride past.
export function snowfall(scene,evening,phone){
  const count=phone?3200:10000,random=randomSeed(892);
  const position=new Float32Array(count*3);
  for(let i=0;i<position.length;i++)position[i]=random();
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(position,3));
  const uniforms={time:{value:0},pixels:{value:1},ride:{value:new T.Vector3()},tint:{value:new T.Color(evening?0xffdec5:0xf4faff)}};
  const snow=new T.Points(geometry,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    // Take alpha away under each flake. The final pass reads it as a mask
    // that keeps the storm mist behind the snow.
    blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
    vertexShader:`
      uniform float time,pixels;
      uniform vec3 ride;
      varying float opacity;
      varying vec3 streak;
      void main(){
        float phase=position.x*180.;
        float size=fract(position.z*14.);
        vec3 velocity=vec3(1.+.8*size,-1.1-.85*position.x,.43);
        vec3 p=position*vec3(29.,16.,29.)+velocity*time;
        p.xz+=vec2(.34*sin(time*1.6+phase),.25*cos(time*1.17+phase));
        vec3 period=vec3(29.,16.,29.);
        vec3 rel=mod(p-cameraPosition+.5*period,period)-.5*period;
        vec3 eye=mat3(viewMatrix)*rel;
        gl_Position=projectionMatrix*vec4(eye,1.);
        float d=length(rel);
        float px=pixels*projectionMatrix[1][1]*(.0032+.0118*size*size)/max(.8,d);
        opacity=smoothstep(.35,2.7,d)*(1.-smoothstep(8.,14.,d))*
          (1.-smoothstep(6.,8.,abs(rel.y)))*min(1.,px*.83);
        px=clamp(px,1.,26.);
        // Smear each flake along the path it crossed while the shutter was open.
        vec4 before=projectionMatrix*vec4(mat3(viewMatrix)*(rel-(velocity-ride)*.011),1.);
        vec2 trail=before.w>.1?.5*pixels*vec2(projectionMatrix[1][1]/projectionMatrix[0][0],1.)*
          (before.xy/before.w-gl_Position.xy/gl_Position.w):vec2(0.);
        float span=length(trail);
        trail*=min(1.,54./max(1.,span));
        span=min(span,54.);
        opacity*=sqrt(px/(px+.45*span));
        gl_PointSize=px+span;
        // Half the trail and the flake's radius, in units of the sprite.
        streak=vec3(trail*vec2(1.,-1.),px)/gl_PointSize;
      }`,
    fragmentShader:`
      uniform vec3 tint;
      varying float opacity;
      varying vec3 streak;
      void main(){
        vec2 v=gl_PointCoord*2.-1.;
        v-=streak.xy*clamp(dot(v,streak.xy)/max(1.e-5,dot(streak.xy,streak.xy)),-1.,1.);
        v/=streak.z;
        float a=1.-smoothstep(.07,1.,dot(v,v));
        gl_FragColor=vec4(tint*1.24,opacity*a*.88);
        #include <colorspace_fragment>
      }`
  }));
  snow.frustumCulled=false;
  snow.renderOrder=3;
  scene.add(snow);
  const travel=lensTravel(uniforms.ride.value);
  return (time,pixels,active,eye)=>{
    snow.visible=active;
    travel(time,eye);
    uniforms.time.value=time;
    uniforms.pixels.value=pixels;
  };
}

// How fast the lens moves through the air, by the ride's own clock so a
// rewind draws the same streaks. A cut leaves round flakes.
function lensTravel(ride){
  const last=new T.Vector3();
  let lastTime=0;
  return (time,eye)=>{
    const step=time-lastTime;
    if(step)ride.subVectors(eye,last).multiplyScalar(last.distanceTo(eye)<60*Math.abs(step)?1/step:0);
    last.copy(eye);
    lastTime=time;
  };
}

// Loose ice blows low across the slope. It hangs in the world, so it streams
// past the lens as the rider picks up speed.
export function groundDrift(scene,evening,phone){
  const count=phone?700:2200,random=randomSeed(417);
  const position=new Float32Array(count*3);
  for(let i=0;i<position.length;i++)position[i]=random();
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(position,3));
  const uniforms={time:{value:0},pixels:{value:1},strength:{value:0},ride:{value:new T.Vector3()},
    slope:{value:new T.Vector3()},lit:{value:new T.Color(evening?0xffe2c4:0xffffff)},shade:{value:new T.Color(evening?0x9480b2:0x7a9ccd)}};
  const grains=new T.Points(geometry,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time,pixels,strength;
      // The ground under the lens: its gradient, then its height.
      uniform vec3 ride,slope;
      varying float opacity,wisp;
      varying vec3 streak;
      void main(){
        const vec2 period=vec2(26.);
        float size=fract(position.y*23.), low=fract(position.y*7.);
        vec3 velocity=vec3(3.1+2.2*size,0.,1.3+.8*size);
        velocity.y=dot(velocity.xz,slope.xy);
        vec2 at=position.xz*period+velocity.xz*time;
        vec2 rel=mod(at-cameraPosition.xz+.5*period,period)-.5*period;
        // Gusts sweep across in bands instead of an even haze.
        vec2 world=rel+cameraPosition.xz;
        float gust=smoothstep(-.15,.8,sin(world.x*.21-time*.9+1.7*sin(world.y*.13))*sin(world.y*.17+world.x*.06-time*.4));
        // One in twelve is a soft wisp of powder instead of a grain.
        wisp=step(.917,fract(position.z*31.));
        float height=.05+(1.5-.9*wisp)*low*low*low+.12*sin(time*2.3+position.x*40.);
        vec3 p=vec3(rel.x,slope.z+dot(rel,slope.xy)+height-cameraPosition.y,rel.y);
        vec3 eye=mat3(viewMatrix)*p;
        gl_Position=projectionMatrix*vec4(eye,1.);
        float d=length(p);
        float px=pixels*projectionMatrix[1][1]*mix(.006+.017*size*size,.30+.45*size,wisp)/max(.8,d);
        opacity=strength*mix(.45+.55*gust,.12+.40*gust,wisp)*smoothstep(.7,2.2,d)*(1.-smoothstep(8.,12.5,d))*min(1.,px*.7);
        px=clamp(px,1.,mix(34.,420.,wisp));
        // Smear each grain along the path it crossed while the shutter was open.
        vec4 before=projectionMatrix*vec4(mat3(viewMatrix)*(p-(velocity-ride)*.010),1.);
        vec2 trail=before.w>.1?.5*pixels*vec2(projectionMatrix[1][1]/projectionMatrix[0][0],1.)*
          (before.xy/before.w-gl_Position.xy/gl_Position.w):vec2(0.);
        float span=length(trail);
        trail*=min(1.,90./max(1.,span));
        span=min(span,90.);
        opacity*=sqrt(px/(px+.3*span));
        gl_PointSize=px+span;
        streak=vec3(trail*vec2(1.,-1.),px)/gl_PointSize;
      }`,
    fragmentShader:`
      uniform vec3 lit,shade;
      varying float opacity,wisp;
      varying vec3 streak;
      void main(){
        vec2 v=gl_PointCoord*2.-1.;
        v-=streak.xy*clamp(dot(v,streak.xy)/max(1.e-5,dot(streak.xy,streak.xy)),-1.,1.);
        v/=streak.z;
        float a=1.-smoothstep(mix(.07,-.4,wisp),1.,dot(v,v));
        // A shaded underside lets a white grain show against white snow.
        gl_FragColor=vec4(mix(lit*1.3,shade,smoothstep(-.35,.6,v.y)),opacity*a);
        #include <colorspace_fragment>
      }`
  }));
  grains.frustumCulled=false;
  grains.renderOrder=3;
  scene.add(grains);
  const travel=lensTravel(uniforms.ride.value);
  return (time,pixels,speed,eye,top)=>{
    uniforms.strength.value=T.MathUtils.smoothstep(speed,5,12);
    grains.visible=speed>5;
    travel(time,eye);
    uniforms.time.value=time;
    uniforms.pixels.value=pixels;
    if(!grains.visible)return;
    const {x,z}=eye, at=(a,b)=>top(x+a,z+b);
    uniforms.slope.value.set((at(6,0)-at(-6,0))/12,(at(0,6)-at(0,-6))/12,at(0,0));
  };
}

// Wind lifts dry snow off exposed, convex crests. Anchor each stream to a
// real summit and let its loose end diffuse downwind over the lee slope.
export function spindrift(world,scene,noise,light){
  const anchors=[],h=world.ground;
  for(let z=-8900;z<8900;z+=110)for(let x=-8900;x<world.east-90;x+=110){
    const y=h(x,z);
    if(y<2400)continue;
    const lee=y-h(x+80,z+28),windward=y-h(x-80,z-28);
    if(lee<21||windward<8||Math.abs(h(x,z+30)-h(x,z-30))>30)continue;
    anchors.push(x,y,z,Math.min(1,(lee+windward)/115));
  }
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));
  geo.setAttribute('ridge',new T.InstancedBufferAttribute(new Float32Array(anchors),4));
  geo.instanceCount=anchors.length/4;
  const material=new T.ShaderMaterial({
    uniforms:{elapsed:noise.userData.elapsed,grain:{value:noise},sun:{value:light.clone().normalize()},
      snow:{value:new T.Color(world.forest?0xffd0b1:0xfffaff)}},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec4 ridge;
      uniform vec3 sun;
      varying vec2 uv0;
      varying float alpha,seed;
      void main(){
        vec3 delta=ridge.xyz-cameraPosition;
        float d=length(delta);
        if(d<=180.||d>=4200.){
          gl_Position=vec4(2.,2.,2.,1.);
          return;
        }
        seed=fract(.823*ridge.x+.382*ridge.z);
        vec3 ray=normalize(delta);
        float forward=pow(max(0.,dot(ray,sun)),3.);
        alpha=smoothstep(180.,530.,d)*(1.-smoothstep(2200.,4200.,d))*
          (.14+.31*forward)*ridge.w;
        uv0=uv;
        vec3 p=ridge.xyz+vec3(127.*(uv.x-.08),34.*(uv.y-.18),45.*(uv.x-.08))*(.8+seed);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float elapsed;
      uniform sampler2D grain;
      uniform vec3 snow;
      varying vec2 uv0;
      varying float alpha,seed;
      float plume(vec2 p){return texture2D(grain,p/256.).r;}
      void main(){
        // A multisampled edge can interpolate beyond the quad. Keep the
        // fractional power below in range even at a partially covered pixel.
        float x=clamp(uv0.x,0.,1.),y=uv0.y;
        vec2 p=vec2(4.*x-elapsed*.29,4.*y)+106.*seed;
        float billow=plume(p)+.46*plume(p*3.1)+.19*plume(p*7.9);
        float spread=.14+.46*x;
        float curl=abs(y-.19-.31*x-.12*(billow-.76));
        float a=smoothstep(.0,.13,x)*pow(1.-x,1.3)*(1.-smoothstep(.0,spread,curl));
        a*=smoothstep(.0,.14,y)*smoothstep(.27,1.15,billow);
        gl_FragColor=vec4(snow,alpha*a);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,material);
  mesh.frustumCulled=false;
  scene.add(mesh);
}
