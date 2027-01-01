import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildSite } from "../src/build.js";

async function engine() {
  const window = {};
  const document = {
    readyState:"loading", querySelector() { return null; }, addEventListener() {},
    documentElement:{ style:{ setProperty() {} }, getAttribute() {} }
  };
  for (const file of ["glb","manager"]) {
    const source = await readFile(new URL(`../src/components/spatial/${file}.js`, import.meta.url),"utf8");
    runInNewContext(source,{window,document,TextDecoder});
  }
  return window.EdgePress3D;
}

// An indexed triangle, animated across a parent with non-uniform scale.
function fixture(change = () => {}) {
  const doc = {
    asset:{ version:"2.0" }, scene:0, scenes:[{ nodes:[0] }],
    nodes:[{ children:[1], scale:[2,1,1] },{ mesh:0 }],
    meshes:[{ primitives:[{ attributes:{POSITION:0}, indices:1, material:0 }] }],
    materials:[{ pbrMetallicRoughness:{baseColorFactor:[1,0,0,1]} }],
    buffers:[{byteLength:76}],
    bufferViews:[[0,36],[36,6],[44,8],[52,24]].map(([byteOffset,byteLength])=>({buffer:0,byteOffset,byteLength})),
    accessors:[["VEC3",3,5126],["SCALAR",3,5123],["SCALAR",2,5126],["VEC3",2,5126]]
      .map(([type,count,componentType],bufferView)=>({type,count,componentType,bufferView})),
    animations:[{ name:"move",samplers:[{input:2,output:3}],channels:[{sampler:0,target:{node:1,path:"translation"}}] }]
  };
  change(doc);
  const json = JSON.stringify(doc);
  const size = (json.length+3)&~3;
  const buffer = new ArrayBuffer(28+size+76);
  new Uint32Array(buffer,0,5).set([0x46546c67,2,buffer.byteLength,size,0x4e4f534a]);
  new Uint8Array(buffer,20,size).set(new TextEncoder().encode(json.padEnd(size)));
  new Uint32Array(buffer,20+size,2).set([76,0x004e4942]);
  const offset = 28+size;
  new Float32Array(buffer,offset,9).set([0,0,0,1,0,0,0,1,0]);
  new Uint16Array(buffer,offset+36,3).set([0,1,2]);
  new Float32Array(buffer,offset+44,8).set([0,1,0,0,0,1,0,0]);
  return buffer;
}

test("GLB hierarchy, time sampling, clip selection and bounds checks",async()=>{
  const {parseGLB} = await engine();
  const model = parseGLB(fixture(),{clip:"move"});
  const {geometry,material} = model.meshes[0];
  assert.equal(model.duration,1);
  assert.equal(material.color[0],255);
  assert.equal(geometry.vertices[0][0],-1.025);
  model.seek(.5);
  assert.equal(geometry.vertices[0][0],0);
  model.onFrame(1.5);
  assert.equal(geometry.vertices[0][0],0);
  assert.equal(parseGLB(fixture(),{clip:"none"}).onFrame,null);
  assert.throws(()=>parseGLB(fixture(),{clip:"missing"}),/unknown animation/);
  assert.throws(()=>parseGLB(fixture(d=>d.accessors[0].count=40)),/bounds/);
  assert.throws(()=>parseGLB(fixture(d=>d.nodes[1].children=[0])),/node graph/);
  assert.throws(()=>parseGLB(fixture(d=>d.buffers[0].uri="external.bin")),/unsupported/);
});

test("Khronos BoxAnimated GLB parses multiple real primitives and follows its actual animation timeline",async()=>{
  const { parseGLB } = await engine();
  const source = await readFile(new URL("./fixtures/khronos/BoxAnimated.glb", import.meta.url));
  const buffer = source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
  const model = parseGLB(buffer);
  assert.equal(model.meshes.length, 2);
  assert.equal(model.bindings.length, 2);
  assert.ok(model.duration > 3.7 && model.duration < 3.8);
  const initial = model.bindings.map(({ geo }) => [...geo.vertices[0]]);
  model.seek(model.duration / 2);
  const middle = model.bindings.map(({ geo }) => [...geo.vertices[0]]);
  assert.ok(middle.some((point, index) => point.some((value, axis) => Math.abs(value - initial[index][axis]) > .1)));
  model.onFrame(model.duration + .5);
  assert.ok(model.bindings.every(({ geo }) => geo.vertices.every((point) => point.every(Number.isFinite))));
});

