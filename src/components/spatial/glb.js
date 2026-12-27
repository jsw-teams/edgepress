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
    const { times, values, path, step } = track;
    let lo = 0, hi = times.length-1;
    while (lo < hi) {
      const mid = (lo+hi+1) >>> 1;
      if (times[mid] <= time) lo = mid;
      else hi = mid-1;
    }
    const a = values[lo], b = values[lo+1];
    if (!b || step || time <= times[lo]) return a;
    const t = (time-times[lo])/(times[lo+1]-times[lo]);
    let left = 1-t, right = t;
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
    const data = new DataView(buffer);
    const word = i => data.getUint32(i,true);
    check(buffer.byteLength >= 28 && word(0) === 0x46546c67 && word(4) === 2 &&
      word(8) === buffer.byteLength && word(16) === 0x4e4f534a, "invalid header");
    const end = 20+word(12);
    check(end+8 <= buffer.byteLength && word(end+4) === 0x004e4942 &&
      end+8+word(end) <= buffer.byteLength, "missing binary chunk");
    const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,word(12))));
    check(doc.asset?.version === "2.0" && !doc.extensionsRequired?.length &&
      doc.buffers?.length === 1 && !doc.buffers[0].uri && doc.buffers[0].byteLength <= word(end), "unsupported asset");
    const binary = new DataView(buffer,end+8,word(end));
    const cache = new Map();
    let budget = 1000000;
    function accessor(index,type) {
      const a = doc.accessors?.[index];
      check(a && !a.sparse && a.type === type && !a.normalized, "accessor format");
      if (cache.has(index)) return cache.get(index);
      const view = doc.bufferViews?.[a.bufferView];
      const bytes = ({5121:1,5123:2,5125:4,5126:4})[a.componentType];
      const dim = ({SCALAR:1,VEC2:2,VEC3:3,VEC4:4})[type];
      check(view?.buffer === 0 && bytes && Number.isInteger(a.count) && a.count>0 &&
        (type === "SCALAR" || a.componentType === 5126), "invalid component");
      const stride = view.byteStride ?? bytes*dim, base = view.byteOffset ?? 0, offset = a.byteOffset ?? 0;
      check([base,offset,stride,view.byteLength].every(v=>Number.isSafeInteger(v) && v>=0) &&
        stride >= bytes*dim && offset+(a.count-1)*stride+bytes*dim <= view.byteLength &&
        base+view.byteLength <= doc.buffers[0].byteLength && (budget -= a.count*dim)>=0, "accessor bounds");
      const read = i => a.componentType===5126 ? binary.getFloat32(i,true) :
        bytes===1 ? binary.getUint8(i) : bytes===2 ? binary.getUint16(i,true) : binary.getUint32(i,true);
      const result = Array.from({length:a.count}, (_,i) => {
        const at = base+offset+i*stride;
        const value = Array.from({length:dim}, (_,j) => read(at+j*bytes));
        check(value.every(Number.isFinite),"non-finite data");
        return dim===1 ? value[0] : value;
      });
      cache.set(index,result);
      return result;
    }
    const roots = doc.scenes?.[doc.scene ?? 0]?.nodes;
    check(Array.isArray(roots), "missing scene");
    const meshes = [], nodes = new Map(), bindings = [], images = new Map();
    let verticesLeft = 120000, indicesLeft = 360000;
    function visit(id,parent,depth) {
      const src = doc.nodes?.[id];
      check(Number.isInteger(id) && src && !nodes.has(id) && depth<96 && nodes.size<4096 && src.skin == null, "node graph or skin");
      const node = { ...src, parent };
      nodes.set(id,node);
      if (src.mesh != null) {
        for (const p of doc.meshes[src.mesh].primitives) {
          check((p.mode ?? 4) === 4 && !p.targets, "expected triangle mesh");
          const points = accessor(p.attributes.POSITION,"VEC3");
          check((verticesLeft -= points.length)>=0,"vertex limit");
          const indices = p.indices == null ? points.map((_,i)=>i) : accessor(p.indices,"SCALAR");
          check(indices.length%3===0 && (indicesLeft -= indices.length)>=0 &&
            indices.every(i=>Number.isInteger(i) && i>=0 && i<points.length),"triangle index");
          const faces = [];
          for(let i=0;i<indices.length;i+=3) faces.push(indices.slice(i,i+3));
          const mat = doc.materials?.[p.material]?.pbrMetallicRoughness;
          const color = (mat?.baseColorFactor || (mat?.baseColorTexture ? [1,1,1,1] : [.6,.65,.72,1])).slice(0,3).map(x=>255*Math.pow(x,1/2.2));
          const geo = new Geometry(points.map(()=>[0,0,0]),faces,{normalize:false});
          const mesh = new Mesh(geo,new Material({color,type:mat?.metallicFactor>.5?"metallic":"clay",roughness:mat?.roughnessFactor ?? .65}));
          const texture = mat?.baseColorTexture;
          if (texture && p.attributes.TEXCOORD_0 != null && !texture.texCoord) {
            const source = doc.textures?.[texture.index]?.source;
            const image = doc.images?.[source];
            const view = doc.bufferViews?.[image?.bufferView];
            const start = view?.byteOffset ?? 0;
            check(view?.buffer===0 && ["image/png","image/jpeg"].includes(image?.mimeType) &&
              Number.isSafeInteger(start) && start>=0 && Number.isSafeInteger(view.byteLength) &&
              view.byteLength>0 && start+view.byteLength<=binary.byteLength, "embedded image");
            geo.uv = accessor(p.attributes.TEXCOORD_0,"VEC2");
            check(geo.uv.length===points.length,"UV count");
            if (!images.has(source)) images.set(source, {
              bytes:new Uint8Array(buffer,end+8+start,view.byteLength), type:image.mimeType, parts:[]
            });
            images.get(source).parts.push(mesh);
          }
          meshes.push(mesh);
          bindings.push({node,points,geo});
        }
      }
      for(const child of src.children || []) visit(child,node,depth+1);
    }
    for(const id of roots) visit(id,null,0);
    check(meshes.length,"empty scene");
    let fit = identity;
    function pose() {
      for(const node of nodes.values()) {
        const matrix = local(node);
        check(Array.isArray(matrix) && matrix.length===16 && matrix.every(Number.isFinite),"transform");
        node.world = multiply(node.parent?.world || fit,matrix);
      }
      for(const {node,points,geo} of bindings) {
        const m = node.world;
        for(let i=0;i<points.length;i++) {
          const [x,y,z] = points[i], dst = geo.vertices[i];
          for(let k=0;k<3;k++) dst[k] = m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12];
        }
      }
    }
    pose();
    const min = [Infinity,Infinity,Infinity], max = min.map(v=>-v);
    for(const {geo} of bindings) for(const v of geo.vertices) for(let j=0;j<3;j++) {
      min[j]=Math.min(min[j],v[j]); max[j]=Math.max(max[j],v[j]);
    }
    const scale = 2.05*(options.scale ?? 1)/(Math.max(...max.map((x,i)=>x-min[i])) || 1);
    fit = identity.slice();
    for(let i=0;i<3;i++) { fit[i*5]=scale; fit[12+i]=-(max[i]+min[i])*scale*.5; }
    pose();
    const clips = doc.animations || [];
    const clip = options.clip === "none" ? null : options.clip ? clips.find(c=>c.name===options.clip) : clips[0];
    if (options.clip && options.clip !== "none") check(clip,"unknown animation");
    let duration = 0;
    const tracks = (clip?.channels || []).map(({sampler,target}) => {
      const s = clip.samplers[sampler], path = target.path;
      check(["rotation","translation","scale"].includes(path) && ["STEP","LINEAR"].includes(s.interpolation || "LINEAR"),"animation format");
      const times = accessor(s.input,"SCALAR"), values = accessor(s.output,path==="rotation"?"VEC4":"VEC3");
      check(times.length === values.length && times.every((t,i)=>t>=0 && (!i || t>times[i-1])),"animation timing");
      duration = Math.max(duration,times.at(-1));
      return {times,values,path,node:nodes.get(target.node),step:s.interpolation==="STEP"};
    }).filter(track=>track.node);
    function seek(time) {
      for (const track of tracks) track.node[track.path] = sample(track,time);
      pose();
    }
    if (tracks.length) seek(0);
    async function loadTextures() {
      let texels = 4194304;
      for (const {bytes,type,parts} of images.values()) {
        const bitmap = await createImageBitmap(new Blob([bytes],{type}));
        try {
          const ratio = Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1,Math.round(bitmap.width*ratio));
          canvas.height = Math.max(1,Math.round(bitmap.height*ratio));
          check((texels -= canvas.width*canvas.height)>=0, "texture budget");
          const ctx = canvas.getContext("2d");
          ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
          const pixels = ctx.getImageData(0,0,canvas.width,canvas.height);
          for (const mesh of parts) mesh.userData.diffuseMap = pixels;
        } finally { bitmap.close(); }
      }
      images.clear();
    }
    return { meshes, duration, seek, loadTextures, onFrame: duration ? t=>seek(t%duration) : null };
  };
});
