import * as T from './vendor/three.module.js';
import { randomSeed } from './course.js';

// A volume of snow moving in world space. Wrap behind the eye, not at
// the edge of the viewport, so each flake has parallax as we ride past.
export function snowfall(scene,evening,phone){
  const count=phone?2600:6400,random=randomSeed(892);
  const position=new Float32Array(count*3);
  for(let i=0;i<position.length;i++)position[i]=random();
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(position,3));
  const uniforms={time:{value:0},pixels:{value:1},tint:{value:new T.Color(evening?0xffdec5:0xf4faff)}};
  const snow=new T.Points(geometry,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float time,pixels;
      varying float opacity;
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
        float px=pixels*projectionMatrix[1][1]*(.0023+.0074*size)/max(1.2,d);
        opacity=smoothstep(.35,2.7,d)*(1.-smoothstep(8.,14.,d))*
          (1.-smoothstep(6.,8.,abs(rel.y)))*min(1.,px*.83);
        gl_PointSize=clamp(px,1.,15.);
      }`,
    fragmentShader:`
      uniform vec3 tint;
      varying float opacity;
      void main(){
        vec2 v=gl_PointCoord*2.-1.;
        float a=1.-smoothstep(.07,1.,dot(v,v));
        gl_FragColor=vec4(tint*1.24,opacity*a*.88);
        #include <colorspace_fragment>
      }`
  }));
  snow.frustumCulled=false;
  snow.renderOrder=3;
  scene.add(snow);
  return (time,pixels,active)=>{
    snow.visible=active;
    uniforms.time.value=time;
    uniforms.pixels.value=pixels;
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
