import * as T from './vendor/three.module.js';

// Speed is always in m/s. Preserve actual travel time and progressively bring
// the camera closer to the snow as the rider accelerates through 80 and 100.
const smooth=(v,a,b)=>T.MathUtils.smoothstep(v,a,b);
export const paceAt=speed=>.23*smooth(speed,5,18)+.37*smooth(speed,15,24)+.40*smooth(speed,21,30);

export function lens(mode,pace,portrait){
  const back=[5.55,.22,3.8,10][mode],rise=[2.5,1.56,1.92,4.7][mode];
  const base=mode===1?87:mode===3?55:57;
  return {
    back:mode===1?back:back*(1-.28*pace),
    rise:rise*(1-(mode===1?.12:.38)*pace),
    fov:base+(portrait?9:0)+(mode===1?7:22)*pace
  };
}

// A short virtual shutter projects the snow's motion from the depth buffer.
// Keep the rider, trail ahead and distant landmarks legible at full speed.
export function speedPass(renderer,light,phone){
  const frame=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1),samples:2});
  frame.texture.colorSpace=T.SRGBColorSpace;
  const screen=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const size=new T.Vector2();
  const uniforms={
    colorMap:{value:frame.texture},depthMap:{value:frame.depthTexture},
    clip:{value:new T.Vector2()},shutter:{value:0},focus:{value:new T.Vector2()},
    projection:{value:new T.Vector2()},sun:{value:new T.Vector3()},helmet:{value:false}
  };
  const shader=new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,defines:phone?{}:{CONTACT:1},
    vertexShader:`
      varying vec2 coord;
      void main(){coord=uv; gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D colorMap, depthMap;
      uniform vec2 clip, focus, projection;
      uniform vec3 sun;
      uniform float shutter;
      uniform bool helmet;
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
        float invDist=1./depth;
        vec2 ray=coord-focus;
        float edge=smoothstep(.16,.56,length(ray*vec2(1.17,.92)));
        // The equipment just below the camera travels with the rider.
        edge*=1.-smoothstep(.38,.60,invDist)*(1.-smoothstep(.085,.20,abs(coord.x-.5)));
        if(helmet)edge*=smoothstep(.95,2.1,depth);
        vec4 color=texture2D(colorMap,coord);
        float blur=min(.063,shutter*invDist)*edge;
        if(blur>.0007){
          vec2 stepUV=ray*(blur/6.);
          color*=2.;
          for(int i=1;i<=6;i++)color+=texture2D(colorMap,coord-stepUV*float(i));
          color*=.125;
        }
        #ifdef CONTACT
        if(depth<260.){
          float r=clamp(.0025*depth,.02,.28);
          float ao=shelter(vec2(.96,.28),r,depth)+shelter(vec2(-.28,.96),1.6*r,depth)
                  +shelter(vec2(.59,.81),3.7*r,depth)+shelter(vec2(-.81,.59),5.4*r,depth);
          color.rgb*=1.-min(.39,ao*.1)*(1.-smoothstep(85.,260.,depth))*vec3(1.,.89,.76);
        }
        #endif
        // A little forward scattering near the sun. Sample along the ray
        // so the ridgeline and trees break up the glare.
        vec2 delta=(sun.xy-coord)/projection;
        float halo=max(0.,1.-length(delta)*1.6);
        if(sun.z<0. && halo>0.){
          float air=0.;
          for(int i=1;i<=8;i++){
            vec2 uv=mix(coord,sun.xy,float(i)*.089);
            air+=smoothstep(.86,.99,texture2D(colorMap,uv).r);
          }
          color.rgb+=vec3(1.,.55,.22)*air*halo*halo*.025;
        }
        // Gentle contrast through the midtones and optical falloff at
        // the corners. The HUD is drawn separately and stays crisp.
        vec2 lens=coord-.5;
        color.rgb*=1.-.52*dot(lens,lens);
        color.rgb=mix(color.rgb,smoothstep(vec3(0.),vec3(1.),color.rgb),.2);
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
        gl_FragColor=color;
        #include <colorspace_fragment>
      }
    `
  });
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),shader);
  quad.frustumCulled=false;screen.add(quad);
  return {
    frame,
    compile(){renderer.compile(screen,camera);},
    render(scene,eye,pace,turn,helmet=false){
      renderer.getDrawingBufferSize(size);
      frame.setSize(size.x,size.y);
      uniforms.shutter.value=.31*pace;
      uniforms.helmet.value=helmet;
      uniforms.clip.value.set(1/eye.near,1/eye.far);
      uniforms.focus.value.set(.5+.06*turn,.58);
      renderer.setRenderTarget(frame);
      renderer.render(scene,eye);
      renderer.setRenderTarget(null);
      const projection=eye.projectionMatrix.elements;
      uniforms.projection.value.set(.5*projection[0],.5*projection[5]);
      const sun=uniforms.sun.value.copy(light).transformDirection(eye.matrixWorldInverse);
      if(sun.z<0.){
        sun.x=.5-sun.x*uniforms.projection.value.x/sun.z;
        sun.y=.5-sun.y*uniforms.projection.value.y/sun.z;
      }
      renderer.render(screen,camera);
    },
    dispose(){frame.dispose();quad.geometry.dispose();shader.dispose();}
  };
}
