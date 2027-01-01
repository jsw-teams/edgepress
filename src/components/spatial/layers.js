// No canvas or GPU context is needed for the illustrated view.
export function mount(figure,viewport,meshes,camera,scope) {
  const reduced=()=>scope.reducedMotion() || document.documentElement.dataset.epDataSaver==="low";
  const active=figure.dataset.epInteractive!=="false";
  const generatedUrls=new Set();
  const {epPoster,epForeground}=figure.dataset;
  const stack=viewport.querySelector(".ep-planes") || document.createElement("div");
  stack.className="ep-planes";
  stack.setAttribute("aria-hidden","true");
  const planes=[];
  function plane(src,depth,generated=false) {
    const img=stack.children[planes.length] || new Image();
    img.alt="";
    img.draggable=false;
    if(generated) {
      generatedUrls.add(src);
      const done=()=>{URL.revokeObjectURL(src);generatedUrls.delete(src);};
      scope.listen(img,"load",done,{once:true}); scope.listen(img,"error",done,{once:true});
    }
    if(!img.parentNode) {img.src=src;stack.append(img);}
    planes.push({img,depth});
  }
  if(epPoster) {
    plane(epPoster,-.3);
    if(epForeground) plane(epForeground,.45);
  } else if(meshes?.length) {
    // Project once. Keep painter order within each sheet, with bounded output.
    const pieces=projectSheets(meshes,camera);
    pieces.forEach((paths,i)=>{
      if(!paths.length) return;
      const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="-180 -180 360 360">'+paths.join("")+'</svg>';
      plane(URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"})),i*.25-.5,true);
    });
  }
  if(!planes.length) return;
  const base=planes[0].img;
  const error=()=>{figure.classList.remove("is-ready");figure.dataset.epModelError="true";};
  scope.listen(base,"error",error);
  if(!stack.parentNode) viewport.append(stack);
  figure.classList.add("is-ready");
  figure.dataset.epBackend="layers";
  if(base.complete && !base.naturalWidth) error();
  scope.cleanup(()=>{
    for(const url of generatedUrls) URL.revokeObjectURL(url);
    if(!epPoster) stack.remove();
    figure.classList.remove("is-ready");
    delete figure.dataset.epBackend;
    viewport.setAttribute("role","img");
    viewport.removeAttribute("tabindex");
    stack.style.removeProperty("transform");
    for(const {img} of planes) img.style.removeProperty("transform");
  });
  if(!active) return;
  viewport.tabIndex=0;
  viewport.setAttribute("role","group");
  let x=0,y=0,drag;
  function draw() {
    stack.style.transform="translate("+x*2+"%,"+y+"%) skewY("+x*3+"deg) scaleX("+(1-.068*x*x)+")";
    for(const {img,depth} of planes)
      img.style.transform="translate("+x*depth*3.2+"%,"+y*depth*2.4+"%)";
  }
  function update(a,b) {
    x=Math.max(-1,Math.min(1,a));
    y=Math.max(-1,Math.min(1,b));
    scope.frame(draw);
  }
  const target=figure.closest(".ep-spatial-hero") || viewport;
  scope.listen(target,"pointermove",e=>{
    if(drag && e.pointerId===drag.id) {
      update(drag.x+(e.clientX-drag.px)/135,drag.y+(e.clientY-drag.py)/150);
    } else if(!reduced() && e.pointerType!=="touch") {
      const r=target.getBoundingClientRect();
      update(2*(e.clientX-r.left)/r.width-1,2*(e.clientY-r.top)/r.height-1);
    }
  },{passive:true});
  scope.listen(target,"pointerleave",()=>{if(!drag) update(0,0);});
  scope.listen(viewport,"pointerdown",e=>{
    if(!e.isPrimary || e.button!==0) return;
    drag={id:e.pointerId,x,y,px:e.clientX,py:e.clientY};
    viewport.setPointerCapture(e.pointerId);
  });
  for(const type of ["lostpointercapture","pointercancel","pointerup"]) scope.listen(viewport,type,()=>{drag=null;});
  scope.listen(window,"ep:loading-mode",()=>update(0,0));
  scope.listen(window.matchMedia("(prefers-reduced-motion: reduce)"),"change",()=>update(0,0));
  scope.listen(viewport,"dblclick",()=>update(0,0));
  scope.listen(viewport,"keydown",e=>{
    if(e.key==="Home") update(0,0);
    else if(e.key==="ArrowLeft") update(x-.25,y);
    else if(e.key==="ArrowRight") update(x+.25,y);
    else if(e.key==="ArrowDown") update(x,y+.25);
    else if(e.key==="ArrowUp") update(x,y-.25);
    else return;
    e.preventDefault();
  });
}

function projectSheets(meshes,camera) {
  const faces=[];
  function rotate([x,y,z],[a,b,c]) {
    [x,z]=[x*Math.cos(b)+z*Math.sin(b),z*Math.cos(b)-x*Math.sin(b)];
    [y,z]=[y*Math.cos(a)-z*Math.sin(a),z*Math.cos(a)+y*Math.sin(a)];
    return [x*Math.cos(c)-y*Math.sin(c),y*Math.cos(c)+x*Math.sin(c),z];
  }
  for(const mesh of meshes) {
    if(!mesh.visible || !mesh.geometry?.vertices) continue;
    const points=mesh.geometry.vertices.map(v=>{
      const m=rotate(v.map((n,k)=>n*mesh.scale[k]),mesh.rotation);
      const [x,y,z]=rotate(m.map((n,k)=>n+mesh.position[k]),camera.rotation);
      const q=180*camera.zoom/Math.tan(camera.fov*Math.PI/360)/Math.max(.1,camera.distance-z);
      return [Math.round(x*q),Math.round(-y*q),z];
    });
    for(const f of mesh.geometry.faces) {
      const [a,b,c]=f.map(i=>points[i]);
      if(!a || !b || !c) continue;
      const area=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
      if(!area) continue;
      faces.push({a,b,c,z:(a[2]+b[2]+c[2])/3,area:Math.abs(area),rgb:mesh.material.color || [47,134,138]});
    }
  }
  const sheets=[[],[],[],[],[]];
  if(!faces.length) return sheets;
  if(faces.length>12000) {faces.sort((a,b)=>b.area-a.area);faces.length=12000;}
  faces.sort((a,b)=>a.z-b.z);
  const start=faces[0].z,range=faces.at(-1).z-start || 1;
  for(const {a,b,c,z,rgb} of faces) {
    const t=(z-start)/range;
    const color=Array.from(rgb).slice(0,3).map(n=>Math.min(255,Math.max(0,Math.round(Number(n)*(.62+.54*t))||0))).join(",");
    sheets[Math.round(t*4)].push('<path fill="rgb('+color+')" d="M'+a[0]+' '+a[1]+'L'+b[0]+' '+b[1]+' '+c[0]+' '+c[1]+'Z"/>');
  }
  return sheets;
}
