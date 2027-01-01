(()=>{
  const api=window.EdgePress,config=api.config("spatial");
  const reduced=()=>api.reducedMotion() || document.documentElement.dataset.epDataSaver==="low";
  function track(host,scope,draw) {
    let event;
    function paint() {
      if(!event || reduced()) {draw(0,0,false);return;}
      const r=host.getBoundingClientRect();
      if(r.width && r.height) draw((event.clientX-r.left)/r.width-.5,(event.clientY-r.top)/r.height-.5,true);
    }
    function clear() {event=null;draw(0,0,false);}
    scope.listen(host,"pointermove",e=>{
      if(e.pointerType==="touch" || e.buttons || reduced()) return;
      event=e;
      scope.frame(paint);
    },{passive:true});
    scope.listen(host,"pointerleave",clear);
    scope.listen(window,"ep:loading-mode",clear);
    scope.listen(window.matchMedia("(prefers-reduced-motion: reduce)"),"change",clear);
    scope.cleanup(clear);
  }
  api.register("spatial-tilt","[data-ep-tilt]",(el,scope)=>{
    const mode=el.dataset.epTilt;
    if(!mode || mode==="none") return;
    const distance=config.tiltMax*(mode==="strong"?1.35:mode==="subtle"?.55:1);
    track(el,scope,(x,y,active)=>{
      el.classList.toggle("is-tilting",active);
      el.style.setProperty("--ep-float-x",x*distance*.7+"px");
      el.style.setProperty("--ep-float-y",y*distance*.6+"px");
      if(config.glare) {
        el.style.setProperty("--ep-glare-x",(x+.5)*100+"%");
        el.style.setProperty("--ep-glare-y",(y+.5)*100+"%");
        el.style.setProperty("--ep-glare-opacity",active?"1":"0");
      }
    });
  });
  api.register("spatial-stage","[data-ep-scene]",(el,scope)=>{
    if(el.dataset.epInteractive==="false") return;
    const horizon=el.querySelector(":scope > .ep-horizon");
    const layers=[...el.querySelectorAll("[data-ep-layer3d]")].filter(node=>node.closest("[data-ep-scene]")===el &&
      !node.querySelector("[data-ep-object3d]") && node.dataset.epParallax!=="none");
    if(!horizon && !layers.length) return;
    track(el,scope,(x,y,active)=>{
      if(horizon) {
        horizon.style.setProperty("--look-x",x);
        horizon.style.setProperty("--look-y",y);
      }
      for(const layer of layers) {
        const z=Number(layer.dataset.epZ??24);
        const scale=config.depthScale*Math.min(96,Math.max(-96,z))/3;
        layer.style.setProperty("--ep-parallax-x",(x*scale).toFixed(2)+"px");
        layer.style.setProperty("--ep-parallax-y",(y*scale).toFixed(2)+"px");
      }
      el.classList.toggle("is-tracking",active);
    });
  });
  if(config.layers) api.register("illustration",'[data-ep-renderer="layers"][data-ep-poster]',async(figure,scope)=>{
    const {mount}=await import(config.layers);
    if(scope.signal.aborted) return;
    return mount(figure,figure.querySelector(".ep-object3d__viewport"),null,null,scope);
  });
})();
