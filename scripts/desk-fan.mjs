// Rebuild the original, self-contained rigged desk fan used by the demo page.
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const { sin,cos,PI }=Math, tau=2*PI;
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const unit=v=>v.map(n=>n/(Math.hypot(...v)||1));
const quaternion=(axis,angle)=>[...axis.map(v=>v*sin(angle/2)),cos(angle/2)];

export function deskFan() {
  // Coordinates are metres. Keep fasteners, trim and cloth on the same
  // assembly even though their materials and deformation paths differ.
  const metres=.125;
  const axis=(z)=>({edgepress:{explode:[0,0,z],relativeTo:1}});
  const doc={asset:{version:"2.0",generator:"EdgePress"},scene:0,scenes:[{nodes:[0,1,2]}],
    extensionsUsed:["KHR_mesh_quantization"],extensionsRequired:["KHR_mesh_quantization"],
    nodes:[{name:"Stand",mesh:0,extras:{edgepress:{explode:[0,-.22,0]}}},
      {name:"Motor",mesh:1,children:[3,4,6,7],extras:axis(-.8)},
      {name:"Pennant",mesh:5,skin:0,extras:axis(1.04)},
      {name:"Rotor",mesh:2,extras:axis(.36)},
      {name:"Knot",children:[5]},{name:"Tip"},
      {name:"Rear guard",mesh:3,extras:axis(-.24)},
      {name:"Front guard",mesh:4,extras:axis(1.04)}],
    meshes:[],materials:[],skins:[{joints:[4,5]}],accessors:[],bufferViews:[],buffers:[]};
  const chunks=[];
  let size=0;
  function accessor(values,type="VEC3",code=5126,range=false) {
    const ArrayType={5126:Float32Array,5123:Uint16Array,5122:Int16Array,5121:Uint8Array,5120:Int8Array}[code];
    const quantized=code===5122 || code===5120;
    if(quantized) values=values.map(v=>v.map(x=>Math.round(Math.max(-1,Math.min(1,x))*(code===5120?127:32767))));
    const data=quantized?values.map(v=>[...v,0]):values;
    const buffer=Buffer.from(new ArrayType(data.flat()).buffer);
    const bufferView=doc.bufferViews.push({buffer:0,byteOffset:size,byteLength:buffer.length})-1;
    chunks.push(buffer,Buffer.alloc((-buffer.length)&3));
    size+=(buffer.length+3)&~3;
    const a={bufferView,componentType:code,count:values.length,type};
    if(quantized) {a.normalized=true; doc.bufferViews[bufferView].byteStride=ArrayType.BYTES_PER_ELEMENT*4;}
    if(range) {
      const columns=type==="SCALAR"?[values]:[0,1,2].map(i=>values.map(v=>v[i]));
      a.min=columns.map(c=>Math.fround(Math.min(...c)));
      a.max=columns.map(c=>Math.fround(Math.max(...c)));
    }
    return doc.accessors.push(a)-1;
  }
  function finish(name,rgb,metallicFactor,roughnessFactor) {
    return doc.materials.push({name,doubleSided:true,pbrMetallicRoughness:{
      baseColorFactor:[...rgb,1],metallicFactor,roughnessFactor
    }})-1;
  }
  const mint=finish("Enamel",[.038,.35,.32],.36,.24);
  const brass=finish("Satin brass",[.87,.47,.15],.92,.29);
  const ivory=finish("Porcelain",[.96,.82,.58],.1,.31);
  const ink=finish("Rubber",[.014,.035,.042],.08,.6);
  const silk=finish("Vermilion",[.96,.07,.022],.03,.5);
  const parts=new Map();
  // Parametric patches share one indexed draw per finish and moving assembly.
  function surface(id,material,nu,nv,fn) {
    const key=id+"-"+material;
    if(!parts.has(key)) parts.set(key,{id,material,points:[],normals:[],indices:[]});
    const {points,normals,indices}=parts.get(key);
    for(let j=0;j<=nv;j++) for(let i=0;i<=nu;i++) {
      const u=i/nu,v=j/nv,k=points.length,e=.0001;
      const du=sub(fn(u+e,v),fn(u-e,v)),dv=sub(fn(u,v+e),fn(u,v-e));
      points.push(fn(u,v).map(x=>x*metres));
      normals.push(unit(cross(du,dv)));
      if(i && j) indices.push(k-nu-2,k-nu-1,k,k-nu-2,k,k-1);
    }
  }
  function lathe(id,mat,profile,vertical=false,offset=[0,0,0],aspect=1) {
    surface(id,mat,48,profile.length-1,(u,v)=>{
      const t=v*(profile.length-1),i=Math.max(0,Math.min(profile.length-2,Math.floor(t)));
      const [r,z]=profile[i].map((n,k)=>n+(t-i)*(profile[i+1][k]-n));
      const x=r*cos(u*tau),y=r*sin(u*tau);
      return (vertical?[x,z,-y*aspect]:[x,y,z]).map((n,k)=>n+offset[k]);
    });
  }
  function ring(id,mat,r,z,t) {
    surface(id,mat,64,8,(u,v)=>[(r+t*cos(tau*v))*cos(tau*u),(r+t*cos(tau*v))*sin(tau*u),z+t*sin(tau*v)]);
  }
  // Desk foot, push buttons and telescoping post.
  lathe(0,ink,[[.001,-1.65],[.57,-1.65],[.59,-1.64],[.59,-1.6],[.56,-1.57],[.001,-1.57]],true,[0,0,0],.82);
  lathe(0,mint,[[.55,-1.61],[.61,-1.6],[.61,-1.56],[.57,-1.5],[.47,-1.47],[.001,-1.46]],true,[0,0,0],.82);
  lathe(0,brass,[[.606,-1.6],[.615,-1.59],[.615,-1.575],[.61,-1.57]],true,[0,0,0],.82);
  for(let i=-1;i<=1;i++) lathe(0,i===-1?silk:ivory,[[.062,-1.49],[.062,-1.417],[.055,-1.405],[.001,-1.405]],true,[i*.16,0,.284]);
  lathe(0,mint,[[.22,-1.49],[.21,-1.4],[.14,-1.34],[.114,-1.24],[.105,-.71]],true,[0,0,-.18]);
  lathe(0,brass,[[.116,-1.27],[.115,-1.22],[.1,-1.21],[.09,-1.2],[.09,-.08]],true,[0,0,-.18]);
  // Motor, two halves of the grille and concentric trim.
  lathe(1,mint,[[.001,-.64],[.14,-.64],[.26,-.59],[.31,-.51],[.32,-.26],[.3,-.2],[.29,-.14],[.001,-.14]]);
  ring(1,brass,.32,-.37,.016);
  ring(1,ink,.16,-.632,.018);
  for(const sign of [-1,1]) {
    const guard=sign>0 ? 4 : 3;
    ring(guard,mint,.995,sign*.115,.034);
    ring(guard,brass,.655,sign*.256,.011);
    for(let i=0;i<28;i++) {
      const angle=tau*i/28;
      surface(guard,brass,8,6,(u,v)=>{
        const r=.13+.867*u+sin(v*tau)*.004;
        const t=angle+u*.12+.009*cos(v*tau)/r;
        return [r*cos(t),r*sin(t),sign*(.115+.173*(1-u**3)+.009*sin(v*tau))];
      });
    }
  }
  lathe(3,mint,[[.98,-.11],[1,-.11],[1.01,0],[1,.11],[.98,.11]]);
  ring(3,brass,1.01,0,.014);
  lathe(4,mint,[[.001,.25],[.153,.25],[.173,.27],[.173,.31],[.15,.33],[.001,.348]]);
  ring(4,brass,.168,.315,.011);
  ring(4,brass,.09,.345,.008);
  // Swept, pitched blades with rounded edges.
  for(let blade=0;blade<4;blade++) {
    surface(2,ivory,26,16,(u,v)=>{
      const t=blade*PI/2+.65*u, r=.06+.852*u;
      const width=.326*Math.sqrt(Math.max(.00001,4*u*(1-u)))*(.5+.5*u);
      const y=width*cos(tau*v);
      return [r*cos(t)-y*sin(t),r*sin(t)+y*cos(t),y*.35+sin(tau*v)*.019];
    });
  }
  lathe(2,brass,[[.001,-.15],[.12,-.14],[.15,0],[.13,.12],[.001,.15]]);

  for(let id=0;id<5;id++) {
    const primitives=[];
    for(const part of parts.values()) if(part.id===id) {
      primitives.push({material:part.material,indices:accessor(part.indices,"SCALAR",5123),
        attributes:{POSITION:accessor(part.points,"VEC3",5122,true),NORMAL:accessor(part.normals,"VEC3",5120)}});
    }
    doc.meshes.push({primitives});
  }
  // Bind the streamer in grille space, with two overlapping joint weights.
  const knot=[.605,.25,.26].map(x=>x*metres);
  doc.nodes[4].translation=knot;
  const points=[],normals=[],delta=[],dn=[],joints=[],weights=[],indices=[];
  function cloth(u,v,w) {
    return [.37*u+.038*w*u*sin(u*3*PI),.105*v-.19*u*u+.06*w*u*sin(4*PI*u+v),.825*u+.025*v*u].map(x=>x*metres);
  }
  function normal(u,v,w) {
    return unit(cross(sub(cloth(u+.001,v,w),cloth(u-.001,v,w)),sub(cloth(u,v+.001,w),cloth(u,v-.001,w))));
  }
  for(let i=0;i<=36;i++) for(let j=0;j<=6;j++) {
    const u=i/36,v=j/6-.5,k=points.length;
    points.push(cloth(u,v,0));
    normals.push(normal(u,v,0));
    delta.push(sub(cloth(u,v,1),points[k]));
    dn.push(sub(normal(u,v,1),normals[k]));
    joints.push([0,u?1:0,0,0]);
    weights.push([255-Math.round(u*255),Math.round(u*255),0,0]);
    if(i && j) indices.push(k-8,k-1,k,k-8,k,k-7);
  }
  const weightIndex=accessor(weights,"VEC4",5121);
  doc.accessors[weightIndex].normalized=true;
  doc.meshes.push({weights:[0],primitives:[{material:silk,indices:accessor(indices,"SCALAR",5123),
    attributes:{POSITION:accessor(points,"VEC3",5122,true),NORMAL:accessor(normals,"VEC3",5120),JOINTS_0:accessor(joints,"VEC4",5121),WEIGHTS_0:weightIndex},
    targets:[{POSITION:accessor(delta,"VEC3",5122,true),NORMAL:accessor(dn)}]}]});
  for(const mesh of doc.meshes) for(const p of mesh.primitives) {
    doc.bufferViews[doc.accessors[p.indices].bufferView].target=34963;
    for(const attrs of [p.attributes,...p.targets||[]]) {
      for(const index of Object.values(attrs)) doc.bufferViews[doc.accessors[index].bufferView].target=34962;
    }
  }
  const samplers=[],channels=[];
  function track(node,path,steps,fn) {
    const times=Array.from({length:steps+1},(_,i)=>6*i/steps);
    const sampler=samplers.push({input:accessor(times,"SCALAR",5126,true),output:accessor(times.map(fn),path==="weights"?"SCALAR":"VEC4")})-1;
    channels.push({sampler,target:{node,path}});
  }
  track(1,"rotation",48,t=>quaternion([0,1,0],-.22+.47*sin(t*tau/6)));
  track(3,"rotation",36,t=>quaternion([0,0,1],-tau*1.5*t));
  track(5,"rotation",120,t=>quaternion([1,0,0],.26*sin(t*tau*2)));
  track(2,"weights",120,t=>.85*cos(t*tau*3));
  doc.animations=[{name:"Breeze",samplers,channels}];
  doc.buffers=[{byteLength:size}];
  const text=JSON.stringify(doc), json=Buffer.from(text.padEnd((text.length+3)&~3));
  const header=Buffer.from(new Uint32Array([0x46546c67,2,28+json.length+size,json.length,0x4e4f534a]).buffer);
  return Buffer.concat([header,json,Buffer.from(new Uint32Array([size,0x004e4942]).buffer),...chunks]);
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const directory=new URL("../static/models/",import.meta.url);
  await mkdir(directory,{recursive:true});
  await writeFile(new URL("desk-fan.glb",directory),deskFan());
}
