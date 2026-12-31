// Self-contained glTF 2.0 binaries. No external resources or executable content.
(window.EdgePress3DQueue ||= []).push(engine => {
  const { Mesh, Material, Geometry } = engine;
  const check = (ok, why) => { if (!ok) throw new Error("GLB: " + why); };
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
  engine.parseGLB = function parseGLB(buffer, options = {}) {
    check(buffer.byteLength<=16777216,"size limit");
    const data = new DataView(buffer);
    const word = i => data.getUint32(i,true);
    check(buffer.byteLength >= 28 && word(0) === 0x46546c67 && word(4) === 2 &&
      word(8) === buffer.byteLength && word(16) === 0x4e4f534a, "invalid header");
    const end = 20+word(12);
    check(end+8 <= buffer.byteLength && word(end+4) === 0x004e4942 &&
      end+8+word(end) <= buffer.byteLength, "missing binary chunk");
    const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,word(12))));
    check(doc.asset?.version === "2.0" && (doc.extensionsRequired || []).every(x=>["KHR_texture_transform","KHR_materials_emissive_strength","KHR_materials_unlit"].includes(x)) &&
      doc.buffers?.length === 1 && !doc.buffers[0].uri && doc.buffers[0].byteLength <= word(end), "unsupported asset");
    const binary = new DataView(buffer,end+8,word(end));
    const cache = new Map();
    let budget = 6000000;
    const sizes = {5121:1,5123:2,5125:4,5126:4};
    const read = (type,i) => type===5126 ? binary.getFloat32(i,true) :
      type===5121 ? binary.getUint8(i) : type===5123 ? binary.getUint16(i,true) : binary.getUint32(i,true);
    function layout(ref,count,width) {
      const view = doc.bufferViews?.[ref.bufferView];
      const stride = view?.byteStride ?? width, base = view?.byteOffset ?? 0, offset = ref.byteOffset ?? 0;
      check(view?.buffer===0 && [base,offset,stride,view.byteLength].every(v=>Number.isSafeInteger(v) && v>=0) &&
        stride>=width && offset+(count-1)*stride+width<=view.byteLength &&
        base+view.byteLength<=doc.buffers[0].byteLength,"accessor bounds");
      return {start:base+offset,stride};
    }
    function accessor(index,type,format="float") {
      const a = doc.accessors?.[index], component = a?.componentType;
      const integer = component===5121 || component===5123;
      check(a && a.type===type && (format==="index" ? (integer || component===5125) && !a.normalized :
        format==="joint" ? integer && !a.normalized :
        (component===5126 && !a.normalized) || (format==="unit" && integer && a.normalized)), "accessor format");
      if (cache.has(index)) return cache.get(index);
      const bytes = sizes[component], dim = ({SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16})[type];
      check(Number.isInteger(a.count) && a.count>0 && (budget-=a.count*dim)>=0,"accessor budget");
      const divisor = a.normalized ? (bytes===1 ? 255 : 65535) : 1;
      const element = at => {
        if (dim===1) {
          const v = at==null ? 0 : read(component,at);
          check(Number.isFinite(v),"non-finite scalar");
          return v;
        }
        const v = new Array(dim);
        for(let i=0;i<dim;i++) {
          v[i] = at==null ? 0 : read(component,at+i*bytes)/divisor;
          check(Number.isFinite(v[i]),"non-finite data");
        }
        return v;
      };
      const view = a.bufferView==null ? null : layout(a,a.count,dim*bytes);
      const result = Array.from({length:a.count},(_,i)=>element(view && view.start+i*view.stride));
      if (a.sparse) {
        const {indices,values,count} = a.sparse;
        const code = indices.componentType;
        check([5121,5123,5125].includes(code) && Number.isInteger(count) && count>0 && count<=a.count,"sparse format");
        const ix = layout(indices,count,sizes[code]), data = layout(values,count,dim*bytes);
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
      const node = {...src,parent};
      if(src.matrix) check(Array.isArray(src.matrix) && src.matrix.length===16 && src.matrix.every(Number.isFinite),"node matrix");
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

    function materialFor(p,mesh,attribute) {
      const src = doc.materials?.[p.material] || {}, mr = src.pbrMetallicRoughness || {};
      const base = mr.baseColorFactor || [1,1,1,1];
      const material = mesh.material;
      material.color = base.slice(0,3).map(x=>255*Math.pow(x,1/2.2));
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
      if(pbr.alphaMode==="BLEND") material.opacity = base[3];
      for (const [name,info] of Object.entries({base:mr.baseColorTexture,mr:mr.metallicRoughnessTexture,
        normal:src.normalTexture,ao:src.occlusionTexture,emissive:src.emissiveTexture})) {
        if(!info) continue;
        const transform = info.extensions?.KHR_texture_transform || {};
        const uv = transform.texCoord ?? info.texCoord ?? 0;
        check((uv===0 || uv===1) && p.attributes["TEXCOORD_"+uv]!=null,"missing UV");
        if(name==="base") mesh.geometry.uv = attribute("TEXCOORD_"+uv,"VEC2","unit");
        const texture = doc.textures?.[info.index], source = texture?.source;
        const image = doc.images?.[source], view = doc.bufferViews?.[image?.bufferView];
        const start = view?.byteOffset ?? 0;
        check(view?.buffer===0 && ["image/png","image/jpeg","image/webp"].includes(image?.mimeType) &&
          Number.isSafeInteger(start) && start>=0 && Number.isSafeInteger(view.byteLength) &&
          view.byteLength>0 && start+view.byteLength<=binary.byteLength,"embedded image");
        if (!images.has(source)) images.set(source,{
          bytes:new Uint8Array(buffer,end+8+start,view.byteLength),type:image.mimeType,parts:[]
        });
        const sampler = doc.samplers?.[texture.sampler] || {};
        check([sampler.wrapS,sampler.wrapT].every(x=>x==null || [33071,33648,10497].includes(x)) &&
          (sampler.magFilter==null || [9728,9729].includes(sampler.magFilter)) &&
          (sampler.minFilter==null || [9728,9729,9984,9985,9986,9987].includes(sampler.minFilter)),"texture sampler");
        const map = maps[name] = {uv,transform,sampler};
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
        check((p.mode ?? 4)===4 && meshes.length<1024,"expected triangle mesh");
        const points = accessor(p.attributes.POSITION,"VEC3");
        check((verticesLeft-=points.length)>=0,"vertex limit");
        const indices = p.indices==null ? points.map((_,i)=>i) : accessor(p.indices,"SCALAR","index");
        check(indices.length%3===0 && (indicesLeft-=indices.length)>=0 &&
          indices.every(i=>i<points.length),"triangle index");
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
        materialFor(p,mesh,attribute);
        const targets = p.targets || [];
        check(targets.length===count && (morphLeft-=count*points.length)>=0,"morph bounds");
        const morph = targets.map(t=>["POSITION","NORMAL","TANGENT"].map(k=>attribute(k,"VEC3","float",t)));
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
        if (colors && colors.length && !doc.materials?.[p.material]?.pbrMetallicRoughness?.baseColorFactor) {
          let r = 0, g = 0, b = 0;
          for (const c of colors) { r += c[0]; g += c[1]; b += c[2]; }
          const n = colors.length;
          mesh.material.color = [255 * Math.pow(r / n, 1 / 2.2), 255 * Math.pow(g / n, 1 / 2.2), 255 * Math.pow(b / n, 1 / 2.2)];
        }
        if (mesh.material.pbr?.emissive?.some(v => v > 0.01)) {
          mesh.userData.emissive = mesh.material.pbr.emissive;
        }
        if (mesh.material.pbr?.unlit) mesh.userData.unlit = true;
        mesh.userData.partName = node.name || src.name || `part-${bindings.length + 1}`;
        let normals = attribute("NORMAL","VEC3");
        if (!normals && points.length) {
          // Compute smooth vertex normals when omitted in GLB
          normals = points.map(() => [0, 0, 0]);
          for (const [i0, i1, i2] of faces) {
            const a = points[i0], b = points[i1], c = points[i2];
            const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
            const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
            const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            for (const idx of [i0, i1, i2]) { normals[idx][0] += nx; normals[idx][1] += ny; normals[idx][2] += nz; }
          }
          for (const n of normals) {
            const len = Math.hypot(n[0], n[1], n[2]) || 1;
            n[0] /= len; n[1] /= len; n[2] /= len;
          }
        }
        const part = {mesh,node,name:mesh.userData.partName,points,indices,geo,skin,sets,morph,
          normals, tangents:attribute("TANGENT","VEC4"),
          uv:attribute("TEXCOORD_0","VEC2","unit"), uv1:attribute("TEXCOORD_1","VEC2","unit"),
          colors, explodeDir:[0,0,0]};
        bindings.push(part);
        meshes.push(mesh);
      }
    }
    check(meshes.length,"empty scene");
    let fit = identity;
    let explodeFactor = 0;
    // CPU reference pose for fitting, API consumers and the Canvas backend.
    function deform() {
      for(const part of bindings) {
        const {node,points,geo,morph,skin,sets,explodeDir} = part;
        const m = node.world;
        const ex = explodeFactor ? explodeDir[0] * explodeFactor : 0;
        const ey = explodeFactor ? explodeDir[1] * explodeFactor : 0;
        const ez = explodeFactor ? explodeDir[2] * explodeFactor : 0;
        for(let i=0;i<points.length;i++) {
          let [x,y,z] = points[i];
          for(let j=0;j<morph.length;j++) {
            const delta = morph[j][0]?.[i], w = node.weights[j];
            if(!delta || !w) continue;
            x+=w*delta[0]; y+=w*delta[1]; z+=w*delta[2];
          }
          const dst = geo.vertices[i];
          if(!skin) {
            for(let k=0;k<3;k++) dst[k]=m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12];
            if (explodeFactor) { dst[0] += ex; dst[1] += ey; dst[2] += ez; }
            continue;
          }
          const a = skin.palette;
          dst.fill(0);
          let total = 0;
          for(const set of sets) for(let j=0;j<4;j++) {
            const w = set.weights[i][j];
            if(!w) continue;
            const offset = set.joints[i][j]*16;
            total+=w;
            for(let k=0;k<3;k++) {
              const n = offset+k;
              dst[k]+=w*(a[n]*x+a[n+4]*y+a[n+8]*z+a[n+12]);
            }
          }
          for(let k=0;k<3;k++) dst[k]/=total;
          if (explodeFactor) { dst[0] += ex; dst[1] += ey; dst[2] += ez; }
        }
      }
    }
    function pose(cpu=true) {
      for(const node of nodes.values()) {
        const matrix = local(node);
        check(Array.isArray(matrix) && matrix.length===16 && matrix.every(Number.isFinite),"transform");
        node.world = multiply(node.parent?.world || fit,matrix);
      }
      for(const {palette,joints,inverse} of skins.values()) {
        for(let i=0;i<joints.length;i++) palette.set(multiply(joints[i].world,inverse[i]),i*16);
      }
      if(cpu) deform();
    }
    pose();
    const min = [Infinity,Infinity,Infinity], max = min.map(v=>-v);
    for(const {geo} of bindings) for(const v of geo.vertices) for(let j=0;j<3;j++) {
      min[j]=Math.min(min[j],v[j]); max[j]=Math.max(max[j],v[j]);
    }
    const scale = 2.05*(options.scale ?? 1)/(Math.max(...max.map((x,i)=>x-min[i])) || 1);
    fit = identity.slice();
    for(let i=0;i<3;i++) { fit[i*5]=scale; fit[12+i]=-(max[i]+min[i])*scale*.5; }
    const clips = doc.animations || [];
    const clip = options.clip==="none" ? null : options.clip ? clips.find(c=>c.name===options.clip) : clips[0];
    if(options.clip && options.clip!=="none") check(clip,"unknown animation");
    let duration = 0, keysLeft = 1000000;
    const tracks = [];
    for(const {sampler,target} of clip?.channels || []) {
      const node = nodes.get(target.node);
      if(!node) continue;
      const s = clip.samplers[sampler], path = target.path;
      check(["rotation","translation","scale","weights"].includes(path) &&
        ["STEP","LINEAR","CUBICSPLINE"].includes(s.interpolation || "LINEAR"),"animation format");
      const times = accessor(s.input,"SCALAR"), cubic = s.interpolation==="CUBICSPLINE";
      const count = times.length*(cubic?3:1);
      const width = path==="weights" ? node.weights?.length : 1;
      let values = accessor(s.output,path==="weights" ? "SCALAR" : path==="rotation" ? "VEC4" : "VEC3");
      check(width && values.length===count*width && (keysLeft-=values.length)>=0 &&
        times.every((t,i)=>t>=0 && (!i || t>times[i-1])),"animation timing");
      if(path==="weights") values = Array.from({length:count},(_,i)=>values.slice(i*width,(i+1)*width));
      duration = Math.max(duration,times.at(-1));
      tracks.push({times,values,path,node,cubic,step:s.interpolation==="STEP"});
    }
    function seek(time,cpu=true) {
      for(const track of tracks) track.node[track.path] = sample(track,time);
      pose(cpu);
    }
    seek(0);
    // Compute radial disassembly vectors per part after fitting to normalized model space
    bindings.forEach((part, idx) => {
      const verts = part.geo.vertices;
      let cx = 0, cy = 0, cz = 0;
      for (const v of verts) { cx += v[0]; cy += v[1]; cz += v[2]; }
      const n = Math.max(1, verts.length);
      cx /= n; cy /= n; cz /= n;
      const len = Math.hypot(cx, cy, cz);
      if (len > 0.04) {
        const mag = 0.72 + Math.min(0.45, len * 0.45);
        part.explodeDir = [(cx / len) * mag, (cy / len) * mag, (cz / len) * mag];
      } else {
        const angle = (idx / Math.max(1, bindings.length)) * Math.PI * 2;
        part.explodeDir = [Math.cos(angle) * 0.55, ((idx % 3) - 1) * 0.35, Math.sin(angle) * 0.55];
      }
    });
    function setExplode(value) {
      const next = Math.max(0, Math.min(1, Number(value) || 0));
      if (next === explodeFactor) return;
      explodeFactor = next;
      deform();
    }
    function getParts() { return bindings.map((p) => p.name); }
    async function loadTextures() {
      let texels = 4194304;
      for(const {bytes,type,parts} of images.values()) {
        const bitmap = await createImageBitmap(new Blob([bytes],{type}),{colorSpaceConversion:"none",premultiplyAlpha:"none"});
        try {
          const ratio = Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1,Math.round(bitmap.width*ratio));
          canvas.height = Math.max(1,Math.round(bitmap.height*ratio));
          check((texels-=canvas.width*canvas.height)>=0,"texture budget");
          const ctx = canvas.getContext("2d");
          ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
          const pixels = ctx.getImageData(0,0,canvas.width,canvas.height);
          for(const {map,mesh,name} of parts) {
            map.pixels = pixels;
            if(name==="base") mesh.userData.diffuseMap = pixels;
          }
        } finally {bitmap.close();}
      }
      images.clear();
    }
    return {meshes,bindings,duration,seek,loadTextures,deform,setExplode,getParts,
      onFrame:duration ? t=>seek(t%duration) : null};
  };
});