test("KeyframeTrack supports clamping, backwards seeking and vector sampling",async()=>{
  const {KeyframeTrack} = await engine();
  const t = new KeyframeTrack([0,1,3],[[0,1],[2,3],[4,7]],{easing:"linear"});
  assert.deepEqual([...t.sample(-1)],[3,5]);
  assert.deepEqual([...t.sample(3)],[0,1]);
  assert.equal(new KeyframeTrack([0,1],[2,6],{repeat:false}).sample(2),6);
  assert.equal(new KeyframeTrack([0,1],[2,6],{easing:"step"}).sample(.99),2);
  assert.throws(()=>new KeyframeTrack([0,0],[1,2]),/Invalid/);
});

test("only model pages load the GLB plugin and opted-in scenes use the compact runtime",async()=>{
  const dir = await mkdtemp(join(tmpdir(),"ep-models-"));
  try {
    await mkdir(join(dir,"static"));
    await writeFile(join(dir,"static/test.glb"),new Uint8Array(fixture()));
    for (const [name,attrs] of [["model",'src="/test.glb" clip="move"'],["desk",'shape="custom:desk"'],["stock",'shape="cube" animate="sway"']]) {
      await mkdir(join(dir,"content/pages",name),{recursive:true});
      await writeFile(join(dir,"content/pages",name,"en.md"),`---
title: ${name}
lang: en
url: /${name}/
---
{% object3d ${attrs} spin=false /%}`);
    }
    await mkdir(join(dir,"content/pages/choreographed"),{recursive:true});
    await writeFile(join(dir,"content/pages/choreographed/en.md"),`---
title: Choreographed
lang: en
url: /choreographed/
---
{% scene id="hero" layout="split" %}
{% layer3d z=32 scroll3d=true motion="rise" %}
{% object3d shape="custom:desk" spin=false /%}
{% /layer3d %}
{% /scene %}`);
    await buildSite({site:{title:"Sample",language:"en",url:"https://example.org"},
      theme:{name:"canvas",spatial:{ambient:false}},
      build:{staticDir:"static",spatialByPage:true,solidScenes:["desk"]}},dir);
    const page = name=>readFile(join(dir,"dist",name,"index.html"),"utf8");
    assert.match(await page("model"),/ep-glb[.].*js/);
    assert.doesNotMatch(await page("stock"),/ep-glb[.]/);
    assert.match(await page("stock"),/ep-spatial[.]/);
    const script = (await page("desk")).match(/ep-solid[.]\w+[.]js/)?.[0];
    assert.ok(script);
    assert.doesNotMatch(await readFile(join(dir,"dist/assets",script),"utf8"),/ep-world-canvas|ep-foley|mountThree/);
    assert.match(await page("choreographed"),/ep-spatial[.]\w+[.]js/);
    assert.doesNotMatch(await page("choreographed"),/ep-solid[.]\w+[.]js/);
  } finally { await rm(dir,{recursive:true,force:true}); }
});

function riggedTriangle(change=()=>{}) {
  const doc={asset:{version:"2.0"},scenes:[{nodes:[0,1]}],
    nodes:[{mesh:0,skin:0,translation:[9,0,0],weights:[0]},{children:[2]},{translation:[1,0,0]}],
    meshes:[{weights:[1],primitives:[{attributes:{POSITION:0,JOINTS_0:1,WEIGHTS_0:2},targets:[{POSITION:3}]}]}],
    skins:[{joints:[1,2],inverseBindMatrices:4}],
    animations:[{samplers:[{input:5,output:6,interpolation:"CUBICSPLINE"},{input:5,output:7}],
      channels:[{sampler:0,target:{node:0,path:"weights"}},{sampler:1,target:{node:2,path:"scale"}}]}],
    buffers:[{}],bufferViews:[],accessors:[]};
  let size=0;
  const chunks=[];
  function view(typed) {
    const offset=size;
    const data=Buffer.from(typed.buffer);
    chunks.push(data,Buffer.alloc((-data.length)&3));
    size+=(data.length+3)&~3;
    return doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length})-1;
  }
  function add(type,count,typed,componentType=5126,normalized=false) {
    doc.accessors.push({type,count,componentType,normalized,bufferView:view(typed)});
  }
  add("VEC3",3,new Float32Array([0,0,0,1,0,0,0,1,0]));
  add("VEC4",3,new Uint8Array([0,0,0,0,1,0,0,0,0,1,0,0]),5121);
  add("VEC4",3,new Uint8Array([255,0,0,0,255,0,0,0,128,127,0,0]),5121,true);
  doc.accessors.push({type:"VEC3",count:3,componentType:5126,sparse:{count:1,
    indices:{bufferView:view(new Uint8Array([2])),componentType:5121},values:{bufferView:view(new Float32Array([0,1,0]))}}});
  const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  const inverse=identity.slice();
  inverse[12]=-1;
  add("MAT4",2,new Float32Array([...identity,...inverse]));
  add("SCALAR",2,new Float32Array([0,1]));
  add("SCALAR",6,new Float32Array([0,0,2,0,1,0]));
  add("VEC3",2,new Float32Array([1,1,1,1,3,1]));
  doc.buffers[0].byteLength=size;
  change(doc);
  const json=JSON.stringify(doc), len=(json.length+3)&~3;
  return Uint8Array.from(Buffer.concat([Buffer.from(new Uint32Array([0x46546c67,2,28+len+size,len,0x4e4f534a]).buffer),
    Buffer.from(json.padEnd(len)),Buffer.from(new Uint32Array([size,0x004e4942]).buffer),...chunks])).buffer;
}

