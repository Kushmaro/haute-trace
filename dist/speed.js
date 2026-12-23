import * as T from './vendor/three.module.js';

// Speed is always in m/s. Preserve actual travel time and progressively bring
// the camera closer to the snow as the rider accelerates through 80 and 100.
const smooth=(v,a,b)=>T.MathUtils.smoothstep(v,a,b);
export const paceAt=speed=>.23*smooth(speed,5,18)+.37*smooth(speed,15,24)+.40*smooth(speed,21,30);

export function lens(mode,pace,portrait){
  const back=[6.15,.22,3.8,10][mode],rise=[3.05,1.56,1.92,4.7][mode];
  const base=mode===1?80:mode===3?55:57;
  return {
    back:mode===1?back:back*(1-.28*pace),
    rise:rise*(1-(mode===1?.12:.38)*pace),
    fov:base+(portrait?9:0)+(mode===1?13:22)*pace
  };
}

// A short virtual shutter projects the snow's motion from the depth buffer.
// Keep the rider, trail ahead and distant landmarks legible at full speed.
export function speedPass(renderer){
  const frame=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1),samples:2});
  const screen=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const size=new T.Vector2();
  const uniforms={
    colorMap:{value:frame.texture},depthMap:{value:frame.depthTexture},
    clip:{value:new T.Vector2()},shutter:{value:0},focus:{value:new T.Vector2()}
  };
  const shader=new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 coord;
      void main(){coord=uv; gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D colorMap, depthMap;
      uniform vec2 clip, focus;
      uniform float shutter;
      void main(){
        float z=texture2D(depthMap,coord).x;
        float invDist=(1.-z)/clip.x + z/clip.y;
        vec2 ray=coord-focus;
        float edge=smoothstep(.16,.56,length(ray*vec2(1.17,.92)));
        // The equipment just below the camera travels with the rider.
        edge*=1.-smoothstep(.38,.60,invDist)*(1.-smoothstep(.085,.20,abs(coord.x-.5)));
        vec2 stepUV=ray*(min(.079,shutter*invDist)*edge/6.);
        vec4 color=texture2D(colorMap,coord)*2.;
        for(int i=1;i<=6;i++){
          color+=texture2D(colorMap,coord-stepUV*float(i));
        }
        gl_FragColor=color*.125;
        #include <colorspace_fragment>
      }
    `
  });
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),shader);
  quad.frustumCulled=false;screen.add(quad);
  return {
    frame,
    compile(){renderer.compile(screen,camera);},
    render(scene,eye,pace,turn){
      if(pace<.09)return renderer.render(scene,eye);
      renderer.getDrawingBufferSize(size);
      frame.setSize(size.x,size.y);
      uniforms.shutter.value=.47*pace;
      uniforms.clip.value.set(eye.near,eye.far);
      uniforms.focus.value.set(.5+.06*turn,.58);
      renderer.setRenderTarget(frame);
      renderer.render(scene,eye);
      renderer.setRenderTarget(null);
      renderer.render(screen,camera);
    },
    dispose(){frame.dispose();quad.geometry.dispose();shader.dispose();}
  };
}
