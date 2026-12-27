// Optional browser integration test. Run npm run build first.
// Uses a local Playwright installation, never included in a site bundle.
import { createRequire } from "node:module";
import { resolve, sep } from "node:path";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");
const browser=await chromium.launch({args:["--enable-unsafe-swiftshader"],executablePath:process.env.CHROMIUM_PATH});
try {
  const page=await browser.newPage({viewport:{width:1024,height:900}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error" || /INVALID_|using Canvas/.test(m.text())) errors.push(m.text());});
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    const path=resolve("dist","."+url.pathname+(url.pathname.endsWith("/")?"index.html":""));
    if(!path.startsWith(resolve("dist")+sep)) return route.abort();
    return route.fulfill({path}).catch(()=>route.abort());
  });
  const backend=name=>page.waitForSelector('[data-ep-backend="'+name+'"]',{timeout:10000});
  // A plain Canvas homepage must be usable even with every graphics context disabled.
  await page.addInitScript(()=>{
    window.contextAttempts=[];
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args) {
      window.contextAttempts.push(type);
      const disable=location.search;
      if(disable==="?none" || (disable==="?cpu" && type!=="2d")) return null;
      return get.call(this,type,...args);
    };
  });
  await page.goto("http://localhost/?none");
  await backend("layers");
  assert.deepEqual(await page.evaluate(()=>window.contextAttempts),[]);
  assert.equal(await page.locator(".ep-planes img").count(),2);
  assert.equal(await page.locator("canvas").count(),0);
  await page.mouse.move(810,320);
  await page.waitForFunction(()=>document.querySelector(".ep-planes").style.transform.includes("skewY"));
  await page.locator(".ep-carousel3d__viewport").press("ArrowRight");
  assert.equal(await page.locator(".ep-carousel3d__slide").nth(1).getAttribute("data-ep-active"),"true");
  await page.goto("http://localhost/pages/fan/?none");
  await backend("layers");
  await page.waitForSelector(".ep-planes img");
  await page.goto("http://localhost/pages/fan/?cpu");
  await backend("canvas");
  await page.locator(".ep-object3d__viewport").press("ArrowRight");
  assert.ok(await page.evaluate(()=>document.querySelector(".ep-object3d__canvas").getContext("2d").getImageData(0,0,600,480).data.some(x=>x)));
  console.log("Layered home, deck navigation, no-context illustration and CPU renderer passed");
  assert.deepEqual(errors.filter(m=>!m.includes("using Canvas")),[]);
  errors.length=0;
  await page.goto("http://localhost/pages/fan/");
  await backend("webgl2");
  const result=await page.evaluate(async()=>{
    const {parseGLB,WebGLRenderer,PerspectiveCamera,Scene,Light}=window.EdgePress3D;
    const model=parseGLB(await (await fetch("/models/desk-fan.glb")).arrayBuffer());
    const canvas=document.createElement("canvas");
    const gl=canvas.getContext("webgl2");
    // Capture the actual vertex shader output before projection.
    const link=gl.linkProgram.bind(gl);
    gl.linkProgram=program=>{
      gl.transformFeedbackVaryings(program,["P"],gl.INTERLEAVED_ATTRIBS);
      link(program);
    };
    const renderer=new WebGLRenderer(canvas,model);
    const camera=new PerspectiveCamera();
    camera.rotation=[0,0,0];
    const scene=new Scene().setLights([new Light()]);
    const cloth=renderer.parts.find(draw=>draw.part.skin);
    const vertices=cloth.part.geo.vertices;
    const values=new Float32Array(3*vertices.length);
    const capture=gl.createBuffer();
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,capture);
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER,values.byteLength,gl.STREAM_READ);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,capture);
    let maxError=0;
    for(const time of [0,.125,.38,1.77,5.95]) {
      model.seek(time);
      renderer.render(scene,camera);
      renderer.draw(cloth);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS,0,vertices.length);
      gl.endTransformFeedback();
      gl.disable(gl.RASTERIZER_DISCARD);
      gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER,0,values);
      for(let i=0;i<values.length;i++) {
        const reference=vertices[Math.floor(i/3)][i%3]-(i%3===2 ? camera.distance : 0);
        maxError=Math.max(maxError,Math.abs(values[i]-reference));
      }
    }
    gl.deleteBuffer(capture);
    renderer.dispose();
    gl.linkProgram=link;

    // A front-facing swatch. Disable each texture separately and sample the centre.
    const part=model.bindings[0];
    const {pbr}=part.mesh.material;
    part.points=[[-2,-2,0],[2,-2,0],[0,2,0]];
    part.normals=part.points.map(()=>[0,0,1]);
    part.indices=[0,1,2];
    part.uv=[[0,0],[1,0],[.5,1]];
    part.node.world=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
    pbr.base=[.5,.55,.6,1];
    pbr.emissive=[.14,.08,.05];
    const colors={base:[210,128,180],mr:[255,70,120],normal:[202,128,230],ao:[25,25,25],emissive:[25,60,255]};
    for(const [key,rgb] of Object.entries(colors)) {
      pbr.maps[key]={pixels:new ImageData(Uint8ClampedArray.from([...rgb,255]),1,1),uv:0,sampler:{}};
    }
    const swatch=new WebGLRenderer(canvas,{bindings:[part]});
    function pixel() {
      swatch.render(scene,camera);
      const rgba=new Uint8Array(4);
      gl.readPixels(canvas.width/2,canvas.height/2,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
      return [...rgba];
    }
    const full=pixel(),diff={};
    for(const [i,key] of Object.keys(colors).entries()) {
      swatch.parts[0].coords[i]=-1;
      const without=pixel();
      diff[key]=Math.max(...full.map((c,i)=>Math.abs(c-without[i])));
      swatch.parts[0].coords[i]=0;
    }
    pbr.base[3]=.3;
    pbr.alphaMode="MASK";
    const mask=pixel();
    pbr.alphaMode="BLEND";
    const blend=pixel();
    swatch.dispose();
    return {maxError,full,diff,mask,blend,glError:gl.getError()};
  });
  console.log(result);
  assert.equal(result.glError,0);
  assert.ok(result.maxError<1e-5);
  assert.ok(result.full[3]===255 && Object.values(result.diff).every(x=>x>0));
  assert.equal(result.mask[3],0);
  assert.ok(Math.abs(result.blend[3]-76.5)<2);
  await page.evaluate(()=>{
    const c=document.querySelector("[data-ep-backend] canvas");
    window.loss=c.getContext("webgl2").getExtension("WEBGL_lose_context");
    window.loss.loseContext();
  });
  await backend("canvas");
  await page.evaluate(()=>window.loss.restoreContext());
  await backend("webgl2");
  assert.deepEqual(errors,[]);
  console.log("WebGL2 → Canvas → WebGL2 passed");
} finally {
  await browser.close();
}
