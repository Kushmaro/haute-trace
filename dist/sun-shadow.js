// The terrain only receives shadows. With an orthographic sun, the depth
// difference is proportional to the distance from the caster to the snow.
// Integrate a contact and a broad footprint over the same 16 texels, then
// interpolate by blocker distance. Both kernels reach zero at their edges
// so the shadow moves continuously even at low sun angles.
export function snowShadows(shader){
  shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',`
    #include <shadowmap_pars_fragment>
    #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF)
      float snowShadow(sampler2D depths,vec2 size,float strength,float bias,float radius,vec4 projected){
        vec3 p=projected.xyz/projected.w;
        vec2 inset=min(p.xy,1.-p.xy);
        float margin=min(inset.x,inset.y);
        if(margin<=0.||p.z>1.)return 1.;
        vec2 at=p.xy*size-.5;
        vec2 origin=floor(at);
        vec2 f=at-origin;
        vec2 coverage=vec2(0.),total=vec2(0.);
        float distanceSum=0.;
        for(int j=-1;j<=2;j++)for(int i=-1;i<=2;i++){
          vec2 offset=vec2(float(i),float(j));
          vec2 d=abs(offset-f);
          vec2 tight=max(vec2(0.),1.-d);
          vec2 wide=1.-.25*d*d;
          vec2 weight=vec2(tight.x*tight.y,wide.x*wide.y);
          float z=unpackRGBAToDepth(texture2D(depths,(origin+offset+.5)/size));
          float gap=max(0.,p.z+bias-z);
          coverage+=weight*sign(gap);
          distanceSum+=weight.y*min(gap,.06);
          total+=weight;
        }
        float blocker=distanceSum/max(.001,coverage.y);
        // The sun camera spans 220 m in depth. Fade from contact to a
        // diffuse penumbra over roughly 6 m for the full-resolution maps.
        float soft=smoothstep(.001,.028,blocker*min(1.,size.x/2048.));
        vec2 occlusion=coverage/total;
        float shade=mix(occlusion.x,occlusion.y,.10+.90*soft);
        return 1.-shade*strength*smoothstep(.0,.055,margin);
      }
      #define getShadow snowShadow
    #endif
  `);
}
