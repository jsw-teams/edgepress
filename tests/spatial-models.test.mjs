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
  } finally { await rm(dir,{recursive:true,force:true}); }
});
