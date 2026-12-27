// Optional GLB backend. Static vertex data stays on the GPU across frames.
(window.EdgePress3DQueue ||= []).push(engine => {
  const vertex = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 tangent;
layout(location=3) in vec2 uv0;
layout(location=4) in vec2 uv1;
layout(location=5) in vec4 color;
layout(location=6) in vec4 joint0;
layout(location=7) in vec4 weight0;
layout(location=8) in vec4 joint1;
layout(location=9) in vec4 weight1;
uniform sampler2D palette, deltas;
uniform int influences, targetCount;
uniform float weights[32];
uniform mat4 world, view;
uniform vec3 lens;
out vec3 P,N;
out vec4 T,C,UV;
mat4 joint(int j) {
  return mat4(texelFetch(palette,ivec2(0,j),0),texelFetch(palette,ivec2(1,j),0),
    texelFetch(palette,ivec2(2,j),0),texelFetch(palette,ivec2(3,j),0));
}
vec3 delta(int i) {
  return texelFetch(deltas,ivec2(i%1024,i/1024),0).xyz;
}
void main() {
  vec3 p=position, n=normal, t=tangent.xyz;
  for(int i=0;i<targetCount;i++) {
    if(weights[i]==0.0) continue;
    int k=(gl_VertexID*targetCount+i)*3;
    p+=weights[i]*delta(k);
    n+=weights[i]*delta(k+1);
    t+=weights[i]*delta(k+2);
  }
  mat4 m=world;
  if(influences>0) {
    m=mat4(0.0);
    for(int j=0;j<4;j++) {
      if(weight0[j]>0.0) m+=weight0[j]*joint(int(joint0[j]));
      if(influences>1 && weight1[j]>0.0) m+=weight1[j]*joint(int(joint1[j]));
    }
    m/=m[3][3];
  }
  m=view*m;
  P=(m*vec4(p,1.0)).xyz-vec3(0,0,lens.z);
  mat3 basis=mat3(m);
  float d=determinant(basis);
  N=d==0.0?vec3(0):transpose(inverse(basis))*n;
  T=vec4(basis*t,tangent.w*sign(d));
  C=color;
  UV=vec4(uv0,uv1);
  float depth=-P.z;
  gl_Position=vec4(P.xy*lens.xy+vec2(0,.02*depth),1.002002*depth-.1001001,depth);
}`;

  const fragment = `#version 300 es
precision highp float;
in vec3 P,N;
in vec4 T,C,UV;
out vec4 pixel;
uniform vec4 baseFactor;
uniform vec3 emission, directions[4], radiance[4];
uniform int lights, alphaMode;
uniform float cutoff, metallic, roughness, normalScale, aoStrength;
uniform bool hasNormals, hasTangents, unlit;
uniform sampler2D baseMap, mrMap, normalMap, aoMap, emissiveMap;
uniform mat3 transform[5];
uniform int coords[5];
const float PI=3.14159265;
vec2 uv(int k) {
  return (transform[k]*vec3(coords[k]==1?UV.zw:UV.xy,1)).xy;
}
vec3 srgb(vec3 x) {
  return mix(12.92*x,1.055*pow(max(x,vec3(0)),vec3(1.0/2.4))-.055,step(.0031308,x));
}
vec3 tone(vec3 x) {
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.0,1.0);
}
vec3 surfaceNormal() {
  vec3 dx=dFdx(P), dy=dFdy(P);
  vec3 n=hasNormals && dot(N,N)>1.e-14 ? normalize(N) : normalize(cross(dx,dy));
  if(coords[2]>=0) {
    vec2 st=uv(2), a=dFdx(st), b=dFdy(st);
    float det=a.x*b.y-a.y*b.x;
    vec3 t=hasTangents ? T.xyz : (dx*b.y-dy*a.y)*sign(det);
    vec3 bt=dy*a.x-dx*b.x;
    t-=dot(n,t)*n;
    if(dot(t,t)>1.e-16) {
      t=normalize(t);
      vec3 bitangent=cross(n,t);
      bitangent*=hasTangents?T.w:sign(dot(bitangent,bt)*det);
      vec3 q=texture(normalMap,st).xyz*2.0-1.0;
      q.xy*=normalScale;
      n=normalize(mat3(t,bitangent,n)*q);
    }
  }
  return gl_FrontFacing || !hasNormals ? n : -n;
}
vec3 fresnel(vec3 f0,float h) {
  return f0+(1.0-f0)*pow(1.0-h,5.0);
}
// Analytic studio environment with roughness-dependent softbox reflections.
vec3 studio(vec3 r,float rough) {
  vec3 sky=mix(vec3(.084,.072,.065),vec3(.56,.68,.88),smoothstep(-.45,.9,r.y));
  float width=.022+rough*rough*.55;
  float key=max(0.0,dot(r,normalize(vec3(-.8,.72,.38))));
  float rim=max(0.0,dot(r,normalize(vec3(.7,.32,-.64))));
  return sky+(.15/width)*(vec3(1,.92,.82)*pow(key,2.0/width)+vec3(.64,.77,1)*pow(rim,3.0/width));
}
void main() {
  vec4 base=baseFactor*C;
  if(coords[0]>=0) base*=texture(baseMap,uv(0));
  if(alphaMode==1 && base.a<cutoff) discard;
  float alpha=alphaMode==2?base.a:1.0;
  if(unlit) {pixel=vec4(srgb(base.rgb)*alpha,alpha);return;}
  vec2 mr=vec2(metallic,roughness);
  if(coords[1]>=0) mr*=texture(mrMap,uv(1)).bg;
  float metal=mr.x, rough=clamp(mr.y,.045,1.0);
  float a2=rough*rough*rough*rough;
  vec3 n=surfaceNormal(), v=normalize(-P);
  float nv=clamp(dot(n,v),.0001,1.0);
  vec3 f0=mix(vec3(.04),base.rgb,metal);
  vec3 diffuse=base.rgb*(1.0-metal);
  vec3 sum=vec3(0);
  for(int i=0;i<lights;i++) {
    vec3 l=directions[i], h=normalize(l+v);
    float nl=max(0.0,dot(n,l)), nh=clamp(dot(n,h),0.0,1.0);
    if(nl<=0.0) continue;
    float d=nh*nh*(a2-1.0)+1.0;
    float ggx=a2/(PI*d*d);
    float vis=.5/(nl*sqrt(nv*nv*(1.0-a2)+a2)+nv*sqrt(nl*nl*(1.0-a2)+a2));
    vec3 f=fresnel(f0,clamp(dot(v,h),0.0,1.0));
    sum+=radiance[i]*nl*((1.0-f)*diffuse/PI+f*ggx*vis);
  }
  float ao=coords[3]<0?1.0:mix(1.0,texture(aoMap,uv(3)).r,aoStrength);
  vec3 e=emission;
  if(coords[4]>=0) e*=texture(emissiveMap,uv(4)).rgb;
  vec3 f=f0+(max(vec3(1.0-rough),f0)-f0)*pow(1.0-nv,5.0);
  vec3 indirect=(1.0-f)*diffuse*(.23+.1*n.y)+studio(reflect(-v,n),rough)*f;
  pixel=vec4(srgb(tone(sum+ao*indirect+e))*alpha,alpha);
}`;

  function matrix(rotation,scale=[1,1,1],position=[0,0,0]) {
    const [x,y,z] = rotation, a=Math.cos(x), b=Math.sin(x), c=Math.cos(y), d=Math.sin(y), e=Math.cos(z), f=Math.sin(z);
    const [i,j,k] = scale;
    return [i*(e*c-f*b*d),i*(f*c+e*b*d),-i*a*d,0,
      -j*f*a,j*e*a,j*b,0,k*(e*d+f*b*c),k*(f*d-e*b*c),k*a*c,0,...position,1];
  }
  function viewMatrix(camera,mesh) {
    const a = matrix(camera.rotation), b = matrix(mesh.rotation,mesh.scale,mesh.position);
    return b.map((_,i)=>{
      const r=i%4,c=i-r;
      return a[r]*b[c]+a[r+4]*b[c+1]+a[r+8]*b[c+2]+a[r+12]*b[c+3];
    });
  }
  function uvMatrix({offset=[0,0],rotation=0,scale=[1,1]}={}) {
    const c=Math.cos(rotation), s=Math.sin(rotation);
    return [scale[0]*c,scale[0]*s,0,-scale[1]*s,scale[1]*c,0,...offset,1];
  }
  function determinant(m) {
    return m[0]*(m[5]*m[10]-m[6]*m[9])-m[4]*(m[1]*m[10]-m[2]*m[9])+m[8]*(m[1]*m[6]-m[2]*m[5]);
  }
  const names = ["base","mr","normal","ao","emissive"];
  class WebGLRenderer {
    constructor(canvas,model) {
      const gl = canvas.getContext("webgl2",{alpha:true,antialias:true,premultipliedAlpha:true});
      if(!gl) throw new Error("WebGL2 unavailable");
      this.canvas=canvas;
      this.gl=gl;
      this.resources=[];
      try {
        this.initialize(model);
      } catch(error) {
        this.dispose();
        throw error;
      }
    }
    resource(type) {
      const gl=this.gl, value=gl["create"+type]();
      if(!value) throw new Error("Cannot allocate "+type);
      this.resources.push(()=>gl["delete"+type](value));
      return value;
    }
    dispose() {
      for(const free of this.resources.splice(0)) free();
    }
    initialize(model) {
      const gl=this.gl, program=this.resource("Program");
      for(const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
        const shader=gl.createShader(kind);
        gl.shaderSource(shader,source);
        gl.compileShader(shader);
        gl.attachShader(program,shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS)) {
        const log=gl.getAttachedShaders(program).map(shader=>gl.getShaderInfoLog(shader)).join(" ");
        throw new Error(log+gl.getProgramInfoLog(program));
      }
      gl.useProgram(program);
      const u=this.u={};
      for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++) {
        const {name}=gl.getActiveUniform(program,i);
        u[name.replace("[0]","")]=gl.getUniformLocation(program,name);
      }
      [...names.map(name=>name+"Map"),"palette","deltas"].forEach((name,i)=>gl.uniform1i(u[name],i));
      gl.enable(gl.DEPTH_TEST);
      gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
      const texture=(width,height,data,format=gl.RGBA32F,sampler={})=>{
        const value=this.resource("Texture");
        gl.bindTexture(gl.TEXTURE_2D,value);
        const float=format===gl.RGBA32F;
        gl.texImage2D(gl.TEXTURE_2D,0,format,width,height,0,gl.RGBA,float?gl.FLOAT:gl.UNSIGNED_BYTE,data);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,float?gl.NEAREST:sampler.minFilter??gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,float?gl.NEAREST:sampler.magFilter??gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,sampler.wrapS??gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,sampler.wrapT??gl.REPEAT);
        if(!float) gl.generateMipmap(gl.TEXTURE_2D);
        return value;
      };
      const fallback=texture(1,1,new Uint8Array([255,255,255,255]),gl.RGBA8);
      const images=new Map();
      let textureBudget=8388608;
      const image=(map,srgb)=>{
        if(!map?.pixels) return fallback;
        const {pixels,sampler}=map;
        if(!images.has(pixels)) images.set(pixels,new Map());
        const variants=images.get(pixels), key=JSON.stringify([srgb,sampler]);
        if(!variants.has(key)) {
          if((textureBudget-=pixels.width*pixels.height)<0) throw new Error("GPU texture budget");
          variants.set(key,texture(pixels.width,pixels.height,pixels.data,srgb?gl.SRGB8_ALPHA8:gl.RGBA8,sampler));
        }
        return variants.get(key);
      };
      const buffer=(target,data)=>{
        gl.bindBuffer(target,this.resource("Buffer"));
        gl.bufferData(target,data,gl.STATIC_DRAW);
      };
      this.skins=new Map();
      this.parts=model.bindings.map(part=>{
        const {mesh,points,normals,tangents,colors,uv,uv1,sets,morph,skin,indices}=part;
        const vao=this.resource("VertexArray");
        gl.bindVertexArray(vao);
        function attribute(location,values) {
          if(!values) return;
          const width=values[0].length, data=new Float32Array(values.length*width);
          for(let i=0;i<values.length;i++) data.set(values[i],i*width);
          buffer(gl.ARRAY_BUFFER,data);
          gl.enableVertexAttribArray(location);
          gl.vertexAttribPointer(location,width,gl.FLOAT,false,0,0);
        }
        [points,normals,tangents,uv,uv1,colors].forEach((values,i)=>attribute(i,values));
        sets.forEach(({joints,weights},i)=>{
          attribute(6+i*2,joints);
          attribute(7+i*2,weights);
        });
        buffer(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(indices));
        if(skin && !this.skins.has(skin)) {
          this.skins.set(skin,texture(4,skin.joints.length,skin.palette));
        }
        let deltas=fallback;
        if(morph.length) {
          const rows=Math.ceil(points.length*morph.length*3/1024);
          const data=new Float32Array(rows*1024*4);
          for(let i=0;i<points.length;i++) for(let j=0;j<morph.length;j++) for(let k=0;k<3;k++) {
            const delta=morph[j][k];
            if(delta) data.set(delta[i],((i*morph.length+j)*3+k)*4);
          }
          deltas=texture(1024,rows,data);
        }
        const {maps}=mesh.material.pbr;
        const textures=names.map((name,i)=>image(maps[name],i===0 || i===4));
        textures.push(this.skins.get(skin) || fallback,deltas);
        const coords=names.map(name=>maps[name]?.pixels ? maps[name].uv : -1);
        const transforms=names.flatMap(name=>uvMatrix(maps[name]?.transform));
        const center=[0,0,0];
        for(const p of points) for(let i=0;i<3;i++) center[i]+=p[i]/points.length;
        return {part,vao,textures,coords,transforms,center};
      });
      gl.bindVertexArray(null);
      if(gl.getError()!==gl.NO_ERROR) throw new Error("GLB buffer or texture upload failed");
    }
    render(scene,camera) {
      const {canvas,gl,u}=this;
      const w=canvas.clientWidth || 320,h=canvas.clientHeight || 300;
      const dpr=Math.min(Math.max(1.5,window.devicePixelRatio || 1),2,Math.sqrt(1600000/(w*h)));
      const width=Math.max(1,Math.round(w*dpr)),height=Math.max(1,Math.round(h*dpr));
      if(canvas.width!==width || canvas.height!==height) {canvas.width=width;canvas.height=height;}
      gl.viewport(0,0,width,height);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const focal=1.36*Math.min(w,h)*camera.zoom;
      gl.uniform3f(u.lens,focal/w,focal/h,camera.distance);
      gl.uniform1i(u.lights,Math.min(4,scene.lights.length));
      if(scene.lights.length) {
        const lights=scene.lights.slice(0,4);
        gl.uniform3fv(u.directions,lights.flatMap(l=>l.direction));
        gl.uniform3fv(u.radiance,lights.flatMap(l=>l.color.map(c=>Math.PI*l.intensity*(c/255)**2.2)));
      }
      gl.activeTexture(gl.TEXTURE5);
      for(const [skin,texture] of this.skins) {
        gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,4,skin.joints.length,gl.RGBA,gl.FLOAT,skin.palette);
      }
      const blended=[];
      gl.disable(gl.BLEND);
      for(const draw of this.parts) {
        const {mesh,node}=draw.part;
        if(!mesh.visible) continue;
        draw.view=viewMatrix(camera,mesh);
        if(mesh.material.pbr.alphaMode!=="BLEND") this.draw(draw);
        else {
          const v=draw.view,m=node.world,[x,y,z]=draw.center;
          draw.depth=v[14];
          for(let i=0;i<3;i++) draw.depth+=v[i*4+2]*(m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]);
          blended.push(draw);
        }
      }
      if(blended.length) {
        gl.enable(gl.BLEND);
        gl.depthMask(false);
        for(const draw of blended.sort((a,b)=>a.depth-b.depth)) this.draw(draw);
      }
    }
    draw({part,vao,textures,coords,transforms,view}) {
      const {gl,u}=this,{mesh,node,sets,morph,indices,normals,tangents}=part;
      const {pbr,roughness,metalness}=mesh.material;
      gl.bindVertexArray(vao);
      if(!part.colors) gl.vertexAttrib4f(5,1,1,1,1);
      gl.frontFace(determinant(view)*(part.skin?1:determinant(node.world))<0?gl.CW:gl.CCW);
      if(pbr.doubleSided) gl.disable(gl.CULL_FACE);
      else gl.enable(gl.CULL_FACE);
      gl.uniformMatrix4fv(u.view,false,view);
      gl.uniformMatrix4fv(u.world,false,node.world);
      gl.uniform1i(u.influences,sets.length);
      gl.uniform1i(u.targetCount,morph.length);
      if(morph.length) gl.uniform1fv(u.weights,node.weights);
      gl.uniform1i(u.hasNormals,!!normals);
      gl.uniform1i(u.hasTangents,!!tangents);
      gl.uniform1i(u.unlit,pbr.unlit);
      gl.uniform4fv(u.baseFactor,pbr.base);
      gl.uniform3fv(u.emission,pbr.emissive.map(x=>x*pbr.strength));
      gl.uniform1f(u.metallic,metalness);
      gl.uniform1f(u.roughness,roughness);
      gl.uniform1f(u.normalScale,pbr.normalScale);
      gl.uniform1f(u.aoStrength,pbr.occlusion);
      gl.uniform1f(u.cutoff,pbr.cutoff);
      gl.uniform1i(u.alphaMode,pbr.alphaMode==="BLEND"?2:pbr.alphaMode==="MASK"?1:0);
      gl.uniform1iv(u.coords,coords);
      gl.uniformMatrix3fv(u.transform,false,transforms);
      for(let i=0;i<textures.length;i++) {
        gl.activeTexture(gl.TEXTURE0+i);
        gl.bindTexture(gl.TEXTURE_2D,textures[i]);
      }
      gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_INT,0);
    }
  }
  engine.WebGLRenderer=WebGLRenderer;
  engine.rendererType="webgl2-glb+software-2d-css3d";
});

// A canvas cannot change context type. Swap only the drawing surface so
// focus, controls, camera and the playing clip survive context loss.
(window.EdgePress3DQueue ||= []).push(engine=>{
  engine.createModelRenderer=(figure,canvas,model,invalidate)=>{
    let gpu, software, alternate, lost=false;
    const original=model.meshes.map(m=>m.material.type);
    function init() {
      if(figure.dataset.epRenderer==="canvas") return;
      try { gpu=new engine.WebGLRenderer(canvas,model); }
      catch(error) {console.warn("EdgePress using Canvas",error);}
    }
    function loss(event) {
      event.preventDefault();
      // Context loss already destroyed every object in this generation.
      gpu=null;
      lost=true;
      invalidate();
    }
    function restore() {
      init();
      lost=false;
      invalidate();
    }
    init();
    if (!gpu && !document.createElement("canvas").getContext("2d")) return {unavailable:true};
    canvas.addEventListener("webglcontextlost",loss);
    canvas.addEventListener("webglcontextrestored",restore);
    return {
      render(scene,camera,time) {
        const useGPU=gpu && !lost && model.meshes.every((m,i)=>!m.userData.overridePBR && !m.material.wireframe && m.material.type===original[i]);
        if(useGPU) {
          if(alternate?.isConnected) alternate.replaceWith(canvas);
          if(figure.dataset.epBackend!=="webgl2") figure.dataset.epBackend="webgl2";
          gpu.render(scene,camera);
        } else {
          if(!alternate) alternate=canvas.cloneNode(false);
          if(canvas.isConnected) canvas.replaceWith(alternate);
          software ??= new engine.SoftwareRenderer(alternate);
          if(model.duration || figure.dataset.epBackend!=="canvas") model.deform();
          if(figure.dataset.epBackend!=="canvas") figure.dataset.epBackend="canvas";
          software.interacting=this.interacting;
          software.render(scene,camera,time);
        }
      },
      dispose() {
        gpu?.dispose();
        canvas.removeEventListener("webglcontextlost",loss);
        canvas.removeEventListener("webglcontextrestored",restore);
      }
    };
  };
});
