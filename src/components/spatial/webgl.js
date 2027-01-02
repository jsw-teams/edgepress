// Local WebGL 2 backend. Use the same mesh, camera and lighting data as Canvas.
(window.EdgePress3DQueue ||= []).push(engine => {
  const {matrix,transform,multiply,meshMatrix,normalMatrix,focalLength,themeColors,Vec3}=engine;
  const vertex=`#version 300 es
    precision highp float;
    layout(location=0) in vec3 position;
    layout(location=1) in vec3 normal;
    layout(location=2) in vec4 tangent;
    layout(location=3) in vec2 uv;
    layout(location=4) in vec2 uv1;
    layout(location=5) in vec4 color;
    uniform mat4 modelView,normalMatrix,projection;
    uniform float parity;
    out vec3 P,N,local;
    out vec4 T,UV,C;
    void main() {
      vec4 p=modelView*vec4(position,1.);
      P=p.xyz;
      local=position;
      N=mat3(normalMatrix)*normal;
      T=vec4(mat3(modelView)*tangent.xyz,parity*tangent.w);
      C=color;
      UV=vec4(uv,uv1);
      gl_Position=projection*p;
    }`;
  const fragment=`#version 300 es
    precision highp float;
    in vec3 P,N,local;
    in vec4 T,UV,C;
    out vec4 result;
    uniform sampler2D diffuse,mr,surface,ao,emissive;
    uniform mat3 texMatrix[5];
    uniform int channels[5],alphaMode,kind,lightCount;
    uniform vec4 base;
    uniform vec3 emission,accent,sky,ground,fog,fogColor,options;
    uniform vec4 lights[8];
    uniform vec3 energy[8];
    uniform float cutoff,roughness,metalness,normalScale,occlusion,selected;
    const float PI=3.14159265359;
    vec2 coords(int i) {
      return (texMatrix[i]*vec3(channels[i]==0 ? UV.xy : UV.zw,1.)).xy;
    }
    vec3 encode(vec3 x) {
      x=max(x,vec3(0.));
      return mix(x*12.92,1.055*pow(x,vec3(1./2.4))-.055,step(vec3(.0031308),x));
    }
    vec3 safeNorm(vec3 v) {return v*inversesqrt(max(1e-22,dot(v,v)));}
    vec3 surfaceNormal() {
      vec3 n=options.x>.5?safeNorm(N):safeNorm(cross(dFdx(P),dFdy(P)));
      vec2 tex=coords(2);
      if(channels[2]>=0) {
        vec3 t,b;
        if(options.y>.5) {
          t=safeNorm(T.xyz-n*dot(n,T.xyz));
          b=cross(n,t)*T.w;
        } else {
          vec3 dx=dFdx(P),dy=dFdy(P);
          vec2 a=dFdx(tex),d=dFdy(tex);
          float signUV=sign(a.x*d.y-a.y*d.x);
          t=safeNorm((dx*d.y-dy*a.y)*signUV);
          b=safeNorm((dy*a.x-dx*d.x)*signUV);
        }
        vec3 m=texture(surface,tex).xyz*2.-1.;
        n=safeNorm(n*m.z+(t*m.x+b*m.y)*normalScale);
      }
      return options.x>.5 && !gl_FrontFacing?-n:n;
    }
    vec3 fresnel(vec3 f0,float a) {
      return f0+(1.-f0)*pow(1.-clamp(a,0.,1.),5.);
    }
    // Analytic studio strips above the horizon and a diffuse bounce below.
    vec3 studio(vec3 r,float rough) {
      float w=.03+rough*.35;
      vec3 env=mix(ground,sky,smoothstep(-w,w,r.y));
      float strip=exp(-pow(abs(r.x+.58)/(w+.11),2.))*smoothstep(-.55,.15,r.y);
      float edge=pow(max(0.,dot(r,normalize(vec3(.63,.53,-.51)))),mix(180.,3.,rough));
      return env+(1.-rough)*(.19+strip*2.4+edge*2.)*vec3(1.,.97,.94);
    }
    float cloud(vec3 p) {
      vec3 cell=floor(p),k=fract(p);
      k=k*k*(3.-2.*k);
      float i=dot(cell,vec3(1.,17.,113.));
      vec4 corners=i+vec4(0.,1.,17.,18.);
      vec4 v=mix(fract(sin(corners)*43758.5453),fract(sin(corners+113.)*43758.5453),k.z);
      return mix(mix(v.x,v.y,k.x),mix(v.z,v.w,k.x),k.y);
    }
    void main() {
      vec4 albedo=base*C;
      if(channels[0]>=0) albedo*=texture(diffuse,coords(0));
      if(alphaMode==1 && albedo.a<cutoff) discard;
      float alpha=alphaMode==2 ? albedo.a : 1.;
      if(alpha<.001) discard;
      vec3 c=albedo.rgb;
      if(kind==1 || kind==9) {
        result=vec4(encode(mix(c,accent,.32*selected))*alpha,alpha);
        return;
      }
      vec3 n=surfaceNormal(),v=safeNorm(-P);
      vec3 r=reflect(-v,n);
      float nv=clamp(dot(n,v),.0001,1.);
      float rim=pow(1.-nv,2.2);
      if(kind==12) {
        vec3 nVis=n*.5+.5;
        result=vec4(encode(mix(nVis,accent,.28*selected)),1.);
        return;
      }
      if(kind==13) {
        float xAlpha=clamp(.22+.52*rim,.18,.82);
        vec3 xCol=mix(vec3(.32,.58,.86),accent,.38*selected+rim*.25);
        result=vec4(encode(xCol)*xAlpha,xAlpha);
        return;
      }
      if(kind==11) {
        float keyL=max(0.,dot(n,normalize(vec3(.45,.78,.52))));
        float fillL=max(0.,dot(n,normalize(vec3(-.6,.25,.4))))*.32;
        float cavity=.22+keyL*.66+fillL+rim*.18;
        vec3 clay=mix(vec3(.74,.76,.79),accent,.22*selected)*cavity;
        result=vec4(encode(clay),1.);
        return;
      }
      float rough=roughness,metal=metalness;
      if(channels[1]>=0) {
        vec4 tex=texture(mr,coords(1));
        rough*=tex.g; metal*=tex.b;
      }
      if(kind==2) {metal=.32; rough=.12; alpha*=.32+.55*rim;}
      if(kind==3) {
        vec3 grain=local*vec3(2.1,5.,3.7);
        float f=cloud(grain)*.65+cloud(2.7*grain)*.27+cloud(8.5*grain)*.08;
        float vein=pow(1.-abs(sin(22.*f+.8*grain.x)),6.);
        c=mix(vec3(.009,.097,.062),vec3(.19,.67,.4),smoothstep(.23,.82,f));
        c+=vec3(.32,.43,.25)*vein*.35;
        rough=.21+.13*f;
        metal=.05;
      }
      if(kind==4) {c=mix(c,vec3(.95,.82,.66),.65);rough=.22;metal=.0;}
      if(kind==5) {metal=.98;rough=.12;}
      if(kind==6) {metal=.04;rough=.8;}
      if(kind==7 || kind==8) {
        c=mix(c,.5+.5*cos(6.283*(vec3(.04,.36,.65)+r.x*.33+n.y*.28+rim*.37)),.72);
        if(kind==7) alpha*=.65+.34*rim;
      }
      rough=clamp(rough,.055,1.);
      float a=rough*rough,a2=a*a;
      vec3 f0=mix(vec3(.04),c,metal);
      vec3 indirect=mix(ground,sky,n.y*.5+.5)*c*(1.-metal);
      indirect+=studio(r,rough)*fresnel(f0,nv)*(1.-.55*rough);
      if(channels[3]>=0) indirect*=mix(1.,texture(ao,coords(3)).r,occlusion);
      vec3 lit=indirect;
      for(int i=0;i<lightCount;i++) {
        vec3 l=lights[i].xyz,h=safeNorm(l+v);
        float nl=clamp(dot(n,l),.0,1.),nh=clamp(dot(n,h),.0,1.);
        vec3 f=fresnel(f0,dot(v,h));
        float d=a2/(PI*pow(1.+nh*nh*(a2-1.),2.));
        float gv=nl*sqrt(nv*nv*(1.-a2)+a2);
        float gl=nv*sqrt(nl*nl*(1.-a2)+a2);
        float visibility=.5/max(gv+gl,.0001);
        vec3 spec=d*f*visibility;
        vec3 diffuseLight=c*(1.-f)*(1.-metal)/PI;
        if(kind==3) diffuseLight+=vec3(.014,.095,.047)*(1.-nl)*rim;
        lit+=energy[i]*(nl*(diffuseLight+spec)+rim*lights[i].w*(c+.24));
      }
      if(kind==3) lit+=vec3(.04,.3,.14)*pow(1.-nv,1.4)+c*.13;
      if(kind==10) lit=floor(lit*5.+.38)/5.;
      vec3 glow=emission;
      if(channels[4]>=0) glow*=texture(emissive,coords(4)).rgb;
      lit+=glow;
      lit=mix(lit,accent*(1.+rim*1.8),selected*(.19+.42*rim));
      // Smooth highlight compression, preserving diffuse values and hue.
      float peak=max(lit.r,max(lit.g,lit.b));
      if(peak>.76) lit*= (.76+.24*(1.-exp(-4.1667*(peak-.76))))/peak;
      lit=mix(lit,fogColor,smoothstep(fog.x,fog.y,-P.z)*fog.z);
      result=vec4(encode(lit)*alpha,alpha);
    }`;
  function program(gl) {
    const id=gl.createProgram();
    try {
      for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
        const shader=gl.createShader(type);
        gl.shaderSource(shader,src);
        gl.compileShader(shader);
        gl.attachShader(id,shader);
        gl.deleteShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      }
      gl.linkProgram(id);
      if(!gl.getProgramParameter(id,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(id));
      return id;
    } catch(error) {gl.deleteProgram(id); throw error;}
  }
  function linear(rgb) {
    return rgb.map(c=>c<=10.31475 ? c/3294.6 : ((c/255+.055)/1.055)**2.4);
  }
  function projection(camera,w,h) {
    const f=focalLength(camera,w,h), n=camera.near, z=camera.far;
    return [2*f/w,0,0,0, 0,2*f/h,0,0, -2*camera.pan[0],2*camera.pan[1],(z+n)/(n-z),-1, 0,0,2*z*n/(n-z),0];
  }
  const textures=["base","mr","normal","ao","emissive"];
  const finishes={emissive:1,glass:2,"frosted-glass":2,"jade-sss":3,ceramic:4,metallic:5,
    "liquid-chrome":5,clay:6,hologram:7,iridescent:8,"neon-wire":9,"wire-glow":9,toon:10,
    solid:11,normals:12,xray:13};
  function dataFor(mesh) {
    const g=mesh.geometry, part=mesh.userData.binding;
    const rigid=part && !part.deforming;
    let view=meshMatrix(mesh);
    if(rigid) {
      const m=part.node.world.slice();
      for(let i=0;i<3;i++) m[12+i]+=part.offset[i];
      view=multiply(view,m);
    }
    return {view, points:rigid?part.points:g.vertices, normals:rigid?part.normals:g.normals,
      tangents:rigid?part.tangents:g.tangents, version:rigid?0:g.version};
  }

  class WebGLRenderer {
    constructor(canvas,{invalidate,restoreFailed,maxPixels=1600000}={}) {
      const gl=canvas.getContext("webgl2",{alpha:true,depth:true,stencil:false,antialias:true,
        powerPreference:"low-power",premultipliedAlpha:true,preserveDrawingBuffer:false});
      if(!gl) throw new Error("WebGL2 unavailable");
      Object.assign(this,{gl,canvas,maxPixels,resources:new Set(),gpu:true});
      this.initialize();
      this.onLost=e=>{
        e.preventDefault();
        this.lost=true;
        this.resources.clear();
      };
      this.onRestore=()=>{
        if(this.disposed) return;
        try {this.initialize(); this.lost=false; invalidate?.();}
        catch(error) {restoreFailed?.(error);}
      };
      canvas.addEventListener("webglcontextlost",this.onLost);
      canvas.addEventListener("webglcontextrestored",this.onRestore);
    }
    initialize() {
      const {gl}=this;
      this.geometries=new Map();
      this.images=new Map();
      const shader=this.shader=program(gl);
      const u=this.u={};
      for(let i=0;i<gl.getProgramParameter(shader,gl.ACTIVE_UNIFORMS);i++) {
        const name=gl.getActiveUniform(shader,i).name;
        u[name.replace(/\[0\]$/,"")]=gl.getUniformLocation(shader,name);
      }
      gl.useProgram(shader);
      this.white=this.allocate("Texture");
      gl.bindTexture(gl.TEXTURE_2D,this.white);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
      ["diffuse","mr","surface","ao","emissive"].forEach((name,i)=>{
        gl.uniform1i(u[name],i);
        gl.activeTexture(gl.TEXTURE0+i);
        gl.bindTexture(gl.TEXTURE_2D,this.white);
      });
      gl.enable(gl.DEPTH_TEST);
      gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
      gl.clearColor(0,0,0,0);
    }
    allocate(type,bucket=this.resources) {
      const id=this.gl["create"+type]();
      if(!id) throw new Error("WebGL allocation failed");
      const free=()=>{
        this.gl["delete"+type](id);
        this.resources.delete(free);
      };
      bucket.add(free);
      this.resources.add(free);
      return id;
    }
    texture(map,srgb) {
      const {gl}=this, {sampler,pixels}=map;
      const min=sampler.minFilter??gl.LINEAR_MIPMAP_LINEAR, mag=sampler.magFilter??gl.LINEAR;
      const wrapS=sampler.wrapS??gl.REPEAT,wrapT=sampler.wrapT??gl.REPEAT;
      const key=[srgb,min,mag,wrapS,wrapT].join(",");
      if(!this.images.has(pixels)) this.images.set(pixels,new Map());
      const variants=this.images.get(pixels);
      if(variants.has(key)) {
        const entry=variants.get(key);
        entry.active=true;
        gl.bindTexture(gl.TEXTURE_2D,entry.id);
        return;
      }
      const dispose=new Set(),id=this.allocate("Texture",dispose);
      variants.set(key,{id,dispose,active:true});
      gl.bindTexture(gl.TEXTURE_2D,id);
      gl.texImage2D(gl.TEXTURE_2D,0,srgb?gl.SRGB8_ALPHA8:gl.RGBA8,pixels.width,pixels.height,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels.data);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,mag);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,min);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrapS);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrapT);
      if(min>=gl.NEAREST_MIPMAP_NEAREST) gl.generateMipmap(gl.TEXTURE_2D);
    }
    bindMaterial(mesh,theme,highlight) {
      const {gl,u}=this;
      const m=mesh.material;
      const p=mesh.userData.overridePBR?null:m.pbr;
      const kind=m.wireframe?9:mesh.userData.shadingOverride?(finishes[mesh.userData.shadingOverride]||0):p?p.unlit?1:0:finishes[m.type]||0;
      const translucent=kind===2 || kind===7 || kind===13 || m.opacity<1 || p?.alphaMode==="BLEND";
      gl.uniform1i(u.kind,kind);
      gl.uniform1f(u.selected,highlight!=null && mesh.userData.partId===highlight?1:0);
      gl.uniform1i(u.alphaMode,p?.alphaMode==="MASK"?1:translucent?2:0);
      gl.uniform1f(u.cutoff,p?.cutoff??.5);
      gl.uniform1f(u.metalness,m.metalness);
      gl.uniform1f(u.roughness,m.roughness);
      gl.uniform1f(u.normalScale,p?.normalScale??1);
      gl.uniform1f(u.occlusion,p?.occlusion??1);
      gl.uniform3fv(u.emission,p?p.emissive.map(v=>v*p.strength):[0,0,0]);
      gl.uniform3fv(u.accent,linear(m.accent||theme.accent));
      gl.uniform4fv(u.base,p?p.base:[...linear(m.color||theme.brand),m.opacity]);
      const channels=[-1,-1,-1,-1,-1], mats=[];
      for(let i=0;i<textures.length;i++) {
        const map=p?.maps[textures[i]];
        gl.activeTexture(gl.TEXTURE0+i);
        if(map?.pixels) {
          channels[i]=map.uv;
          this.texture(map,i===0||i===4);
          mats.push(...map.matrix);
        } else {
          gl.bindTexture(gl.TEXTURE_2D,this.white);
          mats.push(1,0,0,0,1,0,0,0,1);
        }
      }
      gl.uniform1iv(u.channels,channels);
      gl.uniformMatrix3fv(u.texMatrix,false,mats);
      if(translucent) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
      gl.depthMask(!translucent);
      if(p && !p.doubleSided) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE);
      return kind===9;
    }
    geometry(geo,data,wire) {
      const {gl}=this;
      let entry=this.geometries.get(geo);
      if(entry && (entry.count!==geo.faces.length*3 || entry.size!==data.points.length)) {
        for(const release of entry.dispose) release();
        entry=null;
      }
      const fresh=!entry;
      if(fresh) {
        const dispose=new Set();
        entry={dispose,vao:this.allocate("VertexArray",dispose),buffers:[],size:data.points.length,count:geo.faces.length*3};
        this.geometries.set(geo,entry);
      }
      entry.active=true;
      gl.bindVertexArray(entry.vao);
      if(fresh || data.version!==entry.version || geo.dynamic) {
        const attrs=[data.points,data.normals,data.tangents,geo.uv,geo.uv1,geo.colors];
        for(let i=0;i<attrs.length;i++) {
          const values=attrs[i];
          if(!values?.length) continue;
          if(!fresh && i>=3 && !geo.dynamic) continue;
          const size=values[0].length;
          const arr=entry.buffers[i]??={id:this.allocate("Buffer",entry.dispose),data:new Float32Array(size*values.length)};
          for(let k=0;k<values.length;k++) arr.data.set(values[k],k*size);
          gl.bindBuffer(gl.ARRAY_BUFFER,arr.id);
          if(fresh) {
            gl.bufferData(gl.ARRAY_BUFFER,arr.data,data.version || geo.dynamic?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i,size,gl.FLOAT,false,0,0);
          } else gl.bufferSubData(gl.ARRAY_BUFFER,0,arr.data);
        }
        entry.version=data.version;
      }
      if(!data.normals) gl.vertexAttrib3f(1,0,0,0);
      if(!data.tangents) gl.vertexAttrib4f(2,0,0,0,1);
      if(!geo.colors) gl.vertexAttrib4f(5,1,1,1,1);
      const name=wire?"lines":"triangles";
      if(!entry[name]) {
        const indices=new Uint32Array(entry.count*(wire?2:1));
        let n=0;
        for(const [a,b,c] of geo.faces) {
          if(wire) {indices.set([a,b,b,c,c,a],n);n+=6;}
          else {indices[n++]=a; indices[n++]=b; indices[n++]=c;}
        }
        entry[name]=this.allocate("Buffer",entry.dispose);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,entry[name]);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
      } else gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,entry[name]);
      gl.drawElements(wire?gl.LINES:gl.TRIANGLES,entry.count*(wire?2:1),gl.UNSIGNED_INT,0);
    }
    render(scene,camera,time=0) {
      if(this.lost || this.disposed) return;
      scene=engine.flattenScene(scene);
      const {canvas,gl,u}=this;
      const w=canvas.clientWidth||1,h=canvas.clientHeight||1;
      const ratio=Math.min(window.devicePixelRatio||1,2,Math.sqrt(this.maxPixels/(w*h)));
      const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio));
      if(canvas.width!==width || canvas.height!==height) {
        canvas.width=width;canvas.height=height;
      }
      gl.viewport(0,0,width,height);
      gl.useProgram(this.shader);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const cameraMatrix=matrix([0,0,-camera.distance],camera.rotation);
      gl.uniformMatrix4fv(u.projection,false,projection(camera,width,height));
      const theme=this.theme??=themeColors();
      const lights=(scene.lights.length?scene.lights:engine.lighting()).slice(0,8);
      gl.uniform1i(u.lightCount,lights.length);
      gl.uniform4fv(u.lights,lights.flatMap(l=>[...l.direction,l.type==="rim"?.48:0]));
      gl.uniform3fv(u.energy,lights.flatMap(l=>linear(l.color).map(c=>c*l.intensity*2.1)));
      gl.uniform3fv(u.sky,Vec3.lerp([.56,.65,.78],linear(theme.brand),.12));
      gl.uniform3fv(u.ground,Vec3.lerp([.165,.129,.105],linear(theme.accent),.12));
      gl.uniform3fv(u.fogColor,linear(scene.fog?.color||theme.surface));
      gl.uniform3fv(u.fog,scene.fog?[scene.fog.near,scene.fog.far,scene.fog.opacity]:[0,1,0]);
      const queue=[];
      for(const mesh of scene.children) {
        if(!mesh.visible || !mesh.geometry?.faces?.length || !mesh.material.opacity) continue;
        const geo=mesh.geometry;
        if(geo.dynamic) geo.updateVertices?.(geo.vertices,geo.baseVertices,time);
        const data=dataFor(mesh);
        const view=multiply(cameraMatrix,data.view);
        const mat=mesh.material;
        const translucent=mat.opacity<1 || mat.pbr?.alphaMode==="BLEND" || mesh.userData.shadingOverride==="xray" || [2,7,13].includes(finishes[mat.type]);
        let z=-Infinity;
        if(translucent) {
          const center=data.points.reduce((sum,p)=>{for(let i=0;i<3;i++) sum[i]+=p[i];return sum;},[0,0,0]);
          z=transform(view,Vec3.scale(center,1/data.points.length))[2];
        }
        queue.push({mesh,data,view,z});
      }
      queue.sort((a,b)=>a.z-b.z);
      for(const {mesh,data,view} of queue) {
        const parity=Vec3.dot(view.slice(0,3),Vec3.cross(view.slice(4,7),view.slice(8,11)))<0?-1:1;
        gl.frontFace(parity<0?gl.CW:gl.CCW);
        gl.uniform1f(u.parity,parity);
        gl.uniformMatrix4fv(u.modelView,false,view);
        gl.uniformMatrix4fv(u.normalMatrix,false,normalMatrix(view));
        gl.uniform3f(u.options,data.normals?1:0,data.tangents?1:0,0);
        const wire=this.bindMaterial(mesh,theme,scene.highlight);
        this.geometry(mesh.geometry,data,wire);
      }
      gl.bindVertexArray(null);
      const sweep=map=>{
        for(const [key,entry] of map) {
          if(entry.active) entry.active=false;
          else {
            for(const release of entry.dispose) release();
            map.delete(key);
          }
        }
      };
      sweep(this.geometries);
      for(const [image,variants] of this.images) {
        sweep(variants);
        if(!variants.size) this.images.delete(image);
      }
    }
    dispose() {
      if(this.disposed) return;
      this.disposed=true;
      const {canvas,gl}=this;
      canvas.removeEventListener("webglcontextlost",this.onLost);
      canvas.removeEventListener("webglcontextrestored",this.onRestore);
      if(!this.lost) {
        gl.useProgram(null);
        gl.deleteProgram(this.shader);
        for(const release of [...this.resources]) release();
      }
      this.geometries.clear(); this.images.clear(); this.resources.clear();
      canvas.width=canvas.height=0;
    }
  }
  engine.WebGLRenderer=WebGLRenderer;
  engine.rendererType="webgl2+canvas";
});