test("sparse cubic morph precedes skinning, inverse binds and normalized joint weights",async()=>{
  const {parseGLB}=await engine();
  const model=parseGLB(riggedTriangle());
  const v=model.meshes[0].geometry.vertices;
  const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-5,actual+" vs "+expected);
  near(v[1][0],1.025);
  near(v[2][1],1.025);
  model.seek(.5);
  // Hermite weights give .75, then joint 1 scales Y by 2.
  near(v[2][1],(1.75*(128+127*2)/255-.5)*2.05);
  model.seek(0);
  near(v[2][1],1.025);
  model.onFrame(.5);
  near(v[2][1],(1.75*(128+127*2)/255-.5)*2.05);
  model.deform();
  near(v[2][1],(1.75*(128+127*2)/255-.5)*2.05);
  assert.throws(()=>parseGLB(riggedTriangle(d=>d.skins[0].joints.pop())),/skin attributes/);
  assert.throws(()=>parseGLB(riggedTriangle(d=>d.accessors[3].sparse.count=4)),/sparse format/);
  assert.throws(()=>parseGLB(riggedTriangle(d=>d.accessors[4].count=1)),/skin joints/);
});

test("the shipped fan matches the generator and animates its rig independently of the base",async()=>{
  const {deskFan}=await import("../scripts/desk-fan.mjs");
  const bytes=await readFile(new URL("../static/models/desk-fan.glb",import.meta.url));
  assert.ok(bytes.equals(deskFan()),"Regenerate the sample with node scripts/desk-fan.mjs");
  const {parseGLB}=await engine();
  const model=parseGLB(Uint8Array.from(bytes).buffer,{clip:"Breeze"});
  const cloth=model.bindings.find(p=>p.skin);
  const tip=cloth.geo.vertices.at(-1).slice(), base=model.meshes[0].geometry.vertices[0].slice();
  model.seek(.125);
  assert.notDeepEqual(cloth.geo.vertices.at(-1),tip);
  assert.deepEqual(model.meshes[0].geometry.vertices[0],base);
  assert.equal(model.duration,6);
  assert.equal(model.meshes[0].material.pbr.doubleSided,true);
});

test("quantized assemblies stay joined, keep their axis while oscillating and release resources",async()=>{
  const {deskFan}=await import("../scripts/desk-fan.mjs");
  const {parseGLB}=await engine();
  const model=parseGLB(Uint8Array.from(deskFan()).buffer);
  assert.deepEqual([...model.getParts()],["Stand","Motor","Rotor","Rear guard","Front guard","Pennant"]);
  model.setExplode(1);
  const front=model.bindings.filter(p=>p.name==="Front guard");
  const cloth=model.bindings.find(p=>p.skin);
  const start=[...cloth.offset];
  assert.equal(front.length,2);
  model.seek(1.5);
  assert.notDeepEqual([...cloth.offset],start);
  for(const part of front) assert.deepEqual(part.offset,cloth.offset);
  for(const dir of cloth.geo.normals) assert.ok(Math.abs(Math.hypot(...dir)-1)<1e-5);
  const v=cloth.geo.vertices.at(-1).slice();
  model.seek(.18,false);
  assert.notDeepEqual(cloth.geo.vertices.at(-1),v);
  model.selectClip("none");
  assert.equal(model.duration,0);
  model.selectClip(0);
  assert.equal(model.duration,6);
  model.dispose();
  model.dispose();
  assert.equal(model.bindings.length,0);
  assert.equal(model.meshes.length,0);
});

