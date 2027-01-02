(() => {
  const engine=window.EdgePress3D, runtime=window.EdgePress, config=engine.config;
  const {Scene,PerspectiveCamera,SoftwareRenderer,Material,Mesh}=engine;
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const labels=config.labels;
  const low=()=>document.documentElement.dataset.epDataSaver==="low" || (document.documentElement.dataset.epDataSaver!=="full" && navigator.connection?.saveData);
  const json=value=>value?JSON.parse(value):[];
  const ease=t=>t*t*(3-2*t);

  async function bytes(source,signal) {
    const max=16*1024*1024;
    const response=await fetch(source,{signal,credentials:"same-origin",referrerPolicy:"same-origin"});
    if(!response.ok || Number(response.headers.get("content-length"))>max) {
      await response.body?.cancel();
      throw new Error("Model request failed or exceeds 16 MiB");
    }
    const reader=response.body?.getReader();
    if(!reader) {
      const all=await response.arrayBuffer();
      if(all.byteLength>max) throw new Error("Model exceeds 16 MiB");
      return all;
    }
    const chunks=[];
    let size=0;
    try {
      for(;;) {
        const {done,value}=await reader.read();
        if(done) break;
        if((size+=value.byteLength)>max) {
          await reader.cancel();
          throw new Error("Model exceeds 16 MiB");
        }
        chunks.push(value);
      }
    } finally {reader.releaseLock();}
    const data=new Uint8Array(size);
    let offset=0;
    for(const chunk of chunks) {data.set(chunk,offset); offset+=chunk.byteLength;}
    return data.buffer;
  }

  async function buildModel(figure,scope) {
    const d=figure.dataset;
    const options={figure,material:d.epMaterial||"metallic",scale:Number(d.epScale||100)/100,
      wireframe:d.epWireframe==="true",clip:d.epClip,chunked:Boolean(d.epManifest)};
    if(d.epManifest && runtime.fetchChunked) {
      const loaded=await runtime.fetchChunked(d.epManifest,{signal:scope.signal});
      scope.signal.throwIfAborted();
      const buf=await loaded.arrayBuffer();
      const isObj=(loaded.manifest?.mediaType||"").includes("text") || /\.obj(?:[?#]|$)/i.test(d.epSrc||"");
      if(isObj) {
        const geo=engine.parseOBJ(new TextDecoder().decode(buf));
        const mesh=new Mesh(geo,new Material({type:options.material,wireframe:options.wireframe}));
        mesh.scale.fill(options.scale);
        return {meshes:[mesh]};
      }
      const model=engine.parseGLB(buf,options);
      scope.cleanup(model.dispose);
      await model.loadTextures(scope.signal);
      for(const part of model.bindings) part.mesh.userData.binding=part;
      return model;
    }
    if(d.epSrc && /\.glb(?:[?#]|$)/i.test(d.epSrc)) {
      const data=await bytes(d.epSrc,scope.signal);
      scope.signal.throwIfAborted();
      const model=engine.parseGLB(data,options);
      scope.cleanup(model.dispose);
      await model.loadTextures(scope.signal);
      for(const part of model.bindings) part.mesh.userData.binding=part;
      return model;
    }
    const builder=engine.scene(d.epShape);
    if(builder && !d.epSrc) {
      const model=await builder(engine,options);
      if(!model?.meshes?.length) throw new Error("Spatial scene has no geometry");
      if(model.dispose) scope.cleanup(()=>model.dispose());
      return model;
    }
    const geo=d.epSrc ? engine.parseOBJ(new TextDecoder().decode(await bytes(d.epSrc,scope.signal))) : engine.geometry(d.epShape)?.(options);
    if(!geo) throw new Error("Unknown geometry "+d.epShape);
    const mesh=new Mesh(geo,new Material({type:options.material,wireframe:options.wireframe}));
    mesh.scale.fill(options.scale);
    return {meshes:[mesh]};
  }

  function setupScene(figure,model) {
    const scene=new Scene();
    scene.setLights(model.lights || engine.lighting(figure.dataset.epLighting));
    scene.depthTest=model.depthTest!==false;
    scene.analyticCurves=!!(model.onDemand || model.interact);
    if(model.movingParts?.length) {
      scene.movingParts=model.movingParts;
      scene.fixedParts=model.meshes.filter(m=>!model.movingParts.includes(m) && model.liveScreen!==m);
      if(model.liveScreen) {
        scene.liveScreen=model.liveScreen;
        scene.fixedParts.push(model.liveScreen);
      }
    }
    if(model.targets) {
      scene.pickRegions=true;
      for(const mesh of model.targets) mesh.userData.region=1;
    }
    model.meshes.forEach((m,i)=>{
      if(figure.dataset.epWireframe==="true") m.material.wireframe=true;
      m.userData.partId??=i;
      scene.add(m);
    });
    return scene;
  }

  function animate(model,preset) {
    if(!preset || preset==="none") return model.onFrame;
    const bounce=preset==="bounce";
    const track=bounce ? new engine.KeyframeTrack([0,.25,.5,.64,.78,1.6],[0,.31,0,.085,0,0]) :
      new engine.KeyframeTrack([0,1,2,3,4],[0,1,0,-1,0]);
    const rest=model.meshes.map(mesh=>[mesh.position.slice(),mesh.rotation.slice(),mesh.scale.slice()]);
    return (t,...args)=>{
      const v=track.sample(t);
      model.meshes.forEach((mesh,i)=>{
        [mesh.position,mesh.rotation,mesh.scale]=rest[i].map(a=>a.slice());
      });
      model.onFrame?.(t,...args);
      for(const mesh of model.meshes) {
        if(preset==="sway") {
          mesh.position=engine.transform(engine.matrix(undefined,[0,0,.18*v]),mesh.position);
          mesh.rotation[2]+=.18*v;
        } else if(preset==="breathe") {
          mesh.scale=mesh.scale.map(n=>n*(1+.055*v));
          mesh.position=mesh.position.map(n=>n*(1+.055*v));
        } else mesh.position[1]+=bounce?v:.115*v;
      }
    };
  }
  function describe(viewport,text,scope) {
    const help=scope.element("span","ep-object3d__help",text);
    viewport.after(help);
    viewport.setAttribute("aria-describedby",scope.identify(help,"ep-model-help"));
    scope.cleanup(()=>{viewport.removeAttribute("aria-describedby");help.remove();});
    return help;
  }
  function ready(figure,viewport,scope,interactive=true) {
    figure.classList.add("is-ready");
    if(interactive) {
      viewport.tabIndex=0;
      viewport.setAttribute("role","group");
    }
    scope.cleanup(()=>{
      figure.classList.remove("is-ready");
      viewport.removeAttribute("tabindex");
      viewport.removeAttribute("aria-keyshortcuts");
      viewport.setAttribute("role","img");
      delete figure.dataset.epBackend;
    });
  }

  function mountViewer(figure,viewport,scope,scene,camera,model,renderer) {
    const d=figure.dataset;
    const interactive=d.epInteractive!=="false";
    const views=json(d.epViews),spots=json(d.epHotspots);
    const pickable=model.bindings || model.targets || spots.some(s=>s.part) || model.meshes.some(m=>m.userData.partName);
    const channel=d.epLink;
    const initial=views[0]||{};
    const canSeparate=d.epExplode==="true" || d.epScrollExplode==="true" || views.some(v=>v.explode>0);
    const inspection=d.epHud==="true";
    const spin=d.epAutoRotate!==undefined ? d.epAutoRotate==="true" : d.epSpin!=="false";
    const autoPlay=d.epAutoPlay!=="false";
    const speed=Number(d.epSpeed??100)/100;
    const rotateFactor=d.epRotateSpeed!==undefined && Number.isFinite(Number(d.epRotateSpeed)) ? Math.max(0, Number(d.epRotateSpeed)) : speed;
    const play=animate(model,d.epAnimate);
    if(d.epAnimate) scene.movingParts=null;
    const hasTime=Boolean(play || spin || model.meshes.some(m=>m.geometry?.dynamic));
    const rest=model.meshes.map(m=>[m.position.slice(),m.material.type,m.material.wireframe]);
    const finishes=["original",...engine.listMaterials().filter(k=>model.bindings || k!==rest[0][1])];
    const reduced=()=>scope.reducedMotion() || low();
    const pointer={x:0,y:0,hovering:false,pulse:0};
    let running=autoPlay && !reduced() && !!(speed || rotateFactor) && hasTime && interactive,follow=null,controls,manual=false;
    let viewIndex=0,spotIndex=-1,finish=0,elapsed=0;
    let amount=0,transition,scroll=.5,scrollDirty=true;
    let tip,heading,detail,guide,pinned,explodeFill,explodeThumb,explodeValEl,viewMarks=[];
    let renderCamera=camera,dirty=true;
    const current=()=>({rx:camera.rotation[0],ry:camera.rotation[1],zoom:camera.zoom,pan:camera.pan.slice(),explode:amount});
    const send=(event,data)=>{if(channel) scope.emit("spatial:"+event,{source:figure,channel,...data});};
    function syncView(view) { send("view",{view}); }
    function changed() {dirty=true;request();}
    function inform(message) {
      if(!message) return;
      if(guide && guide.textContent!==message) guide.textContent=message;
      scope.announce(message);
    }
    function fillTip(title,body,x,y) {
      if(!tip) return;
      if(!title) {tip.hidden=true;return;}
      if(heading.textContent!==title) heading.textContent=title;
      if(detail.textContent!==(body||"")) detail.textContent=body||"";
      tip.hidden=false;
      const w=viewport.clientWidth,h=viewport.clientHeight;
      const tw=tip.offsetWidth,th=tip.offsetHeight;
      const dx=x>w*.55 ? x-tw-18 : x+18;
      const dy=y>h*.65 ? y-th-16 : y+16;
      tip.style.transform="translate("+Math.round(clamp(dx,4,Math.max(4,w-tw-4)))+"px,"+
        Math.round(clamp(dy,4,Math.max(4,h-th-4)))+"px)";
    }
    function explode(value,notify=true) {
      amount=clamp(value,0,1);
      if(model.setExplode) model.setExplode(amount,!renderer.gpu);
      else if(model.meshes.length>1) {
        for(const [i,m] of model.meshes.entries()) {
          const start=rest[i][0],len=Math.hypot(...start);
          const dir=m.userData.explode || (len?start.map(v=>v*.75/len):[0,0,0]);
          m.position=start.map((v,k)=>v+dir[k]*amount);
        }
        scene.movingParts=null;
      }
      figure.style.setProperty("--ep-explode",String(amount));
      const pct = Math.round(amount * 100);
      if (explodeFill) explodeFill.style.inlineSize = pct + "%";
      if (explodeThumb) explodeThumb.style.insetInlineStart = pct + "%";
      if (explodeValEl) explodeValEl.textContent = pct + "%";
      if(notify) send("explode",{value:amount});
    }
    function go(view,notify=true) {
      manual=true;
      controls.autoRotate=false;
      controls.flyTo(view);
      transition=null;
      if(Number.isFinite(view.explode)) {
        const duration=clamp(view.duration??config.transition,0,8);
        if(reduced() || !duration) explode(view.explode,false);
        else transition={elapsed:0,duration,start:amount,end:view.explode};
      }
      if(notify) syncView(view);
      if(view.label) inform(view.label);
      if(Number.isFinite(view.explode)) viewIndex=Math.max(0,views.indexOf(view));
      viewMarks.forEach((b, idx) => b.setAttribute("aria-current", idx === viewIndex ? "true" : "false"));
      changed();
    }
    function separate() {
      const opening=amount<.5;
      const view=views.find(v=>opening?v.explode>=.5:v.explode===0);
      go(view || {label:opening?labels.exploded:labels.assembled,
        explode:opening?1:0,zoom:opening?controls.defaultZoom*.8:controls.defaultZoom,
        ry:opening?camera.rotation[1]+.44:controls.defaultRot[1]});
    }
    function scrub(delta) {
      manual=true;
      transition=null;
      controls.autoRotate=false;
      explode(amount+delta);
      changed();
    }
    function material(index) {
      finish=(index+finishes.length)%finishes.length;
      const key=finishes[finish];
      for(const [i,m] of model.meshes.entries()) {
        m.material.type=finish?key:rest[i][1];
        m.userData.overridePBR=!!finish;
        m.material.wireframe=finish?key==="neon-wire":rest[i][2];
      }
      if(renderer.depthPass) renderer.depthPass.backplate=null;
      inform(finish?labels.materials[key]||key:labels.original);
      changed();
    }
    function toggle() {
      running=!running;
      if(spin || !play) controls.autoRotate=running;
      inform(running?labels.resumeMotion:labels.pauseMotion);
      changed();
    }
    function reset() {
      elapsed=0;
      transition=null;
      controls.autoRotate=spin;
      viewIndex=0;
      pinned=scene.highlight=null;
      explode(initial.explode||0);
      if(finish || model.meshes.some((m,i)=>m.material.wireframe!==rest[i][2])) material(0);
      model.onReset?.();
      inform(labels.resetView);
      syncView(current());
      changed();
    }
    function hoverSpot(event) {
      const box=viewport.getBoundingClientRect();
      const x=(event.clientX-box.left)*viewport.clientWidth/box.width;
      const y=(event.clientY-box.top)*viewport.clientHeight/box.height;
      const w=viewport.clientWidth,h=viewport.clientHeight;
      let hit=null;
      if(pickable) hit=engine.pick(scene,renderCamera,x,y,w,h);
      let item=hit?.part && spots.find(s=>s.part===hit.part);
      let distance=clamp(Math.min(w,h)*.07,22,44);
      for(const spot of spots) {
        if(!spot.pos) continue;
        const projected=engine.project(spot.pos,renderCamera,w,h);
        if(!projected) continue;
        const diff=Math.hypot(projected.x-x,projected.y-y);
        if(diff<distance && (!hit || projected.depth<=hit.depth+.12)) {distance=diff;item=spot;}
      }
      return {x,y,hit,item};
    }
    function inspect(item,hit,x,y) {
      const part=hit?.part || item?.part;
      const title=item?.label||part;
      if(!title) return;
      pinned={item,part,title,x,y};
      scene.highlight=hit?.id??model.meshes.find(m=>m.userData.partName===part)?.userData.partId;
      fillTip(title,item?.detail,x,y);
      const index=spots.indexOf(item);
      if(index>=0) spotIndex=index;
      scope.emit("spatial:hotspot",{source:figure,channel,index,hotspot:item,hit});
      if(item && ["rx","ry","zoom","explode"].some(k=>Number.isFinite(item[k]))) go(item);
      scope.announce([title,item?.detail].filter(Boolean).join(" "));
      changed();
    }
    function activate(e) {
      pointer.pulse=1;
      const {item,hit,x,y}=e?hoverSpot(e):{};
      if(model.targets && !model.targets.includes(hit?.mesh) && e) return;
      if(item || hit?.part) inspect(item,hit,x,y);
      if(model.onActivate) model.onActivate(controls,reduced(),hit);
      else if(canSeparate && item?.explode==null) separate();
      else if(!item && views.length) go(views[viewIndex=(viewIndex+1)%views.length]);
      else if(!item && hasTime) toggle();
      changed();
    }
    const shadingModes = ["material", "solid", "wireframe", "normals", "xray"];
    const shadingLabels = {
      material: "PBR", solid: "Solid", wireframe: "Wire", normals: "Normals", xray: "X-Ray"
    };
    let shadingIndex = Math.max(0, shadingModes.indexOf(d.epShading || (d.epWireframe === "true" ? "wireframe" : "material")));
    let shadingBtn, gizmoAxes, clipBtn;
    function applyShading(index, announceChange = true) {
      shadingIndex = ((index % shadingModes.length) + shadingModes.length) % shadingModes.length;
      const mode = shadingModes[shadingIndex];
      figure.dataset.epShading = mode;
      for (const [i, m] of model.meshes.entries()) {
        m.material.wireframe = mode === "wireframe" ? true : (finish ? finishes[finish] === "neon-wire" : rest[i][2]);
        m.userData.shadingOverride = (mode === "solid" || mode === "normals" || mode === "xray") ? mode : null;
      }
      if (shadingBtn) shadingBtn.textContent = shadingLabels[mode];
      if (renderer.depthPass) renderer.depthPass.backplate = null;
      if (announceChange) inform(shadingLabels[mode]);
      changed();
    }
    if (shadingIndex > 0) applyShading(shadingIndex, false);

    function snapAxis(axis) {
      const presets = {
        front: { label: "Front (Z)", rx: 0, ry: 0 },
        right: { label: "Right (X)", rx: 0, ry: -Math.PI / 2 },
        top: { label: "Top (Y)", rx: -Math.PI / 2 + 0.02, ry: 0 }
      };
      if (presets[axis]) go(presets[axis]);
    }
    function syncGizmo() {
      if (!gizmoAxes) return;
      const [rx, ry] = renderCamera.rotation;
      const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
      const pts = [
        { el: gizmoAxes.x, stem: gizmoAxes.sx, v: [cy, sx * sy, cx * sy] },
        { el: gizmoAxes.y, stem: gizmoAxes.sy, v: [0, cx, -sx] },
        { el: gizmoAxes.z, stem: gizmoAxes.sz, v: [-sy, sx * cy, cx * cy] }
      ];
      for (const { el, stem, v } of pts) {
        const px = v[0] * 19, py = -v[1] * 19;
        const depthScale = v[2] < -0.15 ? 0.84 : 1;
        el.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) scale(${depthScale})`;
        el.style.opacity = v[2] < -0.15 ? "0.42" : "1";
        el.style.zIndex = v[2] >= 0 ? "3" : "1";
        if (stem) {
          const len = Math.hypot(px, py);
          const ang = Math.atan2(py, px) * 180 / Math.PI;
          stem.style.inlineSize = Math.max(0, len - 7).toFixed(1) + "px";
          stem.style.transform = `rotate(${ang.toFixed(1)}deg)`;
          stem.style.opacity = v[2] < -0.15 ? "0.28" : "0.75";
        }
      }
    }

    function key(e) {
      const k=e.key.toLowerCase();
      if(k==="[" || k==="]") {
        if(!canSeparate) return false;
        scrub(k==="]"?.1:-.1);
        inform(labels.exploded+" "+Math.round(100*amount)+"%");
      } else if(e.repeat) return false;
      else if(k==="enter") activate();
      else if(k===" " && hasTime) toggle();
      else if(k==="1") snapAxis("front");
      else if(k==="3") snapAxis("right");
      else if(k==="7") snapAxis("top");
      else if(k==="0") reset();
      else if(k==="z") applyShading(shadingIndex + 1);
      else if(k==="e" && canSeparate) separate();
      else if(k==="v" && views.length) go(views[viewIndex=(viewIndex+1)%views.length]);
      else if(k==="h" && spots.length) inspect(spots[spotIndex=(spotIndex+1)%spots.length],null,0,0);
      else if(k==="m" && inspection) material(finish+1);
      else if(k==="w") applyShading(shadingModes[shadingIndex] === "wireframe" ? 0 : shadingModes.indexOf("wireframe"));
      else if(k==="escape") {
        pinned=scene.highlight=follow=null;
        fillTip(null);
        if(guide) guide.textContent=hint;
      } else return false;
      return true;
    }

    const hint=d.epHint || [canSeparate?labels.part:views.length?labels.tapView:hasTime?labels.tap:labels.dragToOrbit,
      canSeparate?labels.sweep:inspection?labels.looks:labels.zoom].join(" / ");
    const scrollMode=d.epScroll3d==="true" || d.epScrollExplode==="true";
    function draw(now,dt) {
      if(renderer.lost) return;
      const passive=reduced();
      if(scrollDirty && scrollMode && !manual && !passive) {
        const box=viewport.getBoundingClientRect();
        scroll=clamp((innerHeight-box.top)/(innerHeight+box.height),0,1);
        if(d.epScrollExplode==="true") explode(Math.sin(Math.PI*scroll),false);
        scrollDirty=false;
      }
      if(transition) {
        const t=passive?1:clamp((transition.elapsed+=dt)/transition.duration,0,1);
        explode(transition.start+ease(t)*(transition.end-transition.start),false);
        if(t===1) transition=null;
      }
      const auto=controls.autoRotate;
      controls.autoRotate=running && auto && !follow;
      controls.update(dt);
      controls.autoRotate=auto;
      const tracking=follow && !controls.active && !passive;
      const target=tracking ? follow : {x:0,y:0};
      const response=passive?1:1-Math.exp(-Math.max(dt,1/120)*20);
      pointer.x+=(target.x-pointer.x)*response;
      pointer.y+=(target.y-pointer.y)*response;
      pointer.hovering=!!tracking;
      pointer.pulse=passive?0:Math.max(0,pointer.pulse-dt*1.4);
      const step=running && !controls.active ? dt*speed : 0;
      elapsed+=step;
      if(play && (step || dirty || pointer.hovering || pointer.pulse || !model.bindings)) play(elapsed,step,controls,pointer,!renderer.gpu);
      const phase=d.epScroll3d==="true" && !manual && !passive ? scroll-.5 : 0;
      const tilt=config.follow;
      renderCamera={...camera,rotation:[camera.rotation[0]+phase*.48+pointer.y*tilt,
        camera.rotation[1]+phase*Math.PI*1.35+pointer.x*tilt,camera.rotation[2]]};
      if(follow && !controls.active && !pinned && (dirty || running || Math.abs(pointer.x-target.x)+Math.abs(pointer.y-target.y)>.002)) {
        const {item,hit,x,y}=hoverSpot(follow);
        const label=item?.label||hit?.part;
        if(!pinned) {
          scene.highlight=hit?.id;
          fillTip(label,item?.detail,x,y);
        }
      }
      dirty=false;
      syncGizmo();
      renderer.interacting=controls.active || controls.moving;
      renderer.render(scene,renderCamera,elapsed);
      if(controls.moving || transition || Math.abs(pointer.x-target.x)+Math.abs(pointer.y-target.y)>.002 || pointer.pulse>0) return 0;
      if(running && speed && !controls.active && (play || (auto && !follow) || model.meshes.some(m=>m.geometry?.dynamic))) {
        const rate=Math.min(config.frameRate,model.idleFps||Infinity,renderer.qualityTier==="Eco"?15:Infinity);
        return Math.max(0,1000/rate-(performance.now()-now)-8);
      }
    }
    const request=scope.animation(viewport,draw);
    controls=new engine.OrbitControls(interactive?viewport:scope.element("div"),camera,{
      ...config,duration:config.transition,autoRotate:spin,autoSpeed:config.orbitSpeed*rotateFactor,
      invalidate:request,onChange:changed,tap:activate,key,reset,
      scrub:canSeparate?scrub:undefined,
      hold:canSeparate || inspection ? ()=>{
        if(canSeparate) {inform(labels.sweep);return "scrub";}
        material(finish+1);
      } : undefined,
      start() {
        pinned=follow=scene.highlight=null;
        fillTip(null);
        transition=null;
        camera.rotation=renderCamera.rotation.slice();
        pointer.x=pointer.y=0;
        manual=true;
      },
      end(mode) {
        if(controls.moved) {
          syncView(current());
          if(mode==="scrub") inform(labels.exploded+" "+Math.round(100*amount)+"%");
        }
      }
    });
    scope.cleanup(()=>controls.dispose());
    if(interactive) {
      describe(viewport,[model.description,hint,labels.keys,canSeparate&&labels.inspect,views.length&&labels.cycle,
        spots.length&&labels.hotspot,inspection&&labels.finish,d.epBehavior==="foley"&&labels.foley].filter(Boolean).join(" "),scope);
      tip=scope.element("span","ep-object3d__probe");
      heading=scope.element("strong");detail=scope.element("span");
      tip.append(heading,detail);
      tip.setAttribute("aria-hidden","true");
      tip.hidden=true;
      viewport.append(tip);
      const showGizmo = d.epGizmo === "true" || inspection;
      const gizmo = showGizmo ? scope.element("div", "ep-object3d__gizmo") : null;
      if (gizmo) {
        gizmo.setAttribute("role", "group");
        gizmo.setAttribute("aria-label", "Viewport orientation compass");
        const pivot = scope.element("button", "ep-object3d__pivot");
        pivot.type = "button";
        pivot.title = labels.resetView + " (0)";
        pivot.setAttribute("aria-label", labels.resetView);
        scope.listen(pivot, "pointerdown", e => e.stopPropagation());
        scope.listen(pivot, "click", e => { e.stopPropagation(); reset(); });
        gizmo.append(pivot);
        const mkAxis = (axis, text, cls) => {
          const stem = scope.element("span", "ep-object3d__stem ep-object3d__stem--" + cls);
          stem.setAttribute("aria-hidden", "true");
          const b = scope.element("button", "ep-object3d__axis ep-object3d__axis--" + cls, text);
          b.type = "button";
          b.title = axis;
          scope.listen(b, "pointerdown", e => e.stopPropagation());
          scope.listen(b, "click", e => { e.stopPropagation(); snapAxis(axis); });
          gizmo.append(stem, b);
          return [b, stem];
        };
        const [bx, sx] = mkAxis("right", "X", "x");
        const [by, sy] = mkAxis("top", "Y", "y");
        const [bz, sz] = mkAxis("front", "Z", "z");
        gizmoAxes = { x: bx, y: by, z: bz, sx, sy, sz };
        viewport.append(gizmo);
        syncGizmo();
      }
      // Clean frameless studio rail BELOW the 3D stage (zero buttons stacked over the 3D model!)
      const studioRail = (inspection || canSeparate || views.length > 1) ? scope.element("div", "ep-object3d__rail") : null;
      if (studioRail) {
        studioRail.setAttribute("role", "toolbar");
        studioRail.setAttribute("aria-label", "3D viewport controls");
        const leftGroup = scope.element("div", "ep-object3d__rail-left");
        shadingBtn = scope.element("button", "ep-object3d__lens", shadingLabels[shadingModes[shadingIndex]]);
        shadingBtn.type = "button";
        shadingBtn.title = "Shading mode (Z)";
        scope.listen(shadingBtn, "click", () => applyShading(shadingIndex + 1));
        leftGroup.append(shadingBtn);
        if (Array.isArray(model.clips) && model.clips.length > 1) {
          let clipIdx = Math.max(0, model.clips.indexOf(model.clip));
          clipBtn = scope.element("button", "ep-object3d__lens", String(model.clips[clipIdx]));
          clipBtn.type = "button";
          clipBtn.title = "Animation clip";
          scope.listen(clipBtn, "click", () => {
            clipIdx = (clipIdx + 1) % model.clips.length;
            model.selectClip(model.clips[clipIdx], !renderer.gpu);
            clipBtn.textContent = String(model.clips[clipIdx]);
            changed();
          });
          leftGroup.append(clipBtn);
        }
        studioRail.append(leftGroup);

        if (canSeparate) {
          const scrubBox = scope.element("div", "ep-object3d__scrub-wrap");
          const scrubTrack = scope.element("div", "ep-object3d__scrub");
          scrubTrack.setAttribute("role", "slider");
          scrubTrack.setAttribute("aria-label", labels.exploded);
          scrubTrack.setAttribute("aria-valuemin", "0");
          scrubTrack.setAttribute("aria-valuemax", "100");
          scrubTrack.setAttribute("aria-valuenow", String(Math.round(amount * 100)));
          scrubTrack.tabIndex = 0;
          explodeFill = scope.element("span", "ep-object3d__scrub-fill");
          explodeThumb = scope.element("span", "ep-object3d__scrub-thumb");
          scrubTrack.append(explodeFill, explodeThumb);
          explodeValEl = scope.element("span", "ep-object3d__scrub-val", Math.round(amount * 100) + "%");
          const applyPointer = (e) => {
            const box = scrubTrack.getBoundingClientRect();
            if (!box.width) return;
            const next = clamp((e.clientX - box.left) / box.width, 0, 1);
            manual = true; transition = null; controls.autoRotate = false;
            explode(next);
            scrubTrack.setAttribute("aria-valuenow", String(Math.round(next * 100)));
            changed();
          };
          let scrubbing = false;
          scope.listen(scrubTrack, "pointerdown", (e) => { scrubbing = true; scrubTrack.setPointerCapture?.(e.pointerId); applyPointer(e); });
          scope.listen(scrubTrack, "pointermove", (e) => { if (scrubbing) applyPointer(e); });
          scope.listen(scrubTrack, "pointerup", () => { scrubbing = false; });
          scope.listen(scrubTrack, "keydown", (e) => {
            if (e.key === "ArrowRight") { e.preventDefault(); scrub(0.1); }
            else if (e.key === "ArrowLeft") { e.preventDefault(); scrub(-0.1); }
          });
          scrubBox.append(scrubTrack, explodeValEl);
          studioRail.append(scrubBox);
        }

        const rightGroup = scope.element("div", "ep-object3d__rail-right");
        if (views.length > 1) {
          viewMarks = views.map((v, idx) => {
            const b = scope.element("button", "ep-object3d__view-mark", v.label || String(idx + 1));
            b.type = "button";
            b.setAttribute("aria-current", idx === 0 ? "true" : "false");
            scope.listen(b, "click", () => { viewIndex = idx; go(v); });
            rightGroup.append(b);
            return b;
          });
        }
        const resetIcon = scope.element("button", "ep-object3d__reset-icon", "↺");
        resetIcon.type = "button";
        resetIcon.title = labels.resetView + " (0)";
        resetIcon.setAttribute("aria-label", labels.resetView);
        scope.listen(resetIcon, "click", reset);
        rightGroup.append(resetIcon);
        studioRail.append(rightGroup);

        viewport.insertAdjacentElement("afterend", studioRail);
      }
      scope.cleanup(()=>{tip.remove();gizmo?.remove();studioRail?.remove();figure.style.removeProperty("--ep-explode");});
      viewport.setAttribute("aria-keyshortcuts",["ArrowLeft ArrowRight ArrowUp ArrowDown Home Enter",
        hasTime&&"Space",canSeparate&&"E",inspection&&"M W",views.length&&"V",spots.length&&"H"].filter(Boolean).join(" "));
      scope.listen(viewport,"pointermove",e=>{
        if(e.pointerType==="touch" || controls.active || !e.isPrimary) return;
        const r=viewport.getBoundingClientRect();
        const x=(e.clientX-r.left)/r.width*2-1,y=(e.clientY-r.top)/r.height*2-1;
        if(pinned && Math.hypot(e.offsetX-pinned.x,e.offsetY-pinned.y)>10) pinned=null;
        follow={x,y,clientX:e.clientX,clientY:e.clientY};
        changed();
      },{passive:true});
      const leave=()=>{
        follow=pinned=scene.highlight=null;
        if(guide) guide.textContent=hint;
        fillTip(null);
        changed();
      };
      for(const name of ["pointerleave","pointercancel","blur"]) scope.listen(viewport,name,leave);
      scope.listen(viewport,"contextmenu",e=>{if(controls.active) e.preventDefault();});
    }
    if(channel) {
      scope.on("spatial:view",msg=>{if(msg.channel===channel && msg.source!==figure) go(msg.view,false);});
      scope.on("spatial:explode",msg=>{
        if(msg.channel===channel && msg.source!==figure) {transition=null;explode(msg.value,false);changed();}
      });
      const chapterKey="media:chapter:"+channel;
      const cue=message=>{
        const target=views[message?.index];
        if(target && !controls.active) go(target,false);
      };
      scope.on("state:"+chapterKey,({value})=>cue(value));
      // A deep link or a seek can precede lazy geometry, textures and GPU setup.
      const pending=scope.getState(chapterKey);
      if(pending?.index>0) cue(pending);
    }
    if(scrollMode) scope.listen(window,"scroll",()=>{scrollDirty=true;request();},{passive:true});
    const preferences=()=>{
      running=autoPlay && !reduced() && !!(speed || rotateFactor) && hasTime && interactive;
      if(!running) controls.stop();
      changed();
    };
    scope.listen(window,"ep:loading-mode",preferences);
    scope.listen(window.matchMedia("(prefers-reduced-motion: reduce)"),"change",preferences);
    scope.on("state:theme",()=>{renderer.theme=null;changed();});
    if(initial.explode) explode(initial.explode,false);
    const handle={scene,model,renderer,camera,controls,request:changed,go,
      get view(){return current();},get playing(){return running;},
      seek(time){if(Number.isFinite(time)){elapsed=time;changed();}},
      pause(){if(running) toggle();},play(){if(!running) toggle();},
      explode:amount=>{transition=null;explode(amount);changed();}};
    handles.set(figure,handle);
    scope.cleanup(()=>handles.delete(figure));
    request();
    return handle;
  }

  const handles=new WeakMap();
  engine.getViewer=figure=>handles.get(figure);
  async function start(figure,viewport,scope,recover,canvasOnly=false) {
    const d=figure.dataset;
    const model=await buildModel(figure,scope);
    if(scope.signal.aborted) return;
    const scene=setupScene(figure,model);
    const view=json(d.epViews)[0]||{};
    const camera=new PerspectiveCamera({
      distance:Number(d.epDistance??(model.bindings?4.15:4.25)),fov:Number(d.epFov??model.cameraHint?.fov??54),
      zoom:Number(d.epZoom??view.zoom??1.04),pan:view.pan,
      rotation:[view.rx??-.24,view.ry??.46,0]
    });
    if(d.epRenderer==="three" && (d.epThreeModule || window.THREE)) {
      try {
        const threeMod = window.THREE || await import(d.epThreeModule);
        if (scope.signal.aborted) return;
        const attachExternalAdapter = threeMod?.mountEdgePressViewer || window.EdgePressThreeAdapter;
        if (typeof attachExternalAdapter === "function") {
          d.epBackend = "three";
          const cleanup = await attachExternalAdapter({ figure, viewport, src: d.epSrc, manifest: d.epManifest, scope, views: json(d.epViews), hotspots: json(d.epHotspots), labels });
          if (typeof cleanup === "function") scope.cleanup(cleanup);
          ready(figure, viewport, scope, d.epInteractive !== "false");
          scope.emit("spatial:ready", { figure, backend: "three" });
          return;
        }
      } catch (err) {
        scope.emit("spatial:renderer-fallback", { figure, error: err });
      }
    }
    if(d.epRenderer==="layers") {
      const {mount}=await import(config.layers);
      if(scope.signal.aborted) return;
      return mount(figure,viewport,model.meshes,camera,scope);
    }
    let canvas=viewport.querySelector("canvas");
    const replaceCanvas=()=>{
      const next=canvas.cloneNode(false);
      canvas.replaceWith(next);
      canvas=next;
    };
    const gpu=!canvasOnly && d.epRenderer!=="canvas" && config.gpu && scene.depthTest &&
      !model.interact && scene.children.every(m=>m.geometry?.faces.length && !m.material.shade &&
        !m.userData.frontTexture && !m.userData.topTexture && !m.material.type.startsWith("custom:"));
    let renderer;
    if(gpu) {
      try {
        await import(config.gpu);
        if(scope.signal.aborted) return;
        renderer=new engine.WebGLRenderer(canvas,{
          maxPixels:config.maxPixels,invalidate:()=>handles.get(figure)?.request(),restoreFailed:recover
        });
      } catch(error) {
        if(scope.signal.aborted) return;
        replaceCanvas();
        scope.emit("spatial:renderer-fallback",{figure,error});
      }
    }
    renderer??=new SoftwareRenderer(canvas,{groundShadow:false});
    scope.cleanup(()=>renderer.dispose());
    if(!renderer.gpu && !renderer.ctx) {
      const {mount}=await import(config.layers);
      if(scope.signal.aborted) return;
      return mount(figure,viewport,model.meshes,camera,scope);
    }
    if(renderer.gpu) scope.cleanup(replaceCanvas);
    d.epBackend=renderer.gpu?"webgl2":"canvas";
    if(model.interact) {
      const cleanup=model.interact({viewport,scene,camera,renderer,reduced:engine.reduced,scope});
      scope.cleanup(cleanup);
      describe(viewport,labels.wave,scope);
    } else mountViewer(figure,viewport,scope,scene,camera,model,renderer);
    ready(figure,viewport,scope,d.epInteractive!=="false");
    scope.emit("spatial:ready",{figure,model,scene,camera,renderer});
  }
  runtime.register("object3d","[data-ep-object3d]",(figure,scope)=>{
    const viewport=figure.querySelector(".ep-object3d__viewport");
    if(!viewport || (figure.dataset.epRenderer==="layers" && figure.dataset.epPoster)) return;
    let task,manual,visible=false;
    const instruction=scope.element("span","ep-object3d__guide");
    viewport.after(instruction);
    scope.cleanup(()=>{instruction.remove();figure.removeAttribute("aria-busy");});
    const prompt=error=>{
      viewport.tabIndex=0;
      viewport.setAttribute("role","group");
      viewport.setAttribute("aria-describedby",scope.identify(instruction,"ep-scene-load"));
      instruction.textContent=error?labels.error:labels.load;
      instruction.hidden=false;
    };
    async function load(force=false,canvasOnly=false) {
      if(task || scope.signal.aborted || (!force && !visible)) return;
      if(!force && low()) { prompt(); return; }
      const local=task=scope.child();
      manual=force;
      figure.setAttribute("aria-busy","true");
      delete figure.dataset.epModelError;
      instruction.hidden=true;
      viewport.removeAttribute("aria-describedby");
      try {
        await start(figure,viewport,local,()=>{
          if(local.signal.aborted) return;
          local.dispose();
          task=null;
          void load(true,true);
        },canvasOnly);
      } catch(error) {
        if(local.signal.aborted) return;
        local.dispose();
        task=null;
        figure.dataset.epModelError="true";
        prompt(error);
        scope.announce(labels.error);
        figure.dispatchEvent(new CustomEvent("edgepress:model-error",{bubbles:true,detail:error}));
      } finally {
        if(!task || task===local) figure.removeAttribute("aria-busy");
      }
    }
    scope.visibility(viewport,next=>{visible=next;if(next) void load();});
    scope.listen(window,"ep:loading-mode",()=>{
      if(low() && !manual && task && figure.hasAttribute("aria-busy")) {
        task.dispose();
        task=null;
        figure.removeAttribute("aria-busy");
        prompt();
      }
      if(!low()) void load();
    });
    scope.listen(viewport,"click",()=>{if(!task) void load(true);});
    scope.listen(viewport,"keydown",e=>{
      if(!task && (e.key==="Enter" || e.key===" ")) {e.preventDefault();void load(true);}
    });
  });

  if(engine.OrbitControls) engine.mount=(target,setup)=>{
    const el=typeof target==="string"?document.querySelector(target):target;
    if(!el || typeof setup!=="function") throw new TypeError("Expected a spatial surface and setup function");
    let handle;
    runtime.mount(el,"spatial-program",(_,scope)=>{
      let canvas=el.querySelector("canvas");
      if(!canvas) {canvas=scope.element("canvas","ep-object3d__canvas");el.append(canvas);scope.cleanup(()=>canvas.remove());}
      const renderer=new SoftwareRenderer(canvas);
      const scene=new Scene(),camera=new PerspectiveCamera(),hooks=new Set();
      let elapsed=0;
      const controls=new engine.OrbitControls(el,camera,{...config,onChange:()=>request(),invalidate:()=>request()});
      scope.cleanup(()=>{renderer.dispose();controls.dispose();hooks.clear();});
      const request=scope.animation(el,(now,dt)=>{
        controls.update(dt);
        if(!engine.reduced()) elapsed+=dt;
        for(const hook of hooks) hook(elapsed,engine.reduced()?0:dt);
        renderer.render(scene,camera,elapsed);
        if(controls.moving) return 0;
        if(!engine.reduced() && (controls.autoRotate || hooks.size)) return Math.max(0,1000/config.frameRate-8);
      });
      handle={scene,camera,renderer,controls,canvas,element:el,EP3D:engine,scope,request,
        onFrame(fn){hooks.add(fn);request();return ()=>hooks.delete(fn);},dispose:scope.dispose};
      scope.listen(window,"ep:loading-mode",request);
      scope.listen(window.matchMedia("(prefers-reduced-motion: reduce)"),"change",request);
      return setup(handle);
    });
    return handle;
  };
  window.dispatchEvent(new CustomEvent("edgepress:3d-ready",{detail:engine}));
})();
