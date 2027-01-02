// Self-contained glTF 2.0 binaries. No external resources or executable content.
(window.EdgePress3DQueue ||= []).push(engine => {
  const { Mesh, Material, Geometry } = engine;
  const check = (ok, why) => { if (!ok) throw new Error("GLB: " + why); };
  const vector = (v,n) => Array.isArray(v) && v.length===n && v.every(Number.isFinite);
  const unit = n => Number.isFinite(n) && n>=0 && n<=1;
  const supported = new Set([
    "KHR_texture_transform", "KHR_materials_emissive_strength", "KHR_materials_unlit",
    "KHR_mesh_quantization", "EXT_texture_webp",
    "KHR_materials_ior", "KHR_materials_specular", "KHR_materials_clearcoat",
    "KHR_materials_sheen", "KHR_materials_transmission", "KHR_lights_punctual"
  ]);
  const identity = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  function multiply(a,b) {
    return b.map((_,i) => {
      const r = i%4, c = i-r;
      return a[r]*b[c]+a[r+4]*b[c+1]+a[r+8]*b[c+2]+a[r+12]*b[c+3];
    });
  }
  function local(node) {
    if (node.matrix) return node.matrix;
    const [x,y,z,w] = node.rotation || [0,0,0,1];
    const [a,b,c] = node.scale || [1,1,1];
    const [u,v,f] = node.translation || [0,0,0];
    return [
      a*(1-2*y*y-2*z*z), a*2*(x*y+w*z), a*2*(x*z-w*y), 0,
      b*2*(x*y-w*z), b*(1-2*x*x-2*z*z), b*2*(y*z+w*x), 0,
      c*2*(x*z+w*y), c*2*(y*z-w*x), c*(1-2*x*x-2*y*y), 0,
      u,v,f,1
    ];
  }
  function sample(track, time) {
    const { times, values, path, step, cubic } = track;
    let lo = 0, hi = times.length-1;
    while (lo < hi) {
      const mid = (lo+hi+1) >>> 1;
      if (times[mid] <= time) lo = mid;
      else hi = mid-1;
    }
    const index = cubic ? 3*lo+1 : lo;
    const a = values[index], b = values[index+(cubic?3:1)];
    if (!b || step || time <= times[lo]) return a;
    const t = (time-times[lo])/(times[lo+1]-times[lo]);
    let left = 1-t, right = t;
    if (cubic) {
      const dt = times[lo+1]-times[lo];
      const value = a.map((v,i) => (1+2*t)*(1-t)**2*v + t*(1-t)**2*dt*values[index+1][i]
        + (3-2*t)*t*t*b[i] + t*t*(t-1)*dt*values[index+2][i]);
      const length = Math.hypot(...value) || 1;
      return path === "rotation" ? value.map(v=>v/length) : value;
    }
    if (path === "rotation") {
      const dot = a.reduce((v,x,i) => v+x*b[i],0);
      if (Math.abs(dot)<.9995) {
        const angle = Math.acos(Math.abs(dot));
        left = Math.sin(angle*(1-t))/Math.sin(angle);
        right = Math.sin(angle*t)/Math.sin(angle);
      }
      if (dot<0) right = -right;
    }
    const value = a.map((v,i) => left*v+right*b[i]);
    if (path !== "rotation") return value;
    const length = Math.hypot(...value) || 1;
    return value.map(v => v/length);
  }

  // Check decoded area before handing untrusted compressed bytes to the decoder.
  function dimensions(bytes,type) {
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    check(bytes.length>=24,"image header");
    if(type==="image/png" && view.getUint32(0)===0x89504e47 && view.getUint32(12)===0x49484452)
      return [view.getUint32(16),view.getUint32(20)];
    if(type==="image/jpeg" && view.getUint16(0)===0xffd8) {
      let i=2;
      while(i+8<bytes.length && bytes[i]===255) {
        while(bytes[i]===255) i++;
        const marker=bytes[i++];
        if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker))
          return [view.getUint16(i+5),view.getUint16(i+3)];
        const size=view.getUint16(i);
        if(size<2) break;
        i+=size;
      }
    }
    if(type==="image/webp" && view.getUint32(8)===0x57454250 && bytes.length>=30) {
      const fourCC=view.getUint32(12);
      if(fourCC===0x56503858 && !(bytes[20]&2)) return [24,27].map(i=>1+bytes[i]+bytes[i+1]*256+bytes[i+2]*65536);
      if(fourCC===0x56503820) return [26,28].map(i=>view.getUint16(i,true)&0x3fff);
      if(fourCC===0x5650384c) return [0,14].map(n=>1+((view.getUint32(21,true)>>>n)&0x3fff));
    }
    throw new Error("GLB: unsupported image header");
  }
  engine.parseGLB = function parseGLB(buffer, options = {}) {
    check(buffer.byteLength <= (options.chunked ? 67108864 : 16777216), "size limit");
    const data = new DataView(buffer);
    const word = i => data.getUint32(i,true);
    check(buffer.byteLength >= 28 && word(0) === 0x46546c67 && word(4) === 2 &&
      word(8) === buffer.byteLength && word(16) === 0x4e4f534a, "invalid header");
    const end = 20+word(12);
    check(end%4===0 && end+8 <= buffer.byteLength && word(end+4) === 0x004e4942 &&
      end+8+word(end) <= buffer.byteLength, "missing binary chunk");
    const doc = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(new Uint8Array(buffer,20,word(12))));
    const length = doc?.buffers?.[0]?.byteLength;
    const required = doc?.extensionsRequired ?? [];
    check(doc?.asset?.version==="2.0" && Array.isArray(required) && required.every(x=>supported.has(x)) &&
      doc.buffers?.length===1 && doc.buffers[0].uri==null && Number.isSafeInteger(length) &&
      length>0 && length<=word(end) && word(end)-length<4 && word(end)%4===0, "unsupported asset");
    const quantized = required.includes("KHR_mesh_quantization");
    const scaleHint = options.scale ?? 1;
    check(Number.isFinite(scaleHint) && scaleHint>0 && scaleHint<=1000,"scale");
    for (const key of ["nodes","meshes","accessors","bufferViews","scenes","materials","animations",
      "textures","samplers","images","skins"]) check(doc[key]==null || Array.isArray(doc[key]),"invalid "+key);
    let binary = new DataView(buffer,end+8,word(end));
    const cache = new Map();
    let budget = 6000000;
    const sizes = {5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
    const read = (type,i) => type===5126 ? binary.getFloat32(i,true) :
      type===5120 ? binary.getInt8(i) : type===5122 ? binary.getInt16(i,true) :
      type===5121 ? binary.getUint8(i) : type===5123 ? binary.getUint16(i,true) : binary.getUint32(i,true);
    function layout(ref,count,width,bytes,sparse=false) {
      const view = doc.bufferViews?.[ref.bufferView];
      const stride = view?.byteStride ?? width, base = view?.byteOffset ?? 0, offset = ref.byteOffset ?? 0;
      check(Number.isSafeInteger(ref.bufferView) && view?.buffer===0 &&
        (view.byteStride==null || (!sparse && stride%4===0 && stride<=252)) &&
        offset%bytes===0 && (base+offset)%bytes===0 && [base,offset,stride,view.byteLength].every(v=>Number.isSafeInteger(v) && v>=0) &&
        stride>=width && offset+(count-1)*stride+width<=view.byteLength &&
        base+view.byteLength<=doc.buffers[0].byteLength,"accessor bounds");
      return {start:base+offset,stride};
    }
    function accessor(index,type,format="float") {
      const a = doc.accessors?.[index], component = a?.componentType;
      const unsigned = component===5121 || component===5123;
      const signed = component===5120 || component===5122;
      const extra = quantized && (
        ((format==="uv" || format==="position") && (signed || unsigned)) ||
        (signed && (format==="delta" || (format==="direction" && a.normalized))));
      check(Number.isSafeInteger(index) && a && a.type===type && (a.normalized==null || typeof a.normalized==="boolean") &&
        (format==="index" ? (unsigned || component===5125) && !a.normalized :
          format==="joint" ? unsigned && !a.normalized :
          (component===5126 && !a.normalized) || extra ||
            (["unit","uv"].includes(format) && unsigned && a.normalized) ||
            (format==="animation" && (signed || unsigned) && a.normalized)), "accessor format");
      if (cache.has(index)) return cache.get(index);
      const bytes = sizes[component], dim = ({SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16})[type];
      check(Number.isInteger(a.count) && a.count>0 && (budget-=a.count*dim)>=0,"accessor budget");
      const divisor = a.normalized ? 2**(8*bytes-(signed?1:0))-1 : 1;
      const decode = at => {
        const value = read(component,at)/divisor;
        return signed && a.normalized ? Math.max(-1,value) : value;
      };
      const element = at => {
        if (dim===1) {
          const v = at==null ? 0 : decode(at);
          check(Number.isFinite(v),"non-finite scalar");
          return v;
        }
        const v = new Array(dim);
        for(let i=0;i<dim;i++) {
          v[i] = at==null ? 0 : decode(at+i*bytes);
          check(Number.isFinite(v[i]),"non-finite data");
        }
        return v;
      };
      const view = a.bufferView==null ? null : layout(a,a.count,dim*bytes,bytes);
      const result = Array.from({length:a.count},(_,i)=>element(view && view.start+i*view.stride));
      if (a.sparse) {
        const {indices,values,count} = a.sparse;
        const code = indices?.componentType;
        check([5121,5123,5125].includes(code) && Number.isInteger(count) && count>0 && count<=a.count,"sparse format");
        const ix = layout(indices,count,sizes[code],sizes[code],true), data = layout(values,count,dim*bytes,bytes,true);
        let last = -1;
        for(let i=0;i<count;i++) {
          const j = read(code,ix.start+i*ix.stride);
          check(j>last && j<a.count,"sparse index");
          result[last=j] = element(data.start+i*data.stride);
        }
      }
      cache.set(index,result);
      return result;
    }

    const roots = doc.scenes?.[doc.scene ?? 0]?.nodes;
    check(Array.isArray(roots),"missing scene");
    const meshes = [], nodes = new Map(), bindings = [], images = new Map(), skins = new Map();
    let verticesLeft = 120000, indicesLeft = 360000, morphLeft = 600000;
    function visit(id,parent,depth) {
      const src = doc.nodes?.[id];
      check(Number.isInteger(id) && src && !nodes.has(id) && depth<96 && nodes.size<4096,"node graph");
      const node = {...src,parent,id};
      check(src.children==null || Array.isArray(src.children),"node graph");
      if(src.matrix!=null) check(vector(src.matrix,16) && src.translation==null && src.rotation==null && src.scale==null &&
        src.matrix[3]===0 && src.matrix[7]===0 && src.matrix[11]===0 && src.matrix[15]===1,"node matrix");
      if(src.rotation!=null) {
        check(vector(src.rotation,4) && Math.abs(Math.hypot(...src.rotation)-1)<.01,"node rotation");
        node.rotation = src.rotation.map(x=>x/Math.hypot(...src.rotation));
      }
      for (const k of ["scale","translation"]) if(src[k]!=null) check(vector(src[k],3),"node "+k);
      if(src.extras?.edgepress?.explode!=null) check(vector(src.extras.edgepress.explode,3) &&
        src.extras.edgepress.explode.every(v=>Math.abs(v)<=100),"explode vector");
      nodes.set(id,node);
      for(const child of src.children || []) visit(child,node,depth+1);
    }
    for(const id of roots) visit(id,null,0);

    function getSkin(index) {
      if(skins.has(index)) return skins.get(index);
      const skin = doc.skins?.[index];
      check(skin?.joints?.length>0 && skin.joints.length<=512 && skins.size<64,"skin size");
      const joints = skin.joints.map(id=>nodes.get(id));
      const inverse = skin.inverseBindMatrices==null ? joints.map(()=>identity) : accessor(skin.inverseBindMatrices,"MAT4");
      check(joints.every(Boolean) && inverse.length>=joints.length,"skin joints");
      const result = {joints,inverse,palette:new Float32Array(joints.length*16)};
      skins.set(index,result);
      return result;
    }

    function materialFor(p,mesh) {
      const src = doc.materials?.[p.material] || {}, mr = src.pbrMetallicRoughness || {};
      const base = mr.baseColorFactor ?? [1,1,1,1];
      check((p.material==null || (Number.isInteger(p.material) && doc.materials?.[p.material])) &&
        vector(base,4) && base.every(unit) && unit(mr.metallicFactor??1) && unit(mr.roughnessFactor??1),"material");
      const material = mesh.material;
      material.color = base.slice(0,3).map(x=>x===1?255:255*(x<=.0031308 ? 12.92*x : 1.055*x**(1/2.4)-.055));
      material.metalness = mr.metallicFactor ?? 1;
      material.roughness = mr.roughnessFactor ?? 1;
      material.type = material.metalness>.5 ? "metallic" : "clay";
      const maps = {};
      const pbr = material.pbr = {
        base, maps, emissive:src.emissiveFactor || [0,0,0],
        strength:src.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1,
        unlit:!!src.extensions?.KHR_materials_unlit,
        normalScale:src.normalTexture?.scale ?? 1, occlusion:src.occlusionTexture?.strength ?? 1,
        alphaMode:src.alphaMode || "OPAQUE", cutoff:src.alphaCutoff ?? .5, doubleSided:!!src.doubleSided
      };
      check(["OPAQUE","MASK","BLEND"].includes(pbr.alphaMode),"alpha mode");
      check(vector(pbr.emissive,3) && pbr.emissive.every(unit) && Number.isFinite(pbr.strength) &&
        pbr.strength>=0 && unit(pbr.occlusion) && Number.isFinite(pbr.cutoff) && pbr.cutoff>=0 &&
        Number.isFinite(pbr.normalScale),"material factors");
      material.doubleSided=pbr.doubleSided;
      if(pbr.alphaMode==="BLEND") material.opacity = base[3];
      for (const [name,info] of Object.entries({base:mr.baseColorTexture,mr:mr.metallicRoughnessTexture,
        normal:src.normalTexture,ao:src.occlusionTexture,emissive:src.emissiveTexture})) {
        if(!info) continue;
        const transform = info.extensions?.KHR_texture_transform || {};
        const uv = transform.texCoord ?? info.texCoord ?? 0;
        check((uv===0 || uv===1) && p.attributes["TEXCOORD_"+uv]!=null,"missing UV");
        const [sx,sy]=transform.scale??[1,1], [ox,oy]=transform.offset??[0,0], angle=transform.rotation??0;
        check([sx,sy,ox,oy,angle].every(Number.isFinite),"texture transform");
        const cos=Math.cos(angle), sin=Math.sin(angle);
        const matrix=[sx*cos,sx*sin,0, -sy*sin,sy*cos,0, ox,oy,1];
        const texture = doc.textures?.[info.index], source = texture?.extensions?.EXT_texture_webp?.source ?? texture?.source;
        const image = doc.images?.[source], view = doc.bufferViews?.[image?.bufferView];
        const start = view?.byteOffset ?? 0;
        check(Number.isInteger(source) && image?.uri==null && view?.buffer===0 && ["image/png","image/jpeg","image/webp"].includes(image?.mimeType) &&
          Number.isSafeInteger(start) && start>=0 && Number.isSafeInteger(view.byteLength) &&
          view.byteLength>0 && start+view.byteLength<=length,"embedded image");
        if (!images.has(source)) images.set(source,{
          bytes:new Uint8Array(buffer,end+8+start,view.byteLength),type:image.mimeType,parts:[]
        });
        const sampler = doc.samplers?.[texture.sampler] || {};
        check((texture.sampler==null || doc.samplers?.[texture.sampler]) && [sampler.wrapS,sampler.wrapT].every(x=>x==null || [33071,33648,10497].includes(x)) &&
          (sampler.magFilter==null || [9728,9729].includes(sampler.magFilter)) &&
          (sampler.minFilter==null || [9728,9729,9984,9985,9986,9987].includes(sampler.minFilter)),"texture sampler");
        const map = maps[name] = {uv,transform,sampler,matrix,source};
        images.get(source).parts.push({map,mesh,name});
      }
    }

    for(const node of nodes.values()) {
      if(node.mesh==null) continue;
      const src = doc.meshes?.[node.mesh], skin = node.skin==null ? null : getSkin(node.skin);
      check(src?.primitives?.length,"missing mesh");
      const count = src.primitives[0].targets?.length ?? 0;
      check(count<=32,"morph count");
      node.weights = node.weights ?? src.weights ?? new Array(count).fill(0);
      check(node.weights.length===count && node.weights.every(Number.isFinite),"morph weights");
      for(const p of src.primitives) {
        const mode=p.mode ?? 4;
        check([4,5,6].includes(mode) && meshes.length<1024 && p.attributes,"expected triangle mesh");
        const points = accessor(p.attributes.POSITION,"VEC3","position");
        check((verticesLeft-=points.length)>=0,"vertex limit");
        const raw = p.indices==null ? points.map((_,i)=>i) : accessor(p.indices,"SCALAR","index");
        const countIndices = mode===4 ? raw.length : 3*(raw.length-2);
        check(raw.length>=3 && countIndices%3===0 && (indicesLeft-=countIndices)>=0 &&
          raw.every(i=>i<points.length),"triangle index");
        const indices=mode===4?raw:[];
        if(mode!==4) for(let i=2;i<raw.length;i++) {
          const a=mode===6 ? raw[0] : raw[i-2], b=raw[i-1], c=raw[i];
          if (a===b || a===c || b===c) continue;
          if(mode===5 && i%2) indices.push(b,a,c);
          else indices.push(a,b,c);
        }
        check(indices.length>0,"empty triangles");
        function attribute(name,type,format,attrs=p.attributes) {
          if(attrs[name]==null) return null;
          const data = accessor(attrs[name],type,format);
          check(data.length===points.length,"attribute count");
          return data;
        }
        const faces = [];
        for(let i=0;i<indices.length;i+=3) faces.push(indices.slice(i,i+3));
        const geo = new Geometry(points.map(()=>[0,0,0]),faces,{normalize:false});
        const mesh = new Mesh(geo,new Material());
        materialFor(p,mesh);
        const targets = p.targets || [];
        check(targets.length===count && (morphLeft-=count*points.length)>=0,"morph bounds");
        const morph = targets.map(t=>["POSITION","NORMAL","TANGENT"].map(k=>attribute(k,"VEC3",k==="POSITION"?"delta":"direction",t)));
        const sets = [];
        if(skin) {
          check(p.attributes.JOINTS_2==null && p.attributes.WEIGHTS_2==null,"too many influences");
          for(let k=0;k<2;k++) {
            const joints = attribute("JOINTS_"+k,"VEC4","joint");
            const weights = attribute("WEIGHTS_"+k,"VEC4","unit");
            if(k && !joints && !weights) break;
            check(joints && weights && joints.every(v=>v.every(j=>j<skin.joints.length)) &&
              weights.every(v=>v.every(w=>w>=0)),"skin attributes");
            sets.push({joints,weights});
          }
          for(let i=0;i<points.length;i++) {
            let total = 0;
            for(const set of sets) for(const w of set.weights[i]) total+=w;
            check(total>0,"zero skin weight");
          }
        }
        const color = doc.accessors?.[p.attributes.COLOR_0];
        if(color) check(["VEC3","VEC4"].includes(color.type),"vertex color");
        const colors = attribute("COLOR_0",color?.type,"unit");
        if(colors) check(colors.every(v=>v.every(unit)),"vertex color");
        const meta=node.extras?.edgepress;
        const name=String(meta?.part ?? node.name ?? src.name ?? "part-"+(node.id+1)).slice(0,256);
        mesh.userData.partName=name;
        mesh.userData.partId=node.id;
        const normals = attribute("NORMAL","VEC3","direction");
        const tangents=normals ? attribute("TANGENT","VEC4","direction") : null;
        if(tangents) check(tangents.every(t=>Math.abs(t[3])===1),"tangent orientation");
        const uv=attribute("TEXCOORD_0","VEC2","uv"), uv1=attribute("TEXCOORD_1","VEC2","uv");
        Object.assign(geo,{uv,uv1,colors,normals:normals?.map(()=>[0,0,0]),tangents:tangents?.map(()=>[0,0,0,1])});
        const part = {mesh,node,name,points,indices,geo,skin,sets,morph,normals,tangents,uv,uv1,
          colors,explodeDir:[0,0,0],offset:[0,0,0],deforming:!!skin || !!morph.length};
        bindings.push(part);
        meshes.push(mesh);
      }
    }
    check(meshes.length,"empty scene");
    let fit = identity;
    let explodeFactor = 0;

    // Rigid nodes stay in object space on the GPU. Skinning blends the joint
    // matrices before transforming positions, normals and tangent frames.
    let disposed=false;
    const blended=new Float64Array(16), normal=new Float64Array(9);
    function inverseTranspose(m) {
      for(let i=0;i<3;i++) {
        const a=((i+1)%3)*4,b=((i+2)%3)*4;
        normal[i*3]   = m[a+1]*m[b+2]-m[a+2]*m[b+1];
        normal[i*3+1] = m[a+2]*m[b]-m[a]*m[b+2];
        normal[i*3+2] = m[a]*m[b+1]-m[a+1]*m[b];
      }
      const sign=Math.sign(normal[0]*m[0]+normal[1]*m[1]+normal[2]*m[2]) || 1;
      if(sign<0) for(let i=0;i<9;i++) normal[i]*=-1;
      return sign;
    }
    function deform(dynamicOnly=false) {
      if(disposed) return;
      for(const part of bindings) {
        const {node,points,geo,morph,skin,sets,offset,normals,tangents} = part;
        if(dynamicOnly && !part.deforming) continue;
        let m=node.world, sign=inverseTranspose(m);
        geo.reflected=!skin && sign<0;
        for(let i=0;i<points.length;i++) {
          const p=points[i], n=normals?.[i], t=tangents?.[i];
          let x=p[0], y=p[1], z=p[2];
          let nx=n?.[0], ny=n?.[1], nz=n?.[2], tx=t?.[0], ty=t?.[1], tz=t?.[2];
          for(let j=0;j<morph.length;j++) {
            const w=node.weights[j];
            if(!w) continue;
            const [dp,dn,dt]=morph[j];
            if(dp) {x+=w*dp[i][0]; y+=w*dp[i][1]; z+=w*dp[i][2];}
            if(n && dn) {nx+=w*dn[i][0]; ny+=w*dn[i][1]; nz+=w*dn[i][2];}
            if(t && dt) {tx+=w*dt[i][0]; ty+=w*dt[i][1]; tz+=w*dt[i][2];}
          }
          if(skin) {
            blended.fill(0);
            for(const set of sets) for(let j=0;j<4;j++) {
              const w=set.weights[i][j];
              if(!w) continue;
              const at=set.joints[i][j]*16;
              for(let k=0;k<16;k++) blended[k]+=w*skin.palette[at+k];
            }
            m=blended;
            if(n) sign=inverseTranspose(m);
          }
          const dst=geo.vertices[i];
          for(let k=0;k<3;k++) dst[k]=(m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12])/(m[15]||1)+offset[k];
          if(n) {
            const dir=geo.normals[i];
            for(let k=0;k<3;k++) dir[k]=normal[k]*nx+normal[k+3]*ny+normal[k+6]*nz;
            const size=Math.hypot(...dir)||1;
            for(let k=0;k<3;k++) dir[k]/=size;
          }
          if(t) {
            const dir=geo.tangents[i];
            for(let k=0;k<3;k++) dir[k]=m[k]*tx+m[k+4]*ty+m[k+8]*tz;
            const size=Math.hypot(dir[0],dir[1],dir[2])||1;
            for(let k=0;k<3;k++) dir[k]/=size;
            dir[3]=sign*t[3];
          }
        }
        geo.version=(geo.version||0)+1;
      }
    }
    function offsets() {
      for(const part of bindings) {
        const {offset,explodeDir:d,node}=part;
        const axis=nodes.get(node.extras?.edgepress?.relativeTo);
        let factor=explodeFactor;
        if(axis && factor) {
          const m=axis.world;
          for(let i=0;i<3;i++) offset[i]=d[0]*m[i]+d[1]*m[4+i]+d[2]*m[8+i];
          factor*=Math.hypot(...d)/(Math.hypot(...offset)||1);
          for(let i=0;i<3;i++) offset[i]*=factor;
        } else for(let i=0;i<3;i++) offset[i]=d[i]*factor;
      }
    }
    function pose(cpu=true) {
      if(disposed) return;
      for(const node of nodes.values()) {
        node.world = multiply(node.parent?.world || fit,local(node));
        check(node.world.every(v=>Number.isFinite(Math.fround(v))),"invalid transform");
      }
      for(const {palette,joints,inverse} of skins.values()) {
        for(let i=0;i<joints.length;i++) palette.set(multiply(joints[i].world,inverse[i]),i*16);
      }
      offsets();
      deform(!cpu);
    }
    pose();
    const min = [Infinity,Infinity,Infinity], max = min.map(v=>-v);
    for(const {geo} of bindings) for(const v of geo.vertices) for(let j=0;j<3;j++) {
      min[j]=Math.min(min[j],v[j]); max[j]=Math.max(max[j],v[j]);
    }
    const scale = 2.05*scaleHint/(Math.max(...max.map((x,i)=>x-min[i])) || 1);
    check(Number.isFinite(scale) && min.every(Number.isFinite) && max.every(Number.isFinite),"invalid bounds");
    fit = identity.slice();
    for(let i=0;i<3;i++) { fit[i*5]=scale; fit[12+i]=-(max[i]+min[i])*scale*.5; }

    const clips=doc.animations || [];
    const rest=new Map();
    for(const node of nodes.values()) rest.set(node,{translation:node.translation,scale:node.scale,rotation:node.rotation,weights:node.weights});
    let duration=0,tracks=[],clipName=null;
    function selectClip(name, cpu=true) {
      if(disposed) return;
      const clip=name==="none"?null:name==null||name===""?clips[0]:Number.isInteger(name)?clips[name]:clips.find(c=>c.name===name);
      if(name!=null && name!=="" && name!=="none") check(clip,"unknown animation");
      let length=0, keysLeft=1000000;
      const next=[],targets=new Set();
      for(const {sampler,target} of clip?.channels || []) {
        const node=nodes.get(target?.node);
        if(!node) continue;
        const s=clip.samplers?.[sampler],path=target.path,key=node.id+"."+path;
        check(s && !node.matrix && !targets.has(key) && ["rotation","translation","scale","weights"].includes(path) &&
          ["STEP","LINEAR","CUBICSPLINE"].includes(s.interpolation || "LINEAR"),"animation format");
        targets.add(key);
        const times=accessor(s.input,"SCALAR"), cubic=s.interpolation==="CUBICSPLINE";
        const count=times.length*(cubic?3:1);
        const width=path==="weights"?node.weights?.length:1;
        let values=accessor(s.output,path==="weights"?"SCALAR":path==="rotation"?"VEC4":"VEC3",
          path==="weights"||path==="rotation"?"animation":"float");
        check(width && values.length===count*width && (keysLeft-=values.length)>=0 &&
          times.every((t,i)=>t>=0 && (!i || t>times[i-1])),"animation timing");
        if(path==="weights") values=Array.from({length:count},(_,i)=>values.slice(i*width,(i+1)*width));
        if(path==="rotation") values=values.map((v,i)=>{
          if(cubic && i%3!==1) return v;
          const len=Math.hypot(...v);
          check(Math.abs(len-1)<.01,"rotation key");
          return v.map(n=>n/len);
        });
        length=Math.max(length,times.at(-1));
        next.push({times,values,path,node,cubic,step:s.interpolation==="STEP"});
      }
      for(const [node,state] of rest) Object.assign(node,state);
      tracks=next;
      duration=length;
      clipName=clip?.name??(clip?clips.indexOf(clip):null);
      seek(0,cpu);
    }
    function seek(time,cpu=true) {
      if(disposed) return;
      check(Number.isFinite(time),"invalid time");
      for(const track of tracks) track.node[track.path]=sample(track,time);
      pose(cpu);
    }
    selectClip(options.clip);
    // All material primitives of an assembly remain joined. The author can
    // specify a signed displacement and a moving reference node in extras.
    const groups=new Map();
    for(const part of bindings) {
      const {node,geo}=part;
      if(!groups.has(node)) groups.set(node,{name:part.name,sum:[0,0,0],count:0,parts:[]});
      const group=groups.get(node);
      for(const v of geo.vertices) for(let k=0;k<3;k++) group.sum[k]+=v[k];
      group.count+=geo.vertices.length;
      group.parts.push(part);
    }
    for(const [node,{sum,count,parts}] of groups) {
      const center=sum.map(x=>x/count);
      const len=Math.hypot(...center);
      const direction=node.extras?.edgepress?.explode ??
        (len>.04 && groups.size>1 ? center.map(n=>n*(.6/len+.36)) : [0,0,0]);
      for(const part of parts) part.explodeDir=direction;
    }
    function setExplode(value,cpu=true) {
      const next=Math.max(0,Math.min(1,Number(value)||0));
      if(disposed || next===explodeFactor) return;
      explodeFactor=next;
      offsets();
      deform(!cpu);
    }
    function getParts() { return Array.from(groups.values(),p=>p.name); }
    async function loadTextures(signal) {
      let texels = 4194304;
      for(const {bytes,type,parts} of images.values()) {
        signal?.throwIfAborted();
        if(disposed) return;
        const [width,height]=dimensions(bytes,type);
        check(width>0 && height>0 && width<=8192 && height<=8192 && width*height<=16777216,"image dimensions");
        const bitmap = await createImageBitmap(new Blob([bytes],{type}),{colorSpaceConversion:"none",premultiplyAlpha:"none",imageOrientation:"none"});
        try {
          signal?.throwIfAborted();
          if(disposed) return;
          check(bitmap.width===width && bitmap.height===height,"decoded dimensions");
          const ratio = Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1,Math.round(bitmap.width*ratio));
          canvas.height = Math.max(1,Math.round(bitmap.height*ratio));
          check((texels-=canvas.width*canvas.height)>=0,"texture budget");
          const ctx = canvas.getContext("2d");
          check(ctx,"texture decode");
          ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
          const pixels = ctx.getImageData(0,0,canvas.width,canvas.height);
          canvas.width=canvas.height=0;
          for(const {map,mesh,name} of parts) {
            map.pixels = pixels;
            if(name==="base") mesh.userData.diffuseMap = pixels;
          }
        } finally {bitmap.close();}
      }
      images.clear();
    }

    function dispose() {
      disposed=true;
      images.clear(); groups.clear(); rest.clear(); nodes.clear(); skins.clear(); cache.clear();
      for(const mesh of meshes) {
        delete mesh.userData.diffuseMap;
        for(const map of Object.values(mesh.material.pbr.maps)) delete map.pixels;
      }
      meshes.length=bindings.length=tracks.length=0;
      buffer=null;
      binary=null;
    }
    const firstCam = doc.cameras?.find(c => c?.type === "perspective" && Number.isFinite(c.perspective?.yfov));
    const cameraHint = firstCam ? { fov: Math.round(firstCam.perspective.yfov * 180 / Math.PI) } : null;
    const loop=(time,_dt,_controls,_pointer,cpu=true)=>seek(duration?((time%duration)+duration)%duration:0,cpu);
    return {meshes,bindings,seek,selectClip,loadTextures,deform,setExplode,getParts,dispose,cameraHint,
      clips:clips.map((clip,i)=>clip.name??i), get clip(){return clipName;},get duration(){return duration;},
      get onFrame(){return duration?loop:null;}};

  };
});