test("GLB rejects malformed transforms and material data and obeys triangle fan winding",async()=>{
  const {parseGLB}=await engine();
  assert.throws(()=>parseGLB(fixture(d=>d.nodes[0].scale=[1,1])),/node scale/);
  assert.throws(()=>parseGLB(fixture(d=>d.nodes[0].rotation=[0,0,0,0])),/node rotation/);
  assert.throws(()=>parseGLB(fixture(d=>d.materials[0].pbrMetallicRoughness.metallicFactor=2)),/material/);
  assert.throws(()=>parseGLB(fixture(d=>d.bufferViews[0].byteStride=13)),/accessor bounds/);
  assert.throws(()=>parseGLB(fixture(d=>d.nodes[1].extras={edgepress:{explode:[8]}})),/explode/);
  for (const mode of [4,5,6]) {
    const model=parseGLB(fixture(d=>d.meshes[0].primitives[0].mode=mode));
    assert.equal(model.bindings[0].normals,null);
    assert.deepEqual([...model.bindings[0].indices],[0,1,2]);
    assert.throws(()=>model.seek(NaN),/invalid time/);
  }
});

test("projection and hit testing share the camera, the closest surface, pan and grouped transforms",async()=>{
  const api=await engine();
  runInNewContext(await readFile(new URL("../src/components/spatial/picking.js",import.meta.url),"utf8"),{window:{EdgePress3D:api}});
  const scene=new api.Scene();
  const camera=new api.PerspectiveCamera({rotation:[-.1,.17,.05],pan:[.16,-.18],fov:38,distance:4,zoom:1.3});
  const group=new api.Group(), nested=new api.Group();
  group.scale=[.9,1.05,.7];group.rotation=[.4,.3,.2];
  nested.rotation=[-.42,-.29,-.17];
  nested.position=[-.1,.13,.55];
  const front=new api.Mesh(api.Primitives.box(.5,.55,.2));
  const back=new api.Mesh(api.Primitives.box(3,3,.2));
  group.add(nested);nested.add(front);
  assert.throws(()=>nested.add(group),/cycle/);
  scene.add(group,back);
  const [flat]=api.flattenScene(scene).children;
  const world=api.transform(api.meshMatrix(group),api.transform(api.meshMatrix(nested),[0,0,0]));
  for(let k=0;k<3;k++) assert.ok(Math.abs(world[k]-flat.position[k])<1e-9);
  const {x,y}=camera.project(world,890,410);
  assert.equal(api.pick(scene,camera,x,y,890,410).mesh,front);
  group.visible=false;
  assert.equal(api.pick(scene,camera,x,y,890,410).mesh,back);
  assert.equal(api.pick(scene,camera,-500,-500,890,410),null);
  assert.throws(()=>new api.PerspectiveCamera({fov:181}),/camera/);
  assert.ok(api.focalLength(camera,890,410)>api.focalLength(new api.PerspectiveCamera(),890,410));
});

test("OBJ keeps UV and normal seams, negative indices and a concave exterior",async()=>{
  const api=await engine();
  const shape=[[3,3],[7,3],[7,4],[4,4],[4,7],[3,7]];
  const obj=shape.map(([x,y])=>"v "+x+" "+y+" 0").join("\n")+
    "\nvt 0 0\nvt .4 .7\nvn 0 0 2\nf -6/1/1 -5/1/1 -4/1/1 -3/1/1 -2/1/1 -1/1/1\nf 1/2/1 2/1/1 4/1/1";
  const g=api.parseOBJ(obj);
  assert.equal(g.vertices.length,7);
  assert.equal(g.faces.length,5);
  assert.deepEqual([...g.normals[0]],[0,0,1]);
  assert.deepEqual([...g.uv[6]],[.4,.7]);
  assert.throws(()=>api.parseOBJ("v NaN 0 0\nf 1 1 1"),/attribute/);
  assert.throws(()=>api.parseOBJ("v 0 0 0\nf 1 2 3"),/index/);
  const solid=api.Primitives.extrude(shape,.5);
  assert.equal(solid.vertices.length,12);
  const top=solid.faces.filter(f=>f.every(i=>i>=6));
  const area=top.reduce((n,f)=>{
    const [a,b,c]=f.map(i=>solid.vertices[i]);
    return n+api.Vec3.cross(api.Vec3.sub(b,a),api.Vec3.sub(c,a))[2]*.5;
  },0);
  assert.equal(area,7);
});

test("twisted band is watertight and has continuous normals at the flipped seam",async()=>{
  const api=await engine(),geo=api.geometry("mobius")();
  const edges=new Map();
  for(const f of geo.faces) for(let i=0;i<3;i++) {
    const index=f[i],next=f[(i+1)%3];
    const key=[index,next].sort((a,b)=>a-b).join(":");
    edges.set(key,(edges.get(key)||0)+1);
    assert.ok(api.Vec3.dot(geo.normals[index],geo.normals[next])>-.02);
  }
  assert.ok([...edges.values()].every(n=>n===2));
});
