// Scene graph and the Canvas backend are also usable without a GPU context.
(() => {
  const runtime = window.EdgePress;
  const CONFIG = runtime?.config("spatial") || {};
  const REDUCED_MOTION = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const IS_LOW_MODE = () => document.documentElement.getAttribute("data-ep-data-saver") === "low";
  const clamp = (value,low,high) => Math.max(low,Math.min(high,value));
  const announceSR = message => runtime?.announce(message);

  // ---- Color Parsing Helpers ----
  function parseCssColor(str, fallback = [79, 91, 213]) {
    if (!str) return fallback;
    const s = String(str).trim();
    if (s.startsWith("#")) {
      const h = s.slice(1);
      if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
      if (h.length >= 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    const m = s.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
    if (m) return [+m[1], +m[2], +m[3]];
    return fallback;
  }

  function themeColors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      brand: parseCssColor(cs.getPropertyValue("--ep-color-brand"), [56, 61, 165]),
      accent: parseCssColor(cs.getPropertyValue("--ep-color-accent"), [14, 165, 233]),
      surface: parseCssColor(cs.getPropertyValue("--ep-color-surface"), [255, 255, 255]),
      text: parseCssColor(cs.getPropertyValue("--ep-color-text"), [24, 28, 42]),
      isDark: document.documentElement.dataset.themeMode === "dark" ||
        (document.documentElement.dataset.themeMode !== "light" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches)
    };
  }

  // ---- 3D Vector & Matrix Math (Three.js-style primitives) ----
  const Vec3 = {
    create(x = 0, y = 0, z = 0) { return [x, y, z]; },
    add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; },
    sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
    scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; },
    dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross(a, b) {
      return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0]
      ];
    },
    len(a) { return Math.hypot(a[0], a[1], a[2]); },
    norm(a) {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    },
    lerp(a, b, t) {
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
  };

  function rotateEuler(v, rx, ry, rz) {
    let [x, y, z] = v;
    if (ry) {
      const cy = Math.cos(ry), sy = Math.sin(ry);
      const nx = x * cy + z * sy;
      const nz = -x * sy + z * cy;
      x = nx; z = nz;
    }
    if (rx) {
      const cx = Math.cos(rx), sx = Math.sin(rx);
      const ny = y * cx - z * sx;
      const nz = y * sx + z * cx;
      y = ny; z = nz;
    }
    if (rz) {
      const cz = Math.cos(rz), sz = Math.sin(rz);
      const nx = x * cz - y * sz;
      const ny = x * sz + y * cz;
      x = nx; y = ny;
    }
    return [x, y, z];
  }

  function curlNoise3(x,y,z,time=0) {
    const X=x+time*.61, Y=y+time*.83, Z=z-time*.72;
    return [
      -Math.sin(X)*Math.sin(Y)-Math.cos(Z)*Math.cos(X),
      -Math.sin(Y)*Math.sin(Z)-Math.cos(X)*Math.cos(Y),
      -Math.sin(Z)*Math.sin(X)-Math.cos(Y)*Math.cos(Z)
    ];
  }

  // ---- Core Scene Graph Classes ----
  class Geometry {
    constructor(vertices = [], faces = [], options = {}) {
      this.vertices = vertices; // array of [x,y,z]
      this.faces = faces;       // array of [i0, i1, i2, ...]
      this.dynamic = Boolean(options.dynamic);
      this.updateVertices = options.updateVertices || null;
      this.baseVertices = this.dynamic ? vertices.map((v) => v.slice()) : null;
      if (options.normalize !== false) this.normalize();
    }
    normalize() {
      if (!this.vertices.length) return this;
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (const v of this.vertices) {
        if (v[0] < minX) minX = v[0]; if (v[0] > maxX) maxX = v[0];
        if (v[1] < minY) minY = v[1]; if (v[1] > maxY) maxY = v[1];
        if (v[2] < minZ) minZ = v[2]; if (v[2] > maxZ) maxZ = v[2];
      }
      const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
      const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ) || 1;
      const s = 2.05 / span;
      for (let i = 0; i < this.vertices.length; i++) {
        const v = this.vertices[i];
        v[0] = (v[0] - cx) * s;
        v[1] = (v[1] - cy) * s;
        v[2] = (v[2] - cz) * s;
      }
      if (this.baseVertices) {
        this.baseVertices = this.vertices.map((v) => v.slice());
      }
      return this;
    }
  }

  class Material {
    constructor(opts = {}) {
      this.type = opts.type || "metallic";
      this.color = opts.color || null;
      this.accent = opts.accent || null;
      this.metalness = opts.metalness ?? 0.72;
      this.roughness = opts.roughness ?? 0.24;
      this.opacity = opts.opacity ?? 1;
      this.wireframe = Boolean(opts.wireframe);
      this.doubleSided = Boolean(opts.doubleSided);
      this.shade = typeof opts.shade === "function" ? opts.shade : null;
    }
  }

  class Light {
    constructor({ type = "directional", direction = [0.6, 0.8, 1], color = [255, 255, 255], intensity = 1 } = {}) {
      this.type = type;
      this.direction = Vec3.norm(direction);
      this.color = color;
      this.intensity = intensity;
    }
  }

  class Mesh {
    constructor(geometry, material = new Material()) {
      this.geometry = geometry;
      this.material = material;
      this.position = [0, 0, 0];
      this.rotation = [0, 0, 0];
      this.scale = [1, 1, 1];
      this.visible = true;
      this.userData = {};
      this.onUpdate = null;
    }
  }

  class Group {
    constructor() {
      this.children = [];
      this.position = [0, 0, 0];
      this.rotation = [0, 0, 0];
      this.scale = [1, 1, 1];
      this.visible = true;
      this.userData = {};
    }
    add(...objects) {
      for (const object of objects) {
        if (!object || this.children.includes(object)) continue;
        const contains = item => item===this || (item instanceof Group && item.children.some(contains));
        if(contains(object)) throw new TypeError("Scene graph cycle");
        this.children.push(object);
      }
      return this;
    }
    remove(object) {
      this.children = this.children.filter(child => child !== object);
      return this;
    }
  }


  class PerspectiveCamera {
    constructor({ fov = 61.5, distance = 4.2, zoom = 1, rotation = [.34,.52,0], pan = [0,0], near=.08, far=100 } = {}) {
      if(![fov, distance, zoom, near, far,...rotation,...pan].every(Number.isFinite) ||
        fov<=0 || fov>=180 || zoom<=0 || distance<=0 || rotation.length!==3 || pan.length!==2 ||
        near<=0 || far<=near) throw new TypeError("Invalid camera");
      Object.assign(this,{fov,distance,zoom,near,far,rotation:[...rotation],pan:[...pan]});
    }
    project(point,width,height) {return project(point,this,width,height);}
  }
  function focalLength(camera,width,height) {
    return Math.min(width,height)*.5*(camera.zoom??1)/Math.tan((camera.fov??61.5)*Math.PI/360);
  }
  function project(point,camera,width,height) {
    const [x,y,z]=rotateEuler(point,...camera.rotation);
    const depth=camera.distance-z;
    if(depth<(camera.near??.08) || depth>(camera.far??100)) return null;
    const scale=focalLength(camera,width,height)/depth;
    return {x:width*(.5+(camera.pan?.[0]||0))+x*scale,y:height*(.5+(camera.pan?.[1]||0))-y*scale,depth};
  }
  function matrix(position=[0,0,0],rotation=[0,0,0],scale=[1,1,1],yaw=0) {
    const m=[];
    for(let k=0;k<3;k++) {
      const axis=[0,0,0]; axis[k]=scale[k];
      const v=rotateEuler(axis,...rotation);
      m.push(...(yaw?rotateEuler(v,0,yaw,0):v),0);
    }
    m.push(...position,1);
    return m;
  }
  function transform(m,v,w=1) {
    const [x,y,z]=v;
    return [m[0]*x+m[4]*y+m[8]*z+m[12]*w,
      m[1]*x+m[5]*y+m[9]*z+m[13]*w,
      m[2]*x+m[6]*y+m[10]*z+m[14]*w];
  }
  function multiply(a,b) {
    const m=[];
    for(let i=0;i<16;i+=4) m.push(...transform(a,[b[i],b[i+1],b[i+2]],b[i+3]),b[i+3]);
    return m;
  }
  function normalMatrix(m) {
    const a=m.slice(0,3),b=m.slice(4,7),c=m.slice(8,11);
    const det=Vec3.dot(a,Vec3.cross(b,c)), f=det?1/det:1;
    return [...Vec3.scale(Vec3.cross(b,c),f),0,...Vec3.scale(Vec3.cross(c,a),f),0,...Vec3.scale(Vec3.cross(a,b),f),0,0,0,0,1];
  }
  function meshMatrix(mesh) {
    return mesh.worldMatrix || matrix(mesh.position,mesh.rotation,mesh.scale,mesh.userData?.yaw);
  }
  class Scene {
    constructor() {
      this.children = [];
      this.lights = [];
      this.depthTest = true;
      this.fog = { near: 4.4, far: 9.5, opacity: 0.1, color: null };
    }
    add(...objs) {
      for (const o of objs) if (o && !this.children.includes(o)) this.children.push(o);
      return this;
    }
    remove(obj) {
      this.children = this.children.filter((c) => c !== obj);
      return this;
    }
    setLights(lights) {
      this.lights = lights;
      return this;
    }
    setFog(fog = {}) {
      const near=Number(fog.near),far=Number(fog.far),opacity=Number(fog.opacity);
      if(Number.isFinite(near)&&Number.isFinite(far)&&far>near&&Number.isFinite(opacity))
        this.fog={near,far,opacity:clamp(opacity,0,.65),color:Array.isArray(fog.color)&&fog.color.length>=3?fog.color.slice(0,3).map(value=>clamp(Number(value)||0,0,255)):null};
      else this.fog=null;
      return this;
    }
  }


  function flattenScene(scene) {
    if (!scene.children.some(object => object instanceof Group)) return scene;
    const children=[], path=new Set();
    const walk=(object,parent)=>{
      if(object.visible===false) return;
      if(path.has(object)) throw new TypeError("Scene graph cycle");
      if(!(object instanceof Group) && !parent) { children.push(object); return; }
      const local=meshMatrix(object), world=parent?multiply(parent,local):local;
      if(object instanceof Group) {
        path.add(object);
        for(const child of object.children) walk(child,world);
        path.delete(object);
      } else if(object.geometry) {
        children.push({...object,source:object,worldMatrix:world,position:world.slice(12,15)});
      }
    };
    for(const object of scene.children) walk(object);
    return {...scene,children,movingParts:null,fixedParts:null,liveScreen:null};
  }

  // Ear clipping on the dominant plane retains concavities and original winding.
  function triangulate(profile) {
    const cross=([x,y],[a,b],[c,d])=>(a-x)*(d-y)-(b-y)*(c-x);
    const n=profile.length;
    const area=profile.reduce((sum,[x,y],i)=>{
      const next=profile[(i+1)%n];
      return sum+x*next[1]-y*next[0];
    },0);
    if(!Number.isFinite(area) || Math.abs(area)<1e-14) throw new TypeError("Polygon must enclose an area");
    const sign=Math.sign(area), epsilon=Math.abs(area)*1e-12;
    const out=[], ring=Array.from({length:n},(_,i)=>i);
    const side=(a,b,c)=>cross(profile[a],profile[b],profile[c])*sign;
    for(let i=0;i<n;i++) for(let j=i+2;j<n;j++) {
      const a=(i+1)%n,b=(j+1)%n;
      if(i!==b && side(i,a,j)*side(i,a,b)<0 && side(j,b,i)*side(j,b,a)<0)
        throw new TypeError("Intersecting polygon edges");
    }
    while(ring.length>3) {
      let ear=false;
      const m=ring.length;
      for(let i=0;i<m;i++) {
        const a=ring[(i+m-1)%m],b=ring[i],c=ring[(i+1)%m];
        if(side(a,b,c)<=epsilon || ring.some(j=>j!==a && j!==b && j!==c &&
            side(a,b,j)>=-epsilon && side(b,c,j)>=-epsilon && side(c,a,j)>=-epsilon)) continue;
        ring.splice(i,1);
        out.push([a,b,c]);
        ear=true;
        break;
      }
      if(!ear) throw new TypeError("Degenerate polygon");
    }
    out.push(ring);
    return out;
  }
  function parseOBJ(text) {
    if(typeof text!=="string" || text.length>16777216) throw new TypeError("OBJ size limit");
    const records={v:[],vt:[],vn:[]}, keys=new Map(), vertices=[], faces=[], uv=[], normals=[];
    const invalid=reason=>{throw new TypeError("OBJ: "+reason);};
    let budget=3000000;
    function resolve(list,token) {
      const index=Number(token);
      const i=index<0 ? list.length+index : index-1;
      if(!/^-?\d+$/.test(token) || !Number.isSafeInteger(i) || i<0 || i>=list.length) invalid("index");
      return i;
    }
    for(const raw of text.split(/\r?\n/)) {
      const [op,...values]=raw.split("#",1)[0].trim().split(/\s+/);
      if(op==="v" || op==="vt" || op==="vn") {
        const list=records[op], data=values.map(Number);
        if(data.length<(op==="vt"?2:3) || !data.every(Number.isFinite) || list.length>=240000) invalid("attribute");
        list.push(op==="vt"?data.slice(0,2):op==="vn"?Vec3.norm(data):data.slice(0,3));
      } else if(op==="f") {
        if(values.length<3 || values.length>256 || (budget-=values.length**2)<0) invalid("face budget");
        const ids=values.map(value=>{
          const ref=value.split("/");
          if(ref.length>3) invalid("reference");
          const v=resolve(records.v,ref[0]);
          const vt=ref[1]?resolve(records.vt,ref[1]):-1;
          const vn=ref[2]?resolve(records.vn,ref[2]):-1;
          const key=[v,vt,vn].join("/");
          if(!keys.has(key)) {
            if(vertices.length>=240000) invalid("vertex limit");
            keys.set(key,vertices.length);
            vertices.push([...records.v[v]]);
            uv.push(records.vt[vt]); normals.push(records.vn[vn]);
          }
          return keys.get(key);
        });
        if(ids.length===3) faces.push(ids);
        else {
          let normal=[0,0,0];
          ids.forEach((id,i)=>{ normal=Vec3.add(normal,Vec3.cross(vertices[id],vertices[ids[(i+1)%ids.length]])); });
          const axis=normal.map(Math.abs).indexOf(Math.max(...normal.map(Math.abs)));
          const contour=ids.map(id=>vertices[id].filter((_,i)=>i!==axis));
          for(const triangle of triangulate(contour)) faces.push(triangle.map(i=>ids[i]));
        }
        if(faces.length>240000) invalid("triangle limit");
      }
    }
    if(!faces.length) invalid("empty mesh");
    const geo=new Geometry(vertices,faces);
    if(uv.every(Boolean)) geo.uv=uv;
    if(normals.every(Boolean)) geo.normals=normals;
    return geo;
  }
  // ---- Extensible Registries (Geometries, Materials, Lightings, Behaviors) ----
  const geometryRegistry = new Map();
  const sceneRegistry = new Map();
  const materialRegistry = new Map();
  const lightingRegistry = new Map();
  const behaviorRegistry = new Map();

  // Three.js-style procedural primitive builders (un-normalized so parts compose in world units)
  const Primitives = {
    // Revolve a radial profile for pottery, rolled lips and tapered bases.
    lathe(profile, segments = 40) {
      const vertices = [], faces = [], normals = [];
      for (let i = 0; i <= segments; i++) {
        const angle = i * Math.PI * 2 / segments;
        for (const [radius, y] of profile) {
          const k = vertices.length;
          vertices.push([radius * Math.cos(angle), y, radius * Math.sin(angle)]);
          const index = k % profile.length;
          const prevPoint = profile[Math.max(0,index-1)], nextPoint = profile[Math.min(profile.length-1,index+1)];
          const dy = nextPoint[1]-prevPoint[1];
          normals.push(Vec3.norm([dy*Math.cos(angle),prevPoint[0]-nextPoint[0],dy*Math.sin(angle)]));
          if (i && k % profile.length) {
            const prev = k - profile.length;
            faces.push([prev - 1, prev, k], [prev - 1, k, k - 1]);
          }
        }
      }
      const result = new Geometry(vertices, faces, { normalize: false });
      result.normals = normals;
      return result;
    },
    extrude(points = [[-0.5,-0.5],[0.5,-0.5],[0.5,0.5],[-0.5,0.5]], depth = 0.24) {
      if (!Array.isArray(points) || points.length < 3 || points.length > 256 ||
          points.some(point => !Array.isArray(point) || point.length < 2 || !point.slice(0,2).every(Number.isFinite)) ||
          !Number.isFinite(depth) || depth <= 0 || depth > 20) throw new TypeError("Invalid extrusion profile");
      let area = 0;
      for (let i=0;i<points.length;i++) {
        const a=points[i], b=points[(i+1)%points.length];
        area += a[0]*b[1]-b[0]*a[1];
      }
      if (Math.abs(area) < 1e-7) throw new TypeError("Extrusion profile must enclose an area");
      const ccw = area > 0, half = depth * 0.5, vertices = [], faces = [];
      for (const [x,y] of points) vertices.push([x,y,-half]);
      for (const [x,y] of points) vertices.push([x,y,half]);

      const n=points.length;
      for(const face of triangulate(points)) {
        const top=ccw?face:face.slice().reverse();
        faces.push(top.slice().reverse(),top.map(i=>n+i));
      }
      for(let i=0;i<n;i++) {
        const j=(i+1)%n;
        const [a,b]=ccw?[i,j]:[j,i];
        faces.push([a,b,n+b],[a,n+b,n+a]);
      }
      return new Geometry(vertices, faces, { normalize: false });
    },
    tube(points = [[-0.7,0,0],[0,0.25,0],[0.7,0,0]], radius = 0.08, segments = 8, closed = false) {
      if (!Array.isArray(points) || points.length < 2 || points.length > 256 ||
          points.some(point => !Array.isArray(point) || point.length < 3 || !point.slice(0,3).every(Number.isFinite)) ||
          !Number.isFinite(radius) || radius <= 0 || radius > 2 || !Number.isInteger(segments) || segments < 3 || segments > 48)
        throw new TypeError("Invalid tube path");

      const vertices=[],faces=[],normals=[],centers=points.map(point=>point.slice(0,3));
      if(closed && Vec3.len(Vec3.sub(centers[0],centers.at(-1)))<1e-9) centers.pop();
      const count=centers.length;
      if(count<(closed?3:2)) throw new TypeError("Short tube path");
      const tangents=centers.map((p,i)=>{
        const before=centers[i-1] || (closed?centers.at(-1):p);
        const after=centers[i+1] || (closed?centers[0]:p);
        const tangent=Vec3.norm(Vec3.sub(after,before));
        if(!Vec3.len(tangent) || (i && !Vec3.len(Vec3.sub(p,before)))) throw new TypeError("Degenerate tube");
        return tangent;
      });
      const first=tangents[0];
      const start=Vec3.norm(Vec3.cross(first,Math.abs(first[1])>.9?[1,0,0]:[0,1,0]));
      const frames=[start];
      // Rotation-minimizing frames, with residual twist distributed around a loop.
      for(let i=1;i<count+(closed?1:0);i++) {
        const before=tangents[i-1],after=tangents[i%count];
        const axis=Vec3.cross(before,after),dot=Vec3.dot(before,after);
        const last=frames.at(-1);
        const turn=Vec3.cross(axis,last);
        frames.push(Vec3.norm(Vec3.add(Vec3.add(last,turn),Vec3.scale(Vec3.cross(axis,turn),1/Math.max(1e-9,1+dot)))));
      }
      const end=frames.at(-1);
      const twist=closed ? Math.atan2(Vec3.dot(first,Vec3.cross(end,start)),Vec3.dot(end,start)) : 0;
      for(let i=0;i<count;i++) {
        const binormal=Vec3.norm(Vec3.cross(tangents[i],frames[i]));
        for(let j=0;j<segments;j++) {
          const angle=j*Math.PI*2/segments+twist*i/count;
          const normal=Vec3.add(Vec3.scale(frames[i],Math.cos(angle)),Vec3.scale(binormal,Math.sin(angle)));
          normals.push(normal);
          vertices.push(Vec3.add(centers[i],Vec3.scale(normal,radius)));
        }
      }
      for(let i=0;i<(closed?count:count-1);i++) for(let j=0;j<segments;j++) {
        const ni=(i+1)%count,nj=(j+1)%segments,a=i*segments+j,b=ni*segments+j,c=ni*segments+nj,d=i*segments+nj;
        faces.push([a,c,b],[a,d,c]);
      }
      return Object.assign(new Geometry(vertices,faces,{normalize:false}),{normals});
    },
    ribbon(points = [[-0.8,0,0],[0,0.24,0.05],[0.8,0,0]], width = 0.16) {
      if (!Array.isArray(points) || points.length < 2 || points.length > 512 ||
          points.some(point => !Array.isArray(point) || point.length < 3 || !point.slice(0,3).every(Number.isFinite)) ||
          !Number.isFinite(width) || width <= 0 || width > 4) throw new TypeError("Invalid ribbon path");
      const vertices=[], faces=[];
      for(let i=0;i<points.length;i++) {
        const before=points[Math.max(0,i-1)], after=points[Math.min(points.length-1,i+1)];
        const tangent=Vec3.norm(Vec3.sub(after,before));
        let side=Vec3.norm([-tangent[2],0,tangent[0]]);
        if (Vec3.len(side)<1e-5) side=[1,0,0];
        const p=points[i], offset=Vec3.scale(side,width*0.5);
        vertices.push(Vec3.sub(p,offset),Vec3.add(p,offset));
        if(i) { const a=(i-1)*2,b=a+1,c=i*2,d=c+1; faces.push([a,c,d],[a,d,b]); }
      }
      return new Geometry(vertices, faces, { normalize: false });
    },
    pointCloud(points = [], target = points, flow = 0.035) {
      const valid=list=>Array.isArray(list)&&list.length>0&&list.length<=4096&&list.every(point=>Array.isArray(point)&&point.length>=3&&point.slice(0,3).every(Number.isFinite));
      if(!valid(points)||!valid(target)||!Number.isFinite(flow)||flow<0||flow>2) throw new TypeError("Invalid point cloud");
      const targets=points.map((_,index)=>(target[index]||target[index%target.length]).slice(0,3));
      const geometry=new Geometry(points.map(point=>point.slice(0,3)),[],{normalize:false,dynamic:true,updateVertices(vertices,base,time){
        const blend=clamp(geometry.morphProgress??0,0,1);
        for(let i=0;i<vertices.length;i++) {
          const from=base[i], to=targets[i], curl=curlNoise3(from[0]*1.6,from[1]*1.6,from[2]*1.6,time*.28);
          for(let axis=0;axis<3;axis++) vertices[i][axis]=from[axis]+(to[axis]-from[axis])*blend+curl[axis]*flow;
        }
      }});
      geometry.kind="point-cloud";
      geometry.morphProgress=0;
      geometry.autoMorph=true;
      geometry.morphTargets=targets;
      geometry.pointSize=1.8;
      geometry.pointText="•";
      return geometry;
    },
    handle(radius, thickness, segments = 22) {
      const vertices = [], faces = [];
      for (let i = 0; i <= segments; i++) {
        const a = Math.PI * (i / segments - .5);
        for (let j = 0; j <= 10; j++) {
          const b = j * Math.PI / 5;
          const r = radius + thickness * Math.cos(b);
          const k = vertices.length;
          vertices.push([r * Math.cos(a), r * Math.sin(a), thickness * Math.sin(b)]);
          if (i && j) faces.push([k - 12, k - 11, k], [k - 12, k, k - 1]);
        }
      }
      return new Geometry(vertices, faces, { normalize: false });
    },
    // A reusable, baked tabletop. Shadow centres and radii are fractions
    // of the local top face, measured from the far left corner.
    wood(color, shadows = []) {
      const canvas = document.createElement("canvas");
      canvas.width = 512; canvas.height = 320;
      const ctx = canvas.getContext("2d");
      const stain = ctx.createLinearGradient(0,0,512,320);
      stain.addColorStop(0,"rgb("+color.map(v=>v+24).join(",")+")");
      stain.addColorStop(1,"rgb("+color.join(",")+")");
      ctx.fillStyle=stain;
      ctx.fillRect(0,0,512,320);
      for (let i=0;i<156;i++) {
        const y = i*2.1;
        ctx.strokeStyle = i%3 ? "rgba(255,228,160,.105)" : "rgba(70,26,13,.13)";
        ctx.beginPath(); ctx.moveTo(0,y);
        ctx.bezierCurveTo(160,y+7*Math.sin(i*.44),240,y+10*Math.sin(i*.17),512,y+3*Math.cos(i));
        ctx.stroke();
      }
      for (const [x,y,rx,ry] of shadows) {
        ctx.save();
        ctx.translate(x*512,y*320);
        ctx.scale(rx*512,ry*320);
        const shade = ctx.createRadialGradient(0,0,0,0,0,1);
        shade.addColorStop(0,"rgba(42,20,16,.68)");
        shade.addColorStop(.55,"rgba(42,20,16,.41)");
        shade.addColorStop(1,"rgba(42,20,16,0)");
        ctx.fillStyle=shade;
        ctx.fillRect(-1,-1,2,2);
        ctx.restore();
      }
      return ctx.getImageData(0,0,512,320);
    },
    box(w = 1, h = 1, d = 1) {
      const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
      const v = [
        [-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd],
        [-hw, -hh, -hd], [hw, -hh, -hd], [hw, hh, -hd], [-hw, hh, -hd]
      ];
      const f = [
        [0, 1, 2], [0, 2, 3], [5, 4, 7], [5, 7, 6],
        [4, 0, 3], [4, 3, 7], [1, 5, 6], [1, 6, 2],
        [3, 2, 6], [3, 6, 7], [4, 5, 1], [4, 1, 0]
      ];
      return new Geometry(v, f, { normalize: false });
    },
    sphere(r = 0.5, lat = 8, lon = 12) {
      const v = [], f = [];
      for (let i = 0; i <= lat; i++) {
        const th = (i / lat) * Math.PI;
        for (let j = 0; j < lon; j++) {
          const ph = (j / lon) * Math.PI * 2;
          v.push([Math.sin(th) * Math.cos(ph) * r, Math.cos(th) * r, Math.sin(th) * Math.sin(ph) * r]);
        }
      }
      for (let i = 0; i < lat; i++) {
        for (let j = 0; j < lon; j++) {
          const nj = (j + 1) % lon;
          const a = i * lon + j, b = i * lon + nj;
          const c = (i + 1) * lon + j, d = (i + 1) * lon + nj;
          if (i > 0) f.push([a, b, d]);
          if (i < lat - 1) f.push([a, d, c]);
        }
      }
      return new Geometry(v, f, { normalize: false });
    },
    cylinder(rt = 0.25, rb = 0.25, h = 1, seg = 10) {
      const hh = h * 0.5;
      const v = [[0, hh, 0], [0, -hh, 0]];
      const f = [];
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        v.push([ca * rt, hh, sa * rt], [ca * rb, -hh, sa * rb]);
      }
      for (let i = 0; i < seg; i++) {
        const ni = (i + 1) % seg;
        const t0 = 2 + i * 2, b0 = 3 + i * 2, t1 = 2 + ni * 2, b1 = 3 + ni * 2;
        f.push([t0, b0, b1], [t0, b1, t1], [0, t1, t0], [1, b0, b1]);
      }
      const result = new Geometry(v, f, { normalize: false });
      result.normals = v.map((_,i) => {
        if (i<2) return null;
        const a = Math.floor((i-2)/2)*2*Math.PI/seg;
        return Vec3.norm([Math.cos(a),(rb-rt)/h,Math.sin(a)]);
      });
      return result;
    },
    // High-precision analytical 3D sphere (zero jagged polygon edges, silky radial specular + Fresnel rim)
    smoothSphere(r = 0.5) {
      const g = new Geometry([[0, 0, 0]], [], { normalize: false });
      g.kind = "sphere";
      g.radius = r;
      return g;
    },
    // Subdivided 3D box (eliminates painter's-algorithm Z-fighting on large surfaces like desks)
    boxGrid(w = 1, h = 1, d = 1, segX = 4, segZ = 3) {
      const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
      const v = [], f = [];
      const addPlane = (y, flip) => {
        const base = v.length;
        for (let ix = 0; ix <= segX; ix++) {
          for (let iz = 0; iz <= segZ; iz++) {
            v.push([-hw + (ix / segX) * w, y, -hd + (iz / segZ) * d]);
          }
        }
        const stride = segZ + 1;
        for (let ix = 0; ix < segX; ix++) {
          for (let iz = 0; iz < segZ; iz++) {
            const a = base + ix * stride + iz, b = base + (ix + 1) * stride + iz;
            const c = base + (ix + 1) * stride + iz + 1, dd = base + ix * stride + iz + 1;
            if (flip) f.push([a, b, c], [a, c, dd]);
            else f.push([a, c, b], [a, dd, c]);
          }
        }
      };
      addPlane(hh, false);
      addPlane(-hh, true);
      // 4 side rims
      const b = v.length;
      v.push([-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd],
             [-hw, -hh, -hd], [hw, -hh, -hd], [hw, hh, -hd], [-hw, hh, -hd]);
      f.push(
        [b+0, b+1, b+2], [b+0, b+2, b+3],
        [b+5, b+4, b+7], [b+5, b+7, b+6],
        [b+4, b+0, b+3], [b+4, b+3, b+7],
        [b+1, b+5, b+6], [b+1, b+6, b+2]
      );
      return new Geometry(v, f, { normalize: false });
    },
    // 3D-projected floating glyph / spark particle
    spark(text = "✦", size = 14) {
      const g = new Geometry([[0, 0, 0]], [], { normalize: false });
      g.kind = "spark";
      g.text = text;
      g.size = size;
      return g;
    }
  };

  class VerletRibbon {
    constructor({points=[[-.8,0,0],[-.4,0,0],[0,0,0],[.4,0,0],[.8,0,0]],width=.14,gravity=[0,-2.8,0],damping=.986,iterations=5,material}={}) {
      if(!Array.isArray(points)||points.length<2||points.length>512||points.some(point=>!Array.isArray(point)||point.length<3||!point.slice(0,3).every(Number.isFinite))) throw new TypeError("Invalid Verlet ribbon points");
      this.points=points.map(point=>({current:point.slice(0,3),previous:point.slice(0,3)}));
      this.width=clamp(Number(width)||.14,.005,4);
      this.gravity=Array.isArray(gravity)&&gravity.length>=3&&gravity.slice(0,3).every(Number.isFinite)?gravity.slice(0,3):[0,-2.8,0];
      this.damping=clamp(Number(damping)||.986,.8,1);
      this.iterations=clamp(Math.floor(Number(iterations)||5),1,16);
      this.restLength=0;
      for(let i=1;i<this.points.length;i++) this.restLength+=Vec3.len(Vec3.sub(this.points[i].current,this.points[i-1].current));
      this.restLength/=Math.max(1,this.points.length-1);
      this.geometry=Primitives.ribbon(this.points.map(point=>point.current),this.width);
      this.mesh=new Mesh(this.geometry,material||new Material({type:"liquid-chrome"}));
      this.mesh.userData.verletRibbon=this;
    }
    step(dt,anchor) {
      const delta=clamp(Number(dt)||0,0,.05), first=this.points[0];
      if(Array.isArray(anchor)&&anchor.slice(0,3).every(Number.isFinite)) { first.current=anchor.slice(0,3); first.previous=anchor.slice(0,3); }
      for(let i=1;i<this.points.length;i++) {
        const point=this.points[i], current=point.current;
        const velocity=Vec3.scale(Vec3.sub(current,point.previous),this.damping);
        point.previous=current.slice();
        point.current=Vec3.add(Vec3.add(current,velocity),Vec3.scale(this.gravity,delta*delta));
      }
      for(let pass=0;pass<this.iterations;pass++) for(let i=1;i<this.points.length;i++) {
        const a=this.points[i-1].current,b=this.points[i].current,deltaVector=Vec3.sub(b,a),distance=Vec3.len(deltaVector)||1;
        const correction=Vec3.scale(deltaVector,(distance-this.restLength)/distance);
        if(i===1) this.points[i].current=Vec3.sub(b,correction);
        else { this.points[i-1].current=Vec3.add(a,Vec3.scale(correction,.5)); this.points[i].current=Vec3.sub(b,Vec3.scale(correction,.5)); }
      }
      const next=Primitives.ribbon(this.points.map(point=>point.current),this.width);
      this.geometry.vertices=next.vertices;
      this.geometry.faces=next.faces;
      return this;
    }
  }

  function registerScene(name, builder) {
    const k = normalizeKey(name);
    if (k && typeof builder === "function") sceneRegistry.set(k, builder);
  }

  function normalizeKey(name) {
    return String(name || "").trim().replace(/^custom:/, "");
  }

  function registerGeometry(name, builder) {
    const k = normalizeKey(name);
    if (k && typeof builder === "function") geometryRegistry.set(k, builder);
  }

  function registerMaterial(name, def) {
    const k = normalizeKey(name);
    if (k && (typeof def === "function" || (def && typeof def === "object"))) {
      materialRegistry.set(k, def);
    }
  }

  const matcapTextures = new Map();
  function hslRgb(h,s,l) {
    const a=s*Math.min(l,1-l), f=n=>{
      const k=(n+h*12)%12;
      return l-a*Math.max(-1,Math.min(k-3,9-k,1));
    };
    return [f(0),f(8),f(4)].map(value=>Math.round(value*255));
  }
  function createMatCap(name) {
    const size=128, pixels=new Uint8ClampedArray(size*size*4);
    const light=Vec3.norm([-0.42,0.7,0.58]);
    const palettes={
      "liquid-chrome":[207,222,246], ceramic:[218,166,136], "jade-sss":[55,163,122],
      "frosted-glass":[163,221,250], toon:[152,178,211], "wire-glow":[78,238,235]
    };
    for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
      const nx=(x/(size-1))*2-1, ny=1-(y/(size-1))*2, rr=nx*nx+ny*ny, offset=(y*size+x)*4;
      if(rr>1) continue;
      const nz=Math.sqrt(1-rr), n=[nx,ny,nz], diffuse=Math.max(0,Vec3.dot(n,light));
      const broad=Math.exp(-((nx+0.36)**2+(ny-0.43)**2)/0.12);
      const sharp=Math.exp(-((nx+0.28)**2+(ny-0.5)**2)/0.009);
      const rim=Math.pow(1-nz,2.1), back=Math.max(0,-Vec3.dot(n,light));
      let color, brightness;
      if(name==="iridescent") {
        const hue=(Math.atan2(ny,nx)/(Math.PI*2)+1.08+rim*.24)%1;
        color=hslRgb(hue,.76,.56); brightness=.38+diffuse*.32+broad*.18+sharp*.22;
      } else {
        color=palettes[name];
        brightness=name==="liquid-chrome"?.18+diffuse*.12+broad*.48+sharp*.58+rim*.2
          :name==="ceramic"?.33+diffuse*.5+broad*.28+sharp*.2
          :name==="jade-sss"?.22+diffuse*.43+back*.22+broad*.18+rim*.28
          :name==="frosted-glass"?.28+diffuse*.34+broad*.28+rim*.22
          :name==="toon"?(diffuse>.7?.94:diffuse>.34?.62:.34)+sharp*.16
          :.1+rim*.62+sharp*.4;
      }
      pixels[offset]=Math.min(255,color[0]*brightness);
      pixels[offset+1]=Math.min(255,color[1]*brightness);
      pixels[offset+2]=Math.min(255,color[2]*brightness);
      pixels[offset+3]=name==="frosted-glass"?Math.round(105+rim*120):name==="wire-glow"?Math.round(48+rim*205):255;
    }
    return pixels;
  }
  function sampleMatCap(name, normal, base, accent) {
    const pixels=matcap(name);
    const n=normal||[0,0,1];
    const u=Math.round(clamp(n[0]*.5+.5,0,1)*127), v=Math.round(clamp(.5-n[1]*.5,0,1)*127);
    const i=(v*128+u)*4, edge=Math.pow(1-Math.max(0,n[2]),2);
    const blend=name==="liquid-chrome"?.82:name==="iridescent"?.78:name==="frosted-glass"?.7:.64;
    const rgb=pixels?[0,1,2].map(channel=>clamp(Math.round(pixels[i+channel]*blend+base[channel]*(1-blend)+accent[channel]*edge*.2),0,255)):base;
    return {rgb,alpha:pixels?pixels[i+3]/255:1};
  }
  const MATCAP_NAMES=["liquid-chrome","ceramic","jade-sss","iridescent","frosted-glass","toon","wire-glow"];
  function matcap(name) {
    if(!MATCAP_NAMES.includes(name)) return;
    if(!matcapTextures.has(name)) matcapTextures.set(name,createMatCap(name));
    return matcapTextures.get(name);
  }
  for(const name of MATCAP_NAMES) {
    registerMaterial(name,({normal,baseCol,accentCol,fresnel=0,spec=0})=>{
      const sampled=sampleMatCap(name,normal,baseCol,accentCol);
      const [r,g,b]=sampled.rgb;
      const alpha=name==="frosted-glass"?clamp(sampled.alpha+fresnel*.2,.28,.78):name==="wire-glow"?clamp(sampled.alpha+fresnel*.2,.18,.96):1;
      const fill=`rgba(${r},${g},${b},${alpha.toFixed(3)})`;
      return {fill,stroke:name==="wire-glow"?`rgba(${Math.min(255,r+38)},${Math.min(255,g+38)},${Math.min(255,b+38)},${clamp(.34+fresnel*.6+spec*.12,.22,.96).toFixed(3)})`:fill,lineWidth:name==="wire-glow"?1.15:.7};
    });
  }

  function registerLighting(name, lightsOrFn) {
    const k = normalizeKey(name);
    if (k) lightingRegistry.set(k, lightsOrFn);
  }


  function registerBehavior(name, attach) {
    const key = normalizeKey(name);
    if (!/^[a-z][\w-]*$/.test(key) || typeof attach !== "function") throw new TypeError("Invalid spatial behavior");
    behaviorRegistry.get(key)?.();
    const unregister=runtime?.register("spatial-"+key,'[data-ep-behavior="'+key+'"]',(el,scope)=>attach(el,EdgePress3D,scope));
    if(unregister) behaviorRegistry.set(key,unregister);
    return unregister;
  }
  // ---- 10 Built-in Procedural Geometries ----
  registerGeometry("icosahedron", () => {
    const t = (1 + Math.sqrt(5)) / 2;
    const v = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
    ];
    const f = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]
    ];
    return new Geometry(v, f);
  });

  registerGeometry("cube", () => {
    const v = [
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]
    ];
    const f = [
      [0, 1, 2], [0, 2, 3], [5, 4, 7], [5, 7, 6],
      [4, 0, 3], [4, 3, 7], [1, 5, 6], [1, 6, 2],
      [3, 2, 6], [3, 6, 7], [4, 5, 1], [4, 1, 0]
    ];
    return new Geometry(v, f);
  });

  registerGeometry("crystal", () => {
    const v = [[0, 1.55, 0], [0, -1.55, 0]];
    const sides = 7;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      v.push([Math.cos(a) * 0.92, 0.12, Math.sin(a) * 0.92]);
    }
    const f = [];
    for (let i = 0; i < sides; i++) {
      const n = (i + 1) % sides;
      f.push([0, 2 + n, 2 + i], [1, 2 + i, 2 + n]);
    }
    return new Geometry(v, f);
  });

  registerGeometry("sphere", () => {
    const lat = 14, lon = 20;
    const v = [], f = [];
    for (let i = 0; i <= lat; i++) {
      const th = (i / lat) * Math.PI;
      for (let j = 0; j < lon; j++) {
        const ph = (j / lon) * Math.PI * 2;
        v.push([Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]);
      }
    }
    for (let i = 0; i < lat; i++) {
      for (let j = 0; j < lon; j++) {
        const nj = (j + 1) % lon;
        const a = i * lon + j, b = i * lon + nj;
        const c = (i + 1) * lon + j, d = (i + 1) * lon + nj;
        if (i > 0) f.push([a, b, d]);
        if (i < lat - 1) f.push([a, d, c]);
      }
    }
    return new Geometry(v, f);
  });

  registerGeometry("torus", () => {
    const R = 1.0, r = 0.38, segU = 26, segV = 12;
    const v = [], f = [];
    for (let i = 0; i < segU; i++) {
      const u = (i / segU) * Math.PI * 2;
      const cu = Math.cos(u), su = Math.sin(u);
      for (let j = 0; j < segV; j++) {
        const vv = (j / segV) * Math.PI * 2;
        const cv = Math.cos(vv), sv = Math.sin(vv);
        v.push([(R + r * cv) * cu, r * sv, (R + r * cv) * su]);
      }
    }
    for (let i = 0; i < segU; i++) {
      const ni = (i + 1) % segU;
      for (let j = 0; j < segV; j++) {
        const nj = (j + 1) % segV;
        const a = i * segV + j, b = ni * segV + j, c = ni * segV + nj, d = i * segV + nj;
        f.push([a, b, c], [a, c, d]);
      }
    }
    return new Geometry(v, f);
  });

  registerGeometry("torus-knot", () => {
    const p = 2, q = 3, segU = 64, segV = 9, tube = 0.24;
    const v = [], f = [];
    const pointAt = (t) => {
      const r = Math.cos(q * t) + 2.0;
      return [r * Math.cos(p * t) * 0.45, Math.sin(q * t) * 0.55, r * Math.sin(p * t) * 0.45];
    };
    for (let i = 0; i < segU; i++) {
      const t = (i / segU) * Math.PI * 2;
      const c = pointAt(t);
      const next = pointAt(t + 0.01);
      const T = Vec3.norm(Vec3.sub(next, c));
      const up = Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const N = Vec3.norm(Vec3.cross(T, up));
      const B = Vec3.cross(T, N);
      for (let j = 0; j < segV; j++) {
        const a = (j / segV) * Math.PI * 2;
        const ca = Math.cos(a) * tube, sa = Math.sin(a) * tube;
        v.push([
          c[0] + N[0] * ca + B[0] * sa,
          c[1] + N[1] * ca + B[1] * sa,
          c[2] + N[2] * ca + B[2] * sa
        ]);
      }
    }
    for (let i = 0; i < segU; i++) {
      const ni = (i + 1) % segU;
      for (let j = 0; j < segV; j++) {
        const nj = (j + 1) % segV;
        const a = i * segV + j, b = ni * segV + j, c = ni * segV + nj, d = i * segV + nj;
        f.push([a, b, c], [a, c, d]);
      }
    }
    return new Geometry(v, f);
  });

  registerGeometry("mobius",({segments=120,sides=20,width=.36,thickness=.066}={})=>{
    // A half-turn takes the section to its antipode. Closing with a half-ring
    // offset joins both the position and the surface normal across the seam.
    if(!Number.isInteger(segments)||segments<12||segments>512||!Number.isInteger(sides)||
      sides<8||sides>96||sides%2||!(width>0 && width<.9 && thickness>0 && thickness<width))
      throw new TypeError("Invalid twisted band");
    const vertices=[],faces=[],normals=[],uv=[];
    const edge=n=>Math.sign(n)*Math.abs(n)**.41;
    function sample(u,v) {
      const twist=u*.5+.15;
      const a=width*edge(Math.cos(v)),b=thickness*edge(Math.sin(v));
      const r=1+a*Math.cos(twist)-b*Math.sin(twist);
      const p=[r*Math.cos(u),a*Math.sin(twist)+b*Math.cos(twist),r*Math.sin(u)];
      return rotateEuler(p,.83,.42,-.28);
    }
    for(let i=0;i<segments;i++) for(let j=0;j<sides;j++) {
      const u=i/segments*Math.PI*2,v=(j+.5)*Math.PI*2/sides;
      vertices.push(sample(u,v));
      const du=Vec3.sub(sample(u+.001,v),sample(u-.001,v));
      const dv=Vec3.sub(sample(u,v+.001),sample(u,v-.001));
      normals.push(Vec3.norm(Vec3.cross(du,dv)));
      uv.push([i/segments,j/sides]);
      const here=k=>i*sides+k%sides;
      const next=k=>i+1===segments?(k+sides/2)%sides:(i+1)*sides+k%sides;
      faces.push([here(j),next(j),next(j+1)],[here(j),next(j+1),here(j+1)]);
    }
    return Object.assign(new Geometry(vertices,faces),{normals,uv});
  });

  registerGeometry("helix", () => {
    const segU = 54, segV = 7, tube = 0.14;
    const v = [], f = [];
    const pt = (u, phase) => [Math.cos(u + phase) * 0.68, (u / (Math.PI * 4) - 0.5) * 2.2, Math.sin(u + phase) * 0.68];
    for (let strand = 0; strand < 2; strand++) {
      const phase = strand * Math.PI;
      const base = v.length;
      for (let i = 0; i <= segU; i++) {
        const u = (i / segU) * Math.PI * 4;
        const c = pt(u, phase);
        const nxt = pt(u + 0.02, phase);
        const T = Vec3.norm(Vec3.sub(nxt, c));
        const N = Vec3.norm(Vec3.cross(T, [0, 1, 0]));
        const B = Vec3.cross(T, N);
        for (let j = 0; j < segV; j++) {
          const a = (j / segV) * Math.PI * 2;
          v.push([
            c[0] + (N[0] * Math.cos(a) + B[0] * Math.sin(a)) * tube,
            c[1] + (N[1] * Math.cos(a) + B[1] * Math.sin(a)) * tube,
            c[2] + (N[2] * Math.cos(a) + B[2] * Math.sin(a)) * tube
          ]);
        }
      }
      for (let i = 0; i < segU; i++) {
        for (let j = 0; j < segV; j++) {
          const nj = (j + 1) % segV;
          const a = base + i * segV + j, b = base + (i + 1) * segV + j;
          const c = base + (i + 1) * segV + nj, d = base + i * segV + nj;
          f.push([a, b, c], [a, c, d]);
        }
      }
    }
    return new Geometry(v, f);
  });

  registerGeometry("grid-wave", () => {
    const N = 14;
    const v = [], f = [];
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const x = (i / N - 0.5) * 2.2;
        const z = (j / N - 0.5) * 2.2;
        const y = Math.sin(x * 2.6) * Math.cos(z * 2.6) * 0.28;
        v.push([x, y, z]);
      }
    }
    const s = N + 1;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const a = i * s + j, b = (i + 1) * s + j, c = (i + 1) * s + j + 1, d = i * s + j + 1;
        f.push([a, b, c], [a, c, d], [a, c, b], [a, d, c]);
      }
    }
    return new Geometry(v, f, {
      dynamic: true,
      updateVertices(verts, base, t) {
        for (let i = 0; i < verts.length; i++) {
          const bx = base[i][0], bz = base[i][2];
          verts[i][1] = Math.sin(bx * 2.7 + t * 1.9) * Math.cos(bz * 2.5 - t * 1.3) * 0.3;
        }
      }
    });
  });

  registerGeometry("orbit-rings", () => {
    const v = [], f = [];
    const addRing = (R, r, rx, rz) => {
      const base = v.length, segU = 28, segV = 7;
      for (let i = 0; i < segU; i++) {
        const u = (i / segU) * Math.PI * 2;
        for (let j = 0; j < segV; j++) {
          const vv = (j / segV) * Math.PI * 2;
          const p = [(R + r * Math.cos(vv)) * Math.cos(u), r * Math.sin(vv), (R + r * Math.cos(vv)) * Math.sin(u)];
          v.push(rotateEuler(p, rx, 0, rz));
        }
      }
      for (let i = 0; i < segU; i++) {
        const ni = (i + 1) % segU;
        for (let j = 0; j < segV; j++) {
          const nj = (j + 1) % segV;
          const a = base + i * segV + j, b = base + ni * segV + j, c = base + ni * segV + nj, d = base + i * segV + nj;
          f.push([a, b, c], [a, c, d]);
        }
      }
    };
    addRing(1.05, 0.08, 0.25, 0.15);
    addRing(0.76, 0.075, -0.75, 0.8);
    addRing(0.46, 0.07, 1.15, -0.5);
    return new Geometry(v, f);
  });

  registerGeometry("extrude", () => Primitives.extrude());
  registerGeometry("lathe", () => Primitives.lathe([[.28,-.8],[.38,-.65],[.32,.42],[.22,.8]],36));
  registerGeometry("tube", () => Primitives.tube());
  registerGeometry("ribbon", () => Primitives.ribbon());
  registerGeometry("point-cloud", () => Primitives.pointCloud(
    [[-.85,0,0],[-.4,.25,0],[0,0,.15],[.4,-.25,0],[.85,0,0]],
    [[0,.8,0],[.4,.35,.2],[.8,0,0],[.4,-.35,-.2],[0,-.8,0]]
  ));

  // ---- Built-in Light Rigs ----
  registerLighting("rim",()=>[
    new Light({type:"rim",direction:[-.65,.6,-.5],color:[216,249,250],intensity:1.15}),
    new Light({direction:[.65,.32,.5],color:[255,222,172],intensity:.67})
  ]);
  registerLighting("ambient",()=>[
    new Light({direction:[0,1,.2],intensity:.44}),
    new Light({direction:[0,-1,.2],color:[245,226,208],intensity:.32})
  ]);
  registerLighting("studio", () => [
    new Light({ type: "directional", direction: [0.65, 0.78, 0.85], color: [255, 252, 248], intensity: 1.05 }),
    new Light({ type: "directional", direction: [-0.8, 0.25, 0.4], color: [168, 198, 255], intensity: 0.48 }),
    new Light({ type: "rim", direction: [0.1, -0.5, -0.9], color: [210, 224, 255], intensity: 0.55 })
  ]);
  registerLighting("neon", () => [
    new Light({ type: "directional", direction: [0.8, 0.6, 0.7], color: [56, 232, 255], intensity: 1.15 }),
    new Light({ type: "directional", direction: [-0.85, -0.35, 0.5], color: [244, 114, 182], intensity: 0.85 }),
    new Light({ type: "rim", direction: [0, 0.9, -0.6], color: [167, 139, 250], intensity: 0.7 })
  ]);
  registerLighting("sunset", () => [
    new Light({ type: "directional", direction: [0.85, 0.55, 0.65], color: [255, 178, 110], intensity: 1.15 }),
    new Light({ type: "directional", direction: [-0.7, 0.2, 0.5], color: [147, 112, 219], intensity: 0.55 }),
    new Light({ type: "rim", direction: [0, -0.6, -0.8], color: [255, 110, 130], intensity: 0.55 })
  ]);
  registerLighting("arctic", () => [
    new Light({ type: "directional", direction: [0.5, 0.9, 0.75], color: [232, 248, 255], intensity: 1.1 }),
    new Light({ type: "directional", direction: [-0.7, 0.4, 0.5], color: [125, 211, 252], intensity: 0.65 }),
    new Light({ type: "rim", direction: [0.2, -0.4, -0.9], color: [186, 230, 253], intensity: 0.55 })
  ]);
  registerLighting("dramatic", () => [
    new Light({ type: "directional", direction: [0.9, 0.85, 0.55], color: [255, 245, 230], intensity: 1.3 }),
    new Light({ type: "rim", direction: [-0.8, -0.3, -0.7], color: [99, 102, 241], intensity: 0.8 })
  ]);

  // ---- Pure Canvas 2D Software 3D Rasterizer ----
  // Depth-buffered pass for solid scenes. Reciprocal camera distance is
  // linear in screen space, including when two surfaces cross in one face.
  class DepthPass {
    constructor(ctx) {
      this.ctx = ctx;
      this.ball = Primitives.sphere(1, 16, 24);
      this.smallBall = Primitives.sphere(1, 9, 14);
    }

    // Bounds of animated pixels, including their previous locations.
    include(left,top,right,bottom) {
      if (!this.tracking) return;
      this.minX = Math.min(this.minX,left);
      this.minY = Math.min(this.minY,top);
      this.maxX = Math.max(this.maxX,right);
      this.maxY = Math.max(this.maxY,bottom);
    }

    // Intersect camera rays with the rotated ellipsoid. The same depth and
    // hit buffers serve the triangle pass (glasses, props) and curved parts.
    ellipsoid(center, size, rotate, camera, focal, base, gloss) {
      const { width, height, data } = this.image;
      const [x,y,z] = center;
      const depth = camera.distance - z;
      const axes = [[1,0,0],[0,1,0],[0,0,1]].map(rotate);
      const extent = j => Math.sqrt(axes.reduce((sum, v, i) => sum + (v[j]*size[i])**2, 0));
      const ez = extent(2);
      if (depth <= ez || Math.min(...size) <= 0) return;
      const rx = (extent(0) + Math.abs(x)*ez/depth)*focal/(depth-ez);
      const ry = (extent(1) + Math.abs(y)*ez/depth)*focal/(depth-ez);
      const ox = width*(.5+(camera.pan?.[0]||0)), oy = height*(.5+(camera.pan?.[1]||0));
      const px = ox + focal*x/depth, py = oy - focal*y/depth;
      const left = Math.max(0,Math.floor(px-rx)), right = Math.min(width-1,Math.ceil(px+rx));
      const top = Math.max(0,Math.floor(py-ry)), bottom = Math.min(height-1,Math.ceil(py+ry));
      this.include(left,top,right,bottom);
      // Q = R diag(1/r²) Rᵀ, with camera-space centre (x, y, -depth).
      const q = (j,k) => axes.reduce((sum,v,i) => sum + v[j]*v[k]/(size[i]*size[i]), 0);
      const a=q(0,0), b=q(0,1), c=q(0,2), d=q(1,1), e=q(1,2), f=q(2,2);
      const u=a*x+b*y-c*depth, v=b*x+d*y-e*depth, w=c*x+e*y-f*depth;
      const C=x*u+y*v-depth*w-1;
      for (let row=top; row<=bottom; row++) {
        const Y=(oy-row)/focal;
        let i=row*width+left;
        for (let col=left; col<=right; col++,i++) {
          const X=(col-ox)/focal;
          const h=a*X+b*Y-c, j=b*X+d*Y-e, k=c*X+e*Y-f;
          const B=X*u+Y*v-w, delta=B*B-C*(X*h+Y*j-k);
          if (delta < 0) continue;
          const inv=(B+Math.sqrt(delta))/C;
          if (inv <= this.z[i]) continue;
          this.z[i]=inv;
          if (this.hits) this.hits[i]=this.region;
          let nx=h-u*inv, ny=j-v*inv, nz=k-w*inv;
          const len=1/Math.sqrt(nx*nx+ny*ny+nz*nz);
          nx*=len; ny*=len; nz*=len;
          const key=Math.max(0,-.48*nx+.68*ny+.55*nz);
          const fill=Math.max(0,.81*nx+.25*ny+.52*nz);
          const rim=1-Math.max(0,nz);
          const light=.49+.51*key+.17*fill+.08*ny;
          let highlight=Math.max(0,-.28*nx+.39*ny+.876*nz);
          highlight*=highlight; highlight*=highlight; highlight*=highlight; highlight*=highlight;
          const shine=gloss ? 95*highlight*highlight*highlight : 13*highlight;
          const edge=rim*rim*(22+17*ny);
          const o=i*4;
          data[o]=base[0]*light+shine+edge;
          data[o+1]=base[1]*light+shine+edge*.9;
          data[o+2]=base[2]*light+shine+edge*.85+6*fill;
          data[o+3]=this.alpha;
        }
      }
    }

    // A sample may span the wrap boundary. Wrap each neighbour independently.
    sample(texture,u,v) {
      const {width,height,data}=texture;
      const sampler=this.pbr?.maps.base?.sampler||{};
      const pos=(p,n,mode)=>{
        if(mode===33071) return clamp(p,0,n-1);
        const t=((p%n)+n)%n;
        return mode===33648 && (Math.floor(p/n)&1)?n-1-t:t;
      };
      const x=u*width-.5,y=v*height-.5;
      const x0=Math.floor(x),y0=Math.floor(y);
      const at=(a,b)=>4*(pos(b,height,sampler.wrapT)*width+pos(a,width,sampler.wrapS));
      const out=this.texel??=new Float64Array(4);
      if(sampler.magFilter===9728) {
        const i=at(Math.round(x),Math.round(y));
        for(let c=0;c<4;c++) out[c]=data[i+c];
      } else {
        const a=at(x0,y0),b=at(x0+1,y0),c=at(x0,y0+1),d=at(x0+1,y0+1);
        const s=x-x0,t=y-y0;
        for(let k=0;k<4;k++) out[k]=(data[a+k]*(1-s)+data[b+k]*s)*(1-t)+(data[c+k]*(1-s)+data[d+k]*s)*t;
      }
      return out;
    }
    triangle(a, b, c, flat, texture) {
      const width = this.image.width;
      const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x)));
      const right = Math.min(width - 1, Math.floor(Math.max(a.x, b.x, c.x)));
      const top = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y)));
      const bottom = Math.min(this.image.height - 1, Math.floor(Math.max(a.y, b.y, c.y)));
      const dx = b.x - a.x, dy = b.y - a.y, ex = c.x - a.x, ey = c.y - a.y;
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-7 || right < left || bottom < top) return;
      this.include(left,top,right,bottom);
      const du = ey / det, dv = -dy / det;
      const pixels = this.image.data;
      for (let y = top; y <= bottom; y++) {
        let u = (left - a.x) * du - (y - a.y) * ex / det;
        let v = (left - a.x) * dv + (y - a.y) * dx / det;
        let i = y * width + left;
        for (let x = left; x <= right; x++, i++, u += du, v += dv) {
          const w = 1 - u - v;
          if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
          const q = w * a.q + u * b.q + v * c.q;
          if (q <= this.z[i]) continue;
          const k=i*4,s=w*a.q/q,t=u*b.q/q,r=1-s-t;
          const mode=this.pbr?.alphaMode;
          const color=this.colors;
          const tex=texture && this.diffuse ? this.sample(texture,s*a.u+t*b.u+r*c.u,s*a.v+t*b.v+r*c.v) : null;
          const vertex=ch=>s*color[a.index][ch]+t*color[b.index][ch]+r*color[c.index][ch];
          let alpha=this.alpha/255;
          if(mode==="MASK" || mode==="BLEND") {
            const coverage=this.pbr.base[3]*(tex?tex[3]/255:1)*(color && color[0].length===4?vertex(3):1);
            if(mode==="MASK" && coverage<this.pbr.cutoff) continue;
            if(mode==="BLEND") alpha=coverage;
          }
          if(alpha<=0) continue;
          if(mode!=="BLEND") this.z[i]=q;
          if(this.hits) this.hits[i]=this.region;
          const behind=(1-alpha)*pixels[k+3]/255, opacity=alpha+behind;
          if(texture && !this.diffuse) {
            const tx=clamp(Math.floor((s*a.u+t*b.u+r*c.u)*texture.width),0,texture.width-1);
            const ty=clamp(Math.floor((s*a.v+t*b.v+r*c.v)*texture.height),0,texture.height-1);
            const offset=(ty*texture.width+tx)*4;
            if(this.screenMap) {
              const map=this.screenMap;
              map.target[map.count]=i;
              map.source[map.count++]=offset>>>2;
            }
            for(let j=0;j<3;j++) pixels[k+j]=texture.data[offset+j];
          } else {
            const field=this.reverse?"back":"rgb";
            for(let j=0;j<3;j++) {
              let value=flat?flat[j]:s*a[field][j]+t*b[field][j]+r*c[field][j];
              if(color) value*=Math.max(0,vertex(j))**(1/2.2);
              if(tex) value*=tex[j]/255;
              if(this.emission) value+=this.emission[j];
              pixels[k+j]=behind?(value*alpha+pixels[k+j]*behind)/opacity:value;
            }
          }
          if(this.fog&&this.fog.opacity>0) {
            const amount=clamp((1/q-this.fog.near)/Math.max(.001,this.fog.far-this.fog.near),0,1)*this.fog.opacity;
            if(amount>0) for(let channel=0;channel<3;channel++) pixels[k+channel]=pixels[k+channel]*(1-amount)+this.fogColor[channel]*amount;
          }
          pixels[k + 3] = 255*opacity;
        }
      }
    }

    blurAxis(source, target, radius, horizontal) {
      const width=this.image.width,height=this.image.height;
      const outer=horizontal?height:width,inner=horizontal?width:height;
      for(let line=0;line<outer;line++) {
        let sum=0,count=0;
        for(let position=0;position<=Math.min(radius,inner-1);position++) {
          sum+=source[horizontal?line*width+position:position*width+line];
          count++;
        }
        for(let position=0;position<inner;position++) {
          target[horizontal?line*width+position:position*width+line]=sum/count;
          const next=position+1,remove=next-radius-1,add=next+radius;
          if(remove>=0) { sum-=source[horizontal?line*width+remove:remove*width+line]; count--; }
          if(add<inner) { sum+=source[horizontal?line*width+add:add*width+line]; count++; }
        }
      }
    }

    prepareGroundShadow(theme) {
      const width=this.image.width,height=this.image.height;
      if(this.shadowWidth!==width||this.shadowHeight!==height) {
        this.shadowWidth=width; this.shadowHeight=height;
        this.shadowA=new Float32Array(width*height);
        this.shadowB=new Float32Array(width*height);
        this.shadowC=new Float32Array(width*height);
        const centerX=width*.5,centerY=height*.83,rx=width*.26,ry=height*.055;
        const left=Math.max(0,Math.floor(centerX-rx-24)),right=Math.min(width-1,Math.ceil(centerX+rx+24));
        const top=Math.max(0,Math.floor(centerY-ry-24)),bottom=Math.min(height-1,Math.ceil(centerY+ry+24));
        for(let y=top;y<=bottom;y++) for(let x=left;x<=right;x++) {
          const dx=(x-centerX)/rx,dy=(y-centerY)/ry,distance=dx*dx+dy*dy;
          if(distance<1) this.shadowA[y*width+x]=Math.pow(1-distance,1.6);
        }
        let source=this.shadowA;
        for(const radius of [3,7,12]) {
          const target=source===this.shadowA?this.shadowC:this.shadowA;
          this.blurAxis(source,this.shadowB,radius,true);
          this.blurAxis(this.shadowB,target,radius,false);
          source=target;
        }
        this.shadowMask=source;
        const active=[];
        for(let i=0;i<source.length;i++) if(source[i]>.002) active.push(i);
        this.shadowIndices=Uint32Array.from(active);
      }
      const mask=this.shadowMask,bytes=this.image.data,brand=theme.brand,indices=this.shadowIndices;
      const alphaScale=theme.isDark?.31:.16;
      for(let n=0;n<indices.length;n++) {
        const i=indices[n];
        const shadowAlpha=mask[i]*alphaScale;
        const offset=i*4,destAlpha=bytes[offset+3]/255,outAlpha=destAlpha+shadowAlpha*(1-destAlpha);
        if(outAlpha<=0) continue;
        const under=shadowAlpha*(1-destAlpha);
        bytes[offset]=Math.round((bytes[offset]*destAlpha+brand[0]*under)/outAlpha);
        bytes[offset+1]=Math.round((bytes[offset+1]*destAlpha+brand[1]*under)/outAlpha);
        bytes[offset+2]=Math.round((bytes[offset+2]*destAlpha+brand[2]*under)/outAlpha);
        bytes[offset+3]=Math.round(outAlpha*255);
      }
      this.include(0,Math.max(0,Math.floor(height*.70)),width-1,height-1);
    }

    draw(scene, camera, time, theme, groundShadow=true) {
      const ctx = this.ctx;
      const { width, height } = ctx.canvas;
      if (this.image?.width !== width || this.image.height !== height) {
        this.image = ctx.createImageData(width, height);
        this.frameBuffer = new Uint32Array(this.image.data.buffer, this.image.data.byteOffset, width*height);
        this.z = new Float32Array(width * height);
        this.hits = null;
        this.backplate = null;
      }

      if (scene.pickRegions) {
        this.hits ??= new Uint16Array(width * height);
      } else this.hits = null;
      this.fog=scene.fog;
      this.fogColor=scene.fog?.color||theme.surface;
      const focal = focalLength(camera,width,height);
      const centerX=width*(.5+(camera.pan?.[0]||0)), centerY=height*(.5+(camera.pan?.[1]||0));
      const lights = scene.lights.length ? scene.lights : lightingRegistry.get("studio")();
      const halves = lights.map(light => Vec3.norm(Vec3.add(light.direction, [0, 0, 1])));
      const sparks = [];
      // A stable view can reuse static geometry, including its depth. Always
      // redraw moving parts against that depth so occluded objects stay hidden.
      const cache = scene.movingParts && !this.interacting;
      if (!cache) this.backplate = null;
      const screen = scene.liveScreen?.userData.frontTexture;
      const viewKey = cache && [camera.distance,camera.fov,camera.zoom,...camera.rotation,...(camera.pan||[]),...theme.brand,...theme.surface,screen?.width, screen?.height].join(",");
      const reuse = cache && this.backplate?.view === viewKey && this.backplate.scene === scene && Boolean(this.hits) === Boolean(this.backplate.hits);
      let parts = scene.children;
      this.tracking = reuse;
      this.minX = width; this.minY = height;
      this.maxX = this.maxY = -1;
      const previous = this.dirty;
      if (reuse) {
        // Restore only rows touched by the last moving parts. Static pixels
        // and depth values elsewhere are already correct.
        if (previous) {
          const first = previous[1]*width, end = (previous[3]+1)*width;
          this.image.data.set(this.backplate.color.subarray(first*4,end*4),first*4);
          this.z.set(this.backplate.depth.subarray(first,end),first);
          if (this.hits) this.hits.set(this.backplate.hits.subarray(first,end),first);
        }
        // A stationary opaque screen only changes texels. Reuse the projected
        // pixel coordinates until the camera or viewport changes.
        const map = this.backplate.screen;
        if (map) {
          const tex = scene.liveScreen.userData.frontTexture;
          const src = new Uint32Array(tex.data.buffer,tex.data.byteOffset,tex.width*tex.height);
          const dst = this.frameBuffer;
          for (let n=0;n<map.count;n++) dst[map.target[n]] = src[map.source[n]];
          this.include(...map.bounds);
        }
        parts = scene.movingParts;
      } else {
        this.image.data.fill(0);
        this.z.fill(0);
        this.hits?.fill(0);
        if (cache) parts = [...scene.fixedParts, ...scene.movingParts];
      }
      if(!cache && parts.some(m=>m.material?.pbr?.alphaMode==="BLEND")) {
        const depth=m=>m.material?.pbr?.alphaMode==="BLEND" ?
          rotateEuler(m.geometry.vertices[0],...camera.rotation)[2] : -Infinity;
        parts=[...parts].sort((a,b)=>depth(a)-depth(b));
      }
      for (const mesh of parts) {
        if (cache && !reuse && mesh === scene.movingParts[0]) {
          this.backplate ??= { color: new Uint8ClampedArray(this.image.data.length), depth: new Float32Array(this.z.length) };
          this.backplate.color.set(this.image.data);
          this.backplate.depth.set(this.z);
          if (this.hits) {
            this.backplate.hits ??= new Uint16Array(this.hits.length);
            this.backplate.hits.set(this.hits);
          } else this.backplate.hits = null;
          this.backplate.view = viewKey;
          this.backplate.scene = scene;
          this.backplate.screen = this.screenMap;
          this.screenMap = null;
          this.tracking = true;
          if (this.backplate.screen) this.include(...this.backplate.screen.bounds);
        }
        if (!mesh.visible || !mesh.geometry || mesh.material.opacity <= 0) continue;
        const { geometry, material, position, rotation, scale } = mesh;
        this.region = mesh.userData.region || 0;
        const sphere = geometry.kind === "sphere";
        const geo = sphere ? (geometry.radius < .13 || this.interacting ? this.smallBall : this.ball) : geometry;
        const size = sphere ? scale.map(n => n * geometry.radius) : scale;
        const pbr=this.pbr=mesh.userData.overridePBR ? null : material.pbr;
        const selected=scene.highlight!=null && scene.highlight===mesh.userData.partId;
        const baseColor=material.color || theme.brand;
        const base = selected ? Vec3.lerp(baseColor,theme.accent,.25) : baseColor;
        this.alpha = Math.round(255 * clamp(material.opacity, 0, 1));
        const rotate = v => rotateEuler(rotateEuler(rotateEuler(v, ...rotation), 0, mesh.userData.yaw || 0, 0), ...camera.rotation);
        const center = rotateEuler(position, ...camera.rotation);
        const view=multiply(matrix(undefined,camera.rotation),meshMatrix(mesh));
        const normalTransform=normalMatrix(view);
        const reflect=Vec3.dot(view.slice(0,3),Vec3.cross(view.slice(4,7),view.slice(8,11)))<0 || geometry.reflected;
        if (sphere && !mesh.worldMatrix && scene.analyticCurves && material.type !== "emissive") {
          this.ellipsoid(center, size, rotate, camera, focal, base, material.roughness < .35);
          continue;
        }
        const shade = n => {
          if (material.type === "emissive" || pbr?.unlit) return base;
          const matType=normalizeKey(material.type);
          if (MATCAP_NAMES.includes(matType)) return sampleMatCap(matType,n,base,material.accent||theme.accent).rgb;
          const rgb = base.map(v => .42 * v);
          for (let l = 0; l < lights.length; l++) {
            const light = lights[l];
            const diffuse = Math.max(0, Vec3.dot(n, light.direction));
            const half = halves[l];
            const spec = Math.pow(Math.max(0, Vec3.dot(n, half)), 8 + 52 * (1 - material.roughness));
            for (let j = 0; j < 3; j++) {
              rgb[j] += light.intensity * ((.74 + .26 * light.color[j] / 255) * base[j] * diffuse * .74 +
                light.color[j] * spec * (material.type === "metallic" ? .42 : .13));
            }
          }
          return rgb;
        };
        if (geo.dynamic) geo.updateVertices?.(geo.vertices, geo.baseVertices, time);
        const points = geo.vertices.map((v,index) => {
          const pos = transform(view,sphere?Vec3.scale(v,geometry.radius):v);
          const q = 1 / (camera.distance - pos[2]);
          const normal = sphere ? v : geo.normals?.[index];
          const dir=normal?Vec3.norm(transform(normalTransform,normal,0)):null;
          const rgb=dir ? shade(dir) : null;
          return {x:centerX+pos[0]*focal*q,y:centerY-pos[1]*focal*q,pos,q,rgb,
            back:pbr?.doubleSided && dir ? shade(Vec3.scale(dir,-1)) : null, index};
        });
        const texture=mesh.userData.frontTexture;
        this.diffuse = pbr ? pbr.maps.base?.pixels : !mesh.userData.overridePBR && mesh.userData.diffuseMap;
        this.colors=pbr && geo.colors;
        this.emission=pbr && !pbr.unlit && pbr.emissive.some(v=>v>0) ? pbr.emissive.map(v=>255*(v*pbr.strength)**(1/2.2)):null;
        if(this.diffuse) {
          const {matrix:m,uv}=pbr?.maps.base || {};
          const coords=uv?geo.uv1:geo.uv;
          for(let i=0;i<points.length;i++) {
            const [s,t]=coords[i];
            points[i].u=m?s*m[0]+t*m[3]+m[6]:s;
            points[i].v=m?s*m[1]+t*m[4]+m[7]:t;
          }
        }
        const topMap = mesh.userData.topTexture;
        if (topMap) {
          for (const index of [3,2,6,7]) {
            points[index].u = index===2 || index===6 ? 1 : 0;
            points[index].v = index<4 ? 1 : 0;
          }
        }
        if (texture) {
          if (cache && !reuse && mesh === scene.liveScreen) {
            const front = points.slice(0,4);
            const xs = front.map(p=>p.x), ys = front.map(p=>p.y);
            const bounds = [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
            const count = Math.min(width*height, (Math.ceil(bounds[2]-bounds[0])+2)*(Math.ceil(bounds[3]-bounds[1])+2));
            this.screenMap = { target:new Uint32Array(count), source:new Uint32Array(count), count:0, bounds };
          }
          // First four vertices of Primitives.box form the front panel.
          for (let i=0; i<4; i++) {
            points[i].u = i === 1 || i === 2 ? 1 : 0;
            points[i].v = i < 2 ? 1 : 0;
          }
        }
        if (geometry.kind === "spark") {
          const {x,y,q} = points[0];
          const pad = Math.max(14,geometry.size*focal*q/120);
          this.include(x-pad,y-pad,x+pad,y+pad);
          sparks.push({ point: points[0], geometry, material, base });
          continue;
        }
        for (const [i, j, k] of geo.faces) {
          const a = points[i], b = points[j], c = points[k];
          if (!a || !b || !c || Math.min(a.q,b.q,c.q) < 1/(camera.far??100) || Math.max(a.q,b.q,c.q) > 1/(camera.near??.08)) continue;
          const back=((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)>0)!==!!reflect;
          if(pbr && !pbr.doubleSided && back) continue;
          this.reverse=back && a.back!=null;
          let flat = null;
          if (!a.rgb || !b.rgb || !c.rgb) {
            const n = Vec3.norm(Vec3.cross(Vec3.sub(b.pos, a.pos), Vec3.sub(c.pos, a.pos)));
            const facing = n[2] / a.q - n[0] * a.pos[0] - n[1] * a.pos[1];
            flat = shade(facing < 0 ? Vec3.scale(n, -1) : n);
          }
          const front = texture && i<4 && j<4 && k<4;
          const top = topMap && i===3 && (k===6 || k===7);
          if (front && Vec3.dot(rotate([0,0,1]),Vec3.sub([0,0,camera.distance],center))<=0) continue;
          this.triangle(a,b,c,flat,front ? texture : top ? topMap : this.diffuse);
        }
      }
      if(groundShadow) this.prepareGroundShadow(theme);
      const bounds = () => this.minX <= this.maxX && this.minY <= this.maxY
        ? [clamp(Math.floor(this.minX),0,width-1),clamp(Math.floor(this.minY),0,height-1),
          clamp(Math.ceil(this.maxX),0,width-1),clamp(Math.ceil(this.maxY),0,height-1)] : null;
      this.dirty = bounds();
      if (reuse && previous) this.include(...previous);
      const rect = reuse && bounds();
      this.clipped = false;
      if (rect && ctx.clip) {
        const [x,y,right,bottom] = rect;
        ctx.putImageData(this.image,0,0,x,y,right-x+1,bottom-y+1);
        ctx.save();
        ctx.resetTransform();
        ctx.beginPath();
        ctx.rect(x,y,right-x+1,bottom-y+1);
        ctx.clip();
        this.clipped = true;
      } else ctx.putImageData(this.image, 0, 0);
      ctx.save();
      ctx.resetTransform();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const { point, geometry, material, base } of sparks) {
        const { x, y, q } = point;
        if (q <= 0 || q < this.z[Math.round(y) * width + Math.round(x)]) continue;
        ctx.font = "600 " + Math.max(10, geometry.size * focal * q / 145) + "px monospace";
        ctx.globalAlpha = clamp(material.opacity, 0, 1);
        ctx.fillStyle = "rgb(" + base.join(",") + ")";
        if (geometry.text === "steam") {
          const r = Math.max(4, geometry.size*focal*q/340);
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = Math.max(1,r*.24);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x,y+r);
          ctx.bezierCurveTo(x-r,y+r*.28,x+r,y-r*.28,x,y-r);
          ctx.stroke();
        } else ctx.fillText(geometry.text, x, y);
      }
      ctx.restore();
    }
  }

  class SoftwareRenderer {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.width = 0;
      this.height = 300;
      this.groundShadow = opts.groundShadow !== false;
      this.qualityTier=REDUCED_MOTION()||IS_LOW_MODE()?"Eco":"High";
      this.dprCap=2;
      this.frameSamples=[];
      this.lastFrameMs=0;
      this.resize();
    }

    resize() {
      const rect = {
        width: this.canvas.clientWidth || this.canvas.parentElement?.clientWidth || 480,
        height: this.canvas.clientHeight || this.canvas.parentElement?.clientHeight || 340
      };
      const w = Math.max(120, Math.round(rect.width));
      const h = Math.max(120, Math.round(rect.height));
      const quality=this.interacting?1.25:this.qualityTier==="Ultra"?2:this.qualityTier==="Eco"?1:2;
      const ratio=Math.min(window.devicePixelRatio||1,quality,this.dprCap,Math.sqrt((this.interacting?420000:920000)/(w*h)));
      if (w !== this.width || h !== this.height || this.dpr !== ratio) {
        this.dpr = ratio;
        this.width = w;
        this.height = h;
        this.canvas.width = Math.round(w * this.dpr);
        this.canvas.height = Math.round(h * this.dpr);
      }
    }

    measureFrame(duration) {
      this.lastFrameMs=duration;
      this.frameSamples.push(duration);
      if(this.frameSamples.length<8) return;
      const sorted=this.frameSamples.sort((a,b)=>a-b);
      const cost=(sorted[3]+sorted[4])/2;
      this.frameSamples.length=0;
      if(cost>25) this.dprCap=Math.max(.7,this.dprCap*.82);
      else if(cost<14) this.dprCap=Math.min(2,this.dprCap*1.15);
      this.qualityTier=IS_LOW_MODE() || this.dprCap<1 ? "Eco" : cost<9?"Ultra":"High";
    }
    dispose() {
      if(!this.ctx) return;
      this.depthPass=this.ctx=null;
      this.canvas.width=this.canvas.height=0;
    }
    render(scene, camera, time = 0) {
      scene = flattenScene(scene);
      const ctx = this.ctx;
      if (!ctx) return;
      const renderStart=typeof performance !== "undefined" ? performance.now() : Date.now();
      const solid = scene.depthTest && scene.children.every(m => {
        if (m.geometry?.kind === "point-cloud") return false;
        if (m.geometry?.kind === "spark") return true;
        const type=normalizeKey(m.material?.type);
        const matcapSolid=MATCAP_NAMES.includes(type) && !["frosted-glass","wire-glow"].includes(type) && (m.material?.opacity??1)>=1;
        return Boolean(m.material && !m.material.wireframe && !m.material.shade &&
          (["clay", "metallic", "emissive"].includes(type) || matcapSolid));
      });
      if (solid) this.depthPass ??= new DepthPass(ctx);
      this.resize();
      const W = this.width, H = this.height;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      if (!solid) ctx.clearRect(0, 0, W, H);

      const tc = themeColors();
      const cx = W*(.5+(camera.pan?.[0]||0)), cy = H*(.5+(camera.pan?.[1]||0));
      const focal = focalLength(camera,W,H);
      const camDist = camera.distance || 4.2;

      if (solid) {
        this.depthPass.interacting = this.interacting;
        this.depthPass.draw(scene, camera, time, tc, this.groundShadow);
        if (this.depthPass.clipped) ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
        ctx.globalCompositeOperation = "destination-over";
      }
      // Soft ambient ground shadow ellipse
      if (this.groundShadow && !solid) {
        const shY = cy + Math.min(W, H) * 0.34;
        const shRx = Math.min(W, H) * 0.25 * (camera.zoom || 1);
        const shRy = shRx * 0.24;
        const grad = ctx.createRadialGradient(cx, shY, 2, cx, shY, shRx);
        const alpha = tc.isDark ? 0.36 : 0.16;
        grad.addColorStop(0, `rgba(${tc.brand[0]},${tc.brand[1]},${tc.brand[2]},${alpha})`);
        grad.addColorStop(0.55, `rgba(${tc.text[0]},${tc.text[1]},${tc.text[2]},${alpha * 0.45})`);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, shY, shRx, shRy, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      if (solid) {
        ctx.globalCompositeOperation = "source-over";
        if (this.depthPass.clipped) ctx.restore();
        this.measureFrame((typeof performance !== "undefined" ? performance.now() : Date.now()) - renderStart);
        return;
      }
      const lights = scene.lights && scene.lights.length ? scene.lights : lightingRegistry.get("studio")();
      const triangles = [];

      for (const mesh of scene.children) {
        if (!mesh.visible || !mesh.geometry) continue;
        const geo = mesh.geometry;
        if (geo.kind === "point-cloud" && geo.autoMorph) geo.morphProgress = (1 + Math.sin(time * 0.34)) * 0.5;
        if (geo.dynamic && typeof geo.updateVertices === "function") {
          geo.updateVertices(geo.vertices, geo.baseVertices, time);
        }
        const mat = mesh.material || new Material();
        const matType = normalizeKey(mat.type);
        const baseCol = mat.color || tc.brand;
        const accentCol = mat.accent || tc.accent;
        const crx = camera.rotation[0] || 0, cry = camera.rotation[1] || 0, crz = camera.rotation[2] || 0;
        const localMatrix=meshMatrix(mesh);
        const sx = mesh.scale[0] ?? 1, sy = mesh.scale[1] ?? 1, sz = mesh.scale[2] ?? 1;
        const px = mesh.position[0] || 0, py = mesh.position[1] || 0, pz = mesh.position[2] || 0;

        if (geo.kind === "point-cloud") {
          for (const point of geo.vertices) {
            const world=rotateEuler(transform(localMatrix,point),crx,cry,crz);
            const zCam=camDist-world[2];
            if(zCam<=.35) continue;
            const persp=focal/zCam;
            triangles.push({kind:"spark",x:cx+world[0]*persp,y:cy-world[1]*persp,depth:zCam,
              text:geo.pointText||"•",size:(geo.pointSize||1.8)*clamp(persp/145,.35,3.2),color:baseCol,opacity:mat.opacity??1});
          }
          continue;
        }

        // Analytical high-precision 3D smoothSphere & 3D spark particles (zero jagged edges!)
        if (geo.kind === "sphere" || geo.kind === "spark") {
          const camPos = rotateEuler([px, py, pz], crx, cry, crz);
          const zCam = camDist - camPos[2];
          if (zCam <= 0.35) continue;
          const persp = focal / zCam;
          const sx2d = cx + camPos[0] * persp;
          const sy2d = cy - camPos[1] * persp;
          if (geo.kind === "spark") {
            triangles.push({
              kind: "spark", x: sx2d, y: sy2d, depth: zCam,
              text: geo.text, size: geo.size * clamp(persp / 190, 0.55, 1.8),
              color: baseCol, opacity: mat.opacity ?? 1
            });
          } else {
            if (mesh.userData && mesh.userData.faceNormal) {
              const fn = rotateEuler(mesh.userData.faceNormal, crx, cry, crz);
              if (fn[2] < -0.08) continue;
            }
            const rx2d = geo.radius * sx * persp;
            const ry2d = geo.radius * sy * persp;
            const bias = (mesh.userData && Number(mesh.userData.depthBias)) || 0;
            triangles.push({
              kind: "sphere", x: sx2d, y: sy2d, rx: rx2d, ry: ry2d, depth: zCam - bias,
              mat, matType, baseCol, accentCol, tc, time
            });
          }
          continue;
        }
        const customDef = materialRegistry.get(matType);
        const mrx = mesh.rotation[0] || 0, mry = mesh.rotation[1] || 0, mrz = mesh.rotation[2] || 0;

        const transformed = new Array(geo.vertices.length);
        const projected = new Array(geo.vertices.length);

        for (let i = 0; i < geo.vertices.length; i++) {
          const v = geo.vertices[i];
          const world=transform(localMatrix,v);
          const cam = rotateEuler(world, crx, cry, crz);
          const wx = cam[0], wy = cam[1], wz = cam[2];
          transformed[i] = [wx, wy, wz];
          const zCam = camDist - wz;
          const persp = focal / Math.max(0.65, zCam);
          projected[i] = [cx + wx * persp, cy - wy * persp, zCam];
        }

        const isTranslucent = matType === "glass" || matType === "hologram" || matType === "neon-wire" ||
          matType === "frosted-glass" || matType === "wire-glow" || mat.wireframe;

        for (let fi = 0; fi < geo.faces.length; fi++) {
          const face = geo.faces[fi];
          const a = transformed[face[0]], b = transformed[face[1]], c = transformed[face[2]];
          if (!a || !b || !c) continue;
          const ab = Vec3.sub(b, a), ac = Vec3.sub(c, a);
          const n = Vec3.norm(Vec3.cross(ab, ac));
          const viewDir = Vec3.norm([-(a[0] + b[0] + c[0]) / 3, -(a[1] + b[1] + c[1]) / 3, camDist - (a[2] + b[2] + c[2]) / 3]);
          const ndv = Vec3.dot(n, viewDir);

          // Backface culling for opaque solids
          if (!isTranslucent && !mat.doubleSided && ndv <= -0.02) continue;

          const p0 = projected[face[0]], p1 = projected[face[1]], p2 = projected[face[2]];
          const depth = (p0[2] + p1[2] + p2[2]) / 3;
          const normal = ndv < 0 ? Vec3.scale(n, -1) : n;
          const fresnel = Math.pow(1 - clamp(Math.abs(ndv), 0, 1), 2.4);

          triangles.push({
            p0, p1, p2, depth, normal, viewDir, fresnel,
            mat, matType, customDef, baseCol, accentCol, tc, time
          });
        }
      }

      // Painter's algorithm: far to near
      triangles.sort((a, b) => b.depth - a.depth);

      for (let i = 0; i < triangles.length; i++) {
        const tri = triangles[i];
        if (tri.kind === "spark") {
          ctx.save();
          ctx.globalAlpha = clamp(tri.opacity, 0, 1);
          ctx.font = `700 ${Math.round(tri.size)}px ui-monospace, SFMono-Regular, monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = `rgb(${tri.color[0]},${tri.color[1]},${tri.color[2]})`;
          ctx.shadowColor = `rgba(${tri.color[0]},${tri.color[1]},${tri.color[2]},0.65)`;
          ctx.shadowBlur = 10;
          ctx.fillText(tri.text, tri.x, tri.y);
          ctx.restore();
          continue;
        }
        if (tri.kind === "sphere") {
          const { x, y, rx, ry, mat: sm, matType: smt, baseCol: bc, accentCol: ac } = tri;
          const rMax = Math.max(rx, ry, 1);
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(rx / rMax, ry / rMax);
          if (smt === "neon-wire" || sm.wireframe) {
            ctx.strokeStyle = `rgba(${bc[0]},${bc[1]},${bc[2]},0.85)`;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.arc(0, 0, rMax, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(0, 0, rMax, rMax * 0.36, 0, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            const hlx = -rMax * 0.32, hly = -rMax * 0.34;
            const grad = ctx.createRadialGradient(hlx, hly, rMax * 0.06, 0, 0, rMax * 1.04);
            const alpha = smt === "glass" ? 0.56 : smt === "hologram" ? 0.64 : (sm.opacity ?? 1);
            const litR = clamp(Math.round(bc[0] + (smt === "metallic" ? 130 : 72)), 0, 255);
            const litG = clamp(Math.round(bc[1] + (smt === "metallic" ? 130 : 72)), 0, 255);
            const litB = clamp(Math.round(bc[2] + (smt === "metallic" ? 142 : 78)), 0, 255);
            const midR = clamp(Math.round(bc[0] * 0.96), 0, 255);
            const midG = clamp(Math.round(bc[1] * 0.96), 0, 255);
            const midB = clamp(Math.round(bc[2] * 0.96), 0, 255);
            const shR = clamp(Math.round(bc[0] * 0.42), 0, 255);
            const shG = clamp(Math.round(bc[1] * 0.42), 0, 255);
            const shB = clamp(Math.round(bc[2] * 0.48), 0, 255);
            grad.addColorStop(0, `rgba(${litR},${litG},${litB},${alpha})`);
            grad.addColorStop(0.45, `rgba(${midR},${midG},${midB},${alpha})`);
            grad.addColorStop(0.86, `rgba(${shR},${shG},${shB},${alpha})`);
            grad.addColorStop(1, `rgba(${clamp(Math.round(ac[0] * 0.75 + 40), 0, 255)},${clamp(Math.round(ac[1] * 0.75 + 45), 0, 255)},${clamp(Math.round(ac[2] * 0.8 + 55), 0, 255)},${(alpha * 0.95).toFixed(2)})`);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(0, 0, rMax, 0, Math.PI * 2);
            ctx.fill();
            // Subtle glossy specular catchlight on glossy/eye/metallic surfaces
            if (sm.roughness < 0.35 || smt === "metallic" || smt === "glass") {
              ctx.fillStyle = "rgba(255,255,255,0.45)";
              ctx.beginPath();
              ctx.ellipse(hlx * 0.85, hly * 0.85, rMax * 0.18, rMax * 0.11, -0.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
          continue;
        }
        const { p0, p1, p2, normal, viewDir, fresnel, mat, matType, customDef, baseCol, accentCol, tc: tcol, time: t } = tri;

        // Compute Blinn-Phong lighting
        let r = baseCol[0] * (tcol.isDark ? 0.24 : 0.34);
        let g = baseCol[1] * (tcol.isDark ? 0.24 : 0.34);
        let b = baseCol[2] * (tcol.isDark ? 0.24 : 0.34);
        let specSum = 0;
        let diffMax = 0;

        for (let li = 0; li < lights.length; li++) {
          const L = lights[li];
          const ndl = Math.max(0, Vec3.dot(normal, L.direction));
          if (ndl > diffMax) diffMax = ndl;
          const half = Vec3.norm(Vec3.add(L.direction, viewDir));
          const shininess = matType === "metallic" ? 42 : matType === "glass" ? 64 : matType === "clay" ? 8 : 22;
          const spec = Math.pow(Math.max(0, Vec3.dot(normal, half)), shininess) * L.intensity;
          specSum += spec;
          const k = ndl * L.intensity;
          r += (baseCol[0] * 0.72 + L.color[0] * 0.28) * k * 0.78;
          g += (baseCol[1] * 0.72 + L.color[1] * 0.28) * k * 0.78;
          b += (baseCol[2] * 0.72 + L.color[2] * 0.28) * k * 0.78;
        }

        let fillStyle = null;
        let strokeStyle = null;
        let lineWidth = 0.65;

        // Custom code-registered material shader hook!
        if (typeof customDef === "function") {
          const res = customDef({ normal, viewDir, fresnel, diff: diffMax, spec: specSum, baseCol, accentCol, time: t, isDark: tcol.isDark });
          fillStyle = res?.fill || null;
          strokeStyle = res?.stroke || null;
          if (res?.lineWidth) lineWidth = res.lineWidth;
        } else if (mat.shade) {
          const res = mat.shade({ normal, viewDir, fresnel, diff: diffMax, spec: specSum, baseCol, accentCol, time: t, isDark: tcol.isDark });
          fillStyle = res?.fill || null;
          strokeStyle = res?.stroke || null;
        } else if (matType === "neon-wire" || mat.wireframe) {
          const alpha = clamp(0.28 + (1 - fresnel) * 0.55 + diffMax * 0.25, 0.18, 0.95);
          fillStyle = `rgba(${baseCol[0]},${baseCol[1]},${baseCol[2]},0.06)`;
          strokeStyle = `rgba(${Math.round(baseCol[0] * 0.55 + accentCol[0] * 0.45)},${Math.round(baseCol[1] * 0.55 + accentCol[1] * 0.45)},${Math.round(baseCol[2] * 0.55 + accentCol[2] * 0.45)},${alpha.toFixed(3)})`;
          lineWidth = 1.05;
        } else if (matType === "glass") {
          const alpha = clamp(0.14 + fresnel * 0.52 + specSum * 0.28, 0.12, 0.78);
          const gr = clamp(Math.round(baseCol[0] * 0.45 + accentCol[0] * 0.35 + specSum * 190 + fresnel * 90), 0, 255);
          const gg = clamp(Math.round(baseCol[1] * 0.45 + accentCol[1] * 0.35 + specSum * 190 + fresnel * 95), 0, 255);
          const gb = clamp(Math.round(baseCol[2] * 0.45 + accentCol[2] * 0.35 + specSum * 205 + fresnel * 115), 0, 255);
          fillStyle = `rgba(${gr},${gg},${gb},${alpha.toFixed(3)})`;
          strokeStyle = `rgba(255,255,255,${clamp(0.18 + fresnel * 0.55, 0.12, 0.78).toFixed(3)})`;
          lineWidth = 0.75;
        } else if (matType === "hologram") {
          const scan = 0.72 + 0.28 * Math.sin(((p0[1] + p1[1] + p2[1]) / 3) * 0.28 - t * 4.5);
          const alpha = clamp((0.2 + fresnel * 0.58) * scan, 0.14, 0.82);
          const hr = clamp(Math.round(accentCol[0] * 0.7 + fresnel * 140), 0, 255);
          const hg = clamp(Math.round(accentCol[1] * 0.85 + 70 + fresnel * 80), 0, 255);
          const hb = clamp(Math.round(accentCol[2] * 0.95 + 90), 0, 255);
          fillStyle = `rgba(${hr},${hg},${hb},${alpha.toFixed(3)})`;
          strokeStyle = `rgba(${hr},${hg},${hb},${clamp(0.32 + fresnel * 0.55, 0.22, 0.88).toFixed(3)})`;
          lineWidth = 0.8;
        } else if (matType === "clay") {
          // Blender terracotta/studio clay MatCap feel
          const clayBase = mat.color || (tcol.isDark ? [196, 152, 134] : [186, 136, 118]);
          const wrap = clamp((diffMax + 0.38) / 1.38, 0.18, 1);
          const cr = clamp(Math.round(clayBase[0] * (0.45 + wrap * 0.75) + fresnel * 32), 0, 255);
          const cg = clamp(Math.round(clayBase[1] * (0.45 + wrap * 0.75) + fresnel * 28), 0, 255);
          const cb = clamp(Math.round(clayBase[2] * (0.45 + wrap * 0.75) + fresnel * 26), 0, 255);
          fillStyle = `rgb(${cr},${cg},${cb})`;
          strokeStyle = fillStyle;
        } else if (matType === "toon") {
          const band = diffMax > 0.72 ? 1.18 : diffMax > 0.36 ? 0.84 : 0.5;
          const tr = clamp(Math.round(baseCol[0] * band + (specSum > 0.45 ? 90 : 0)), 0, 255);
          const tg = clamp(Math.round(baseCol[1] * band + (specSum > 0.45 ? 90 : 0)), 0, 255);
          const tb = clamp(Math.round(baseCol[2] * band + (specSum > 0.45 ? 90 : 0)), 0, 255);
          fillStyle = `rgb(${tr},${tg},${tb})`;
          strokeStyle = `rgba(${tcol.text[0]},${tcol.text[1]},${tcol.text[2]},0.22)`;
          lineWidth = 0.85;
        } else {
          // metallic / standard PBR approximation
          const env = Math.max(0, normal[1] * 0.5 + 0.5);
          const mr = clamp(Math.round(r + specSum * 155 + fresnel * accentCol[0] * 0.55 + env * 18), 0, 255);
          const mg = clamp(Math.round(g + specSum * 155 + fresnel * accentCol[1] * 0.55 + env * 18), 0, 255);
          const mb = clamp(Math.round(b + specSum * 168 + fresnel * accentCol[2] * 0.55 + env * 22), 0, 255);
          fillStyle = `rgb(${mr},${mg},${mb})`;
          strokeStyle = fillStyle;
        }

        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.closePath();
        if (fillStyle) {
          ctx.fillStyle = fillStyle;
          ctx.fill();
        }
        if (strokeStyle) {
          ctx.strokeStyle = strokeStyle;
          ctx.lineWidth = lineWidth;
          ctx.lineJoin = "round";
          ctx.stroke();
        }
      }
      this.measureFrame((typeof performance !== "undefined" ? performance.now() : Date.now()) - renderStart);
    }
  }

  // Reusable scalar/vector animation sampler, independent of frame cadence.
  class KeyframeTrack {
    constructor(times, values, { easing = "smooth", repeat = true } = {}) {
      const size = Array.isArray(values[0]) ? values[0].length : 0;
      if (times.length < 2 || times.length !== values.length || times[0] !== 0 ||
          times.some((v,i) => !Number.isFinite(v) || (i && v<=times[i-1])) ||
          values.some(v => size ? !Array.isArray(v) || v.length !== size || !v.every(Number.isFinite) : !Number.isFinite(v)) ||
          !["smooth","linear","step"].includes(easing)) throw new TypeError("Invalid keyframe track");
      this.times = times.slice();
      this.values = values.map(v=>size ? v.slice() : v);
      this.duration = times.at(-1);
      this.repeat = repeat;
      this.easing = easing;
    }
    sample(seconds) {
      const d = this.duration;
      const t = this.repeat ? ((seconds%d)+d)%d : clamp(seconds,0,d);
      let lo=0, hi=this.times.length-1;
      while (hi-lo>1) {
        const m=(lo+hi)>>>1;
        if (this.times[m]<=t) lo=m;
        else hi=m;
      }
      let f=(t-this.times[lo])/(this.times[hi]-this.times[lo]);
      if (this.easing === "smooth") f=f*f*(3-2*f);
      if (this.easing === "step" && f<1) f=0;
      const a=this.values[lo], b=this.values[hi];
      return Array.isArray(a) ? a.map((v,i)=>v+(b[i]-v)*f) : a+(b-a)*f;
    }
  }


  // Read the public BufferGeometry protocol without importing a renderer.
  function fromBufferGeometry(source) {
    const position = source?.attributes?.position;
    const index = source?.index;
    const count = index?.count ?? position?.count;
    if (!position || position.itemSize < 3 || !Number.isInteger(count) || count % 3) {
      throw new TypeError("Expected triangle positions or a triangle index");
    }
    const vertices = Array.from({ length: position.count }, (_, i) => {
      const v = [position.getX(i), position.getY(i), position.getZ(i)];
      if (!v.every(Number.isFinite)) throw new TypeError("Invalid vertex");
      return v;
    });
    const faces = [];
    for (let i = 0; i < count; i += 3) {
      const face = [i, i + 1, i + 2].map(n => index ? index.getX(n) : n);
      if (face.some(n => !Number.isInteger(n) || n < 0 || n >= vertices.length)) {
        throw new RangeError("Invalid triangle index");
      }
      faces.push(face);
    }
    return new Geometry(vertices, faces, { normalize: false });
  }

  const EdgePress3D = {
    version: CONFIG.version, rendererType: "canvas", config: CONFIG,
    Vec3, Primitives, Geometry, Material, Light, Mesh, PerspectiveCamera, Scene, Group, VerletRibbon, curlNoise3,
    SoftwareRenderer, parseOBJ, KeyframeTrack, registerGeometry, registerScene, registerMaterial, registerLighting,
    registerBehavior, announce: announceSR, fromBufferGeometry,
    reduced: () => REDUCED_MOTION() || IS_LOW_MODE(),
    themeColors, flattenScene, normalizeKey, matrix, multiply, transform, normalMatrix, meshMatrix, project, focalLength,
    geometry: key => geometryRegistry.get(normalizeKey(key)),
    scene: key => sceneRegistry.get(normalizeKey(key)),
    lighting(key="studio") {
      const def = lightingRegistry.get(normalizeKey(key)) || lightingRegistry.get("studio");
      return typeof def==="function" ? def() : def;
    },
    hydrate: root => runtime?.scan(root),
    use(plugin) {
      if(typeof plugin!=="function") throw new TypeError("Invalid spatial extension");
      plugin(EdgePress3D);
      return EdgePress3D;
    },
    listGeometries: () => [...geometryRegistry.keys()],
    listMaterials: () => [...new Set(["metallic","glass","hologram","clay","toon","neon-wire",...materialRegistry.keys()])],
    listMatCaps: () => MATCAP_NAMES.slice(),
    getMatCap(name) {
      const pixels=matcap(normalizeKey(name));
      return pixels?{width:128,height:128,data:new Uint8ClampedArray(pixels)}:null;
    }
  };
  window.EdgePress3D = EdgePress3D;
  window.EdgePressSpatial = EdgePress3D;
  const queue = window.EdgePress3DQueue || [];
  window.EdgePress3DQueue = {push: EdgePress3D.use};
  for(const plugin of queue) {
    try { EdgePress3D.use(plugin); }
    catch(error) { console.error("EdgePress 3D extension",error); }
  }
})();
