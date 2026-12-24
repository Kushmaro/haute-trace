import * as T from './vendor/three.module.js';

// Reuse exactly one previous, unfiltered frame. At riding speed the moving
// camera gives a second subpixel sample without jittering the rider or HUD.
// The two RGBA8 surfaces hold graded sRGB plus log depth, with no depth
// attachments. Never feed sharpening, blurred history or text back in.
export function temporalResolve(geometry,vertexShader,pass){
  const scene=new T.Scene();
  const target=()=>new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  let write=target(),read=target();
  const {depthMap,clip,pixel,projection,toLastFrame}=pass;
  const uniforms={depthMap,clip,pixel,projection,toLastFrame,
    current:{value:null},previous:{value:null},valid:{value:false}};
  const material=new T.ShaderMaterial({
    uniforms,vertexShader,depthTest:false,depthWrite:false,toneMapped:false,
    fragmentShader:`
      varying vec2 coord;
      uniform vec2 pixel,projection,clip;
      uniform mat4 toLastFrame;
      uniform sampler2D current,previous,depthMap;
      uniform bool valid;
      void main(){
        vec4 c=texture2D(current,coord);
        vec3 a=texture2D(current,coord+vec2(pixel.x,0.)).rgb;
        vec3 b=texture2D(current,coord-vec2(pixel.x,0.)).rgb;
        vec3 d=texture2D(current,coord+vec2(0.,pixel.y)).rgb;
        vec3 e=texture2D(current,coord-vec2(0.,pixel.y)).rgb;
        vec3 lo=min(c.rgb,min(min(a,b),min(d,e)));
        vec3 hi=max(c.rgb,max(max(a,b),max(d,e)));
        vec3 detail=c.rgb-.25*(a+b+d+e);
        vec3 result=c.rgb;
        if(valid&&c.a>.01){
          float depth=1./mix(clip.x,clip.y,texture2D(depthMap,coord).r);
          vec3 here=vec3((coord-.5)/projection,-1.)*depth;
          vec4 last=toLastFrame*vec4(here,1.);
          vec2 uv=.5+.5*last.xy/max(.001,last.w);
          if(last.w>0.&&all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.)))){
            vec4 old=texture2D(previous,uv);
            float dz=abs(old.a-min(1.,log2(2.+last.w)/16.));
            // Reject disoccluded edges, airborne particles and sudden
            // lighting changes. Clamp remaining samples to the new surface.
            vec3 diff=abs(c.rgb-old.rgb);
            float trust=1.-smoothstep(.0022,.008,dz);
            trust*=1.-smoothstep(.055,.20,max(diff.x,max(diff.y,diff.z)));
            result=mix(result,clamp(old.rgb,lo,hi),trust*.44);
          }
        }
        float contrast=max(max(hi.x-lo.x,hi.y-lo.y),hi.z-lo.z);
        float sharpen=.38*(1.-smoothstep(.10,.36,contrast));
        gl_FragColor=vec4(clamp(result+detail*sharpen,lo,hi),1.);
      }`
  });
  const quad=new T.Mesh(geometry,material);
  quad.frustumCulled=false;
  scene.add(quad);
  return {
    scene,get target(){return write;},
    resolve(renderer,camera,continuous){
      uniforms.current.value=write.texture;
      uniforms.previous.value=read.texture;
      uniforms.valid.value=continuous;
      renderer.setRenderTarget(null);
      renderer.render(scene,camera);
      const tmp=write;write=read;read=tmp;
    },
    dispose(){read.dispose();write.dispose();material.dispose();}
  };
}
