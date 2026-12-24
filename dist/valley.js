import * as T from './vendor/three.module.js';
import { cloudLayer } from './atmosphere.js';

// Integrate sunlight through suspended snow once per small block of rays.
// Store both the total and the sunlit columns of ice along each
// ray at 1, 2.8, 5.4 and 8.8 km. Interpolate to the visible surface later.
export function valleyLight(noise,geometry,vertexShader,projection){
  const scene=new T.Scene();
  const target=new T.WebGLRenderTarget(1,1,{depthBuffer:false,type:T.HalfFloatType,count:2});
  const axes=new T.Matrix3(),eye=new T.Vector3();
  const uniforms={...noise.userData.sky,grain:{value:noise},elapsed:noise.userData.elapsed,
    projection,axes:{value:axes},eye:{value:eye},lightFloor:{value:noise.userData.lightFloor}};
  const material=new T.ShaderMaterial({
    glslVersion:T.GLSL3,vertexShader,uniforms,depthTest:false,depthWrite:false,
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D lightFloor,grain;
      uniform mat3 axes;
      uniform vec3 eye;
      uniform vec2 projection;
      uniform float elapsed;
      layout(location=0) out vec4 ice;
      layout(location=1) out vec4 sun;
      ${cloudLayer}
      void main(){
        vec3 ray=axes*normalize(vec3((coord-.5)/projection,-1.));
        vec2 grid=vec2(textureSize(lightFloor,0));
        vec4 total,litTotal;
        float distance=0.,amount=0.,beam=0.;
        for(int layer=0;layer<4;layer++){
          float stride=125.+float(layer)*100.;
          for(int i=0;i<8;i++){
            vec3 p=eye+ray*(distance+.5*stride);
            distance+=stride;
            vec2 uv=(p.xz*.05+450.5)/grid;
            vec2 inset=min(uv,1.-uv);
            float inside=smoothstep(.002,.047,min(inset.x,inset.y));
            float height=textureLod(lightFloor,uv,0.).r*4080.;
            float lit=smoothstep(-22.,42.,p.y-height);
            vec2 drift=(p.xz-vec2(4.,1.4)*elapsed)*.00104;
            float bank=vapour(drift),frost=vapour(4.6*drift+19.);
            float vapourDensity=1.-smoothstep(1730.,2490.,p.y-520.*bank-175.*frost+155.*sundown);
            float mass=inside*(.058+1.31*vapourDensity)*(.89+.64*bank);
            float weather=cloudField(cloudUV(p,skySun));
            float clearing=1.-smoothstep(.024,.31,weather)*.96;
            amount+=mass*stride;
            beam+=mass*lit*clearing*stride;
          }
          total[layer]=amount;
          litTotal[layer]=beam;
        }
        ice=total;
        sun=litTotal;
      }`
  });
  scene.add(new T.Mesh(geometry,material));
  return {
    scene,target,
    render(renderer,camera,view,size){
      axes.setFromMatrix4(view.matrixWorld);
      eye.copy(view.position);
      target.setSize(Math.ceil(size.x/18),Math.ceil(size.y/18));
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
    },
    dispose(){target.dispose();material.dispose();}
  };
}
