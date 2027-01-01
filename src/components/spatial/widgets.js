(()=>{
  const api=window.EdgePress,labels=api.config("spatial").labels;
  api.register("spatial-deck","[data-ep-carousel3d],[data-ep-cube3d],[data-ep-flipcard]",(root,scope)=>{
    const viewport=root.querySelector(":scope > :is(.ep-flipcard__inner,.ep-cube3d__stage,.ep-carousel3d__viewport)");
    if(!viewport) return;
    const flip=root.hasAttribute("data-ep-flipcard");
    const items=[...(flip?viewport:viewport.firstElementChild).children];
    if(items.length<2) return;
    let index=0,start,delta=0;
    const note=scope.element("span","ep-deck-guide");
    viewport.after(note);
    viewport.setAttribute("aria-describedby",scope.identify(note,"ep-deck"));
    viewport.tabIndex=0;
    root.dataset.epEnhanced="true";
    function show(value,announce=true) {
      index=(value+items.length)%items.length;
      for(const [i,item] of items.entries()) {
        let offset=(i-index+items.length)%items.length;
        if(offset>items.length/2) offset-=items.length;
        item.dataset.epActive=String(i===index);
        item.inert=i!==index;
        item.style.setProperty("--step",offset);
        item.style.setProperty("--away",Math.abs(offset));
      }
      if(flip) root.dataset.epFlipped=String(!!index);
      const position=flip ? (index?labels.back:labels.front) : (index+1)+" / "+items.length;
      note.textContent=position+" — "+labels.deck;
      if(announce) scope.announce(position+" "+(items[index].querySelector("h2,h3,h4")?.textContent||""));
    }
    scope.listen(viewport,"keydown",e=>{
      if(e.target!==viewport || e.ctrlKey || e.metaKey || e.altKey) return;
      const command={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:items.length-1,Enter:index+1," ":index+1};
      if(Object.hasOwn(command,e.key)) {e.preventDefault();show(command[e.key]);}
    });
    function cancel() {
      start=null;
      delta=0;
      root.style.removeProperty("--ep-swipe");
      viewport.classList.remove("is-dragging");
    }
    function preview() {
      root.style.setProperty("--ep-swipe",String(Math.max(-1,Math.min(1,delta/Math.max(1,viewport.clientWidth)))));
    }
    scope.listen(viewport,"pointerdown",e=>{
      if(!e.isPrimary || e.button!==0 || e.target.closest("button,a,input,textarea,select,summary,[contenteditable],[data-ep-object3d]")) return;
      if(e.target.closest(".ep-flipcard__inner,.ep-cube3d__stage,.ep-carousel3d__viewport")!==viewport) return;
      start=e;
      viewport.setPointerCapture(e.pointerId);
      viewport.classList.add("is-dragging");
    });
    scope.listen(viewport,"pointermove",e=>{
      if(start?.pointerId!==e.pointerId) return;
      delta=e.clientX-start.clientX;
      scope.frame(preview);
    },{passive:true});
    scope.listen(viewport,"pointerup",e=>{
      if(start?.pointerId!==e.pointerId) return;
      const dx=e.clientX-start.clientX,r=viewport.getBoundingClientRect();
      const tap=(e.clientX-r.left)/r.width;
      cancel();
      if(Math.abs(dx)>Math.max(10,r.width*.05)) show(index-Math.sign(dx));
      else if(Math.abs(dx)<6) show(index+(tap<.5?-1:1));
    });
    for(const name of ["pointercancel","lostpointercapture"]) scope.listen(viewport,name,cancel);
    if(flip && root.dataset.epTrigger==="hover") {
      scope.listen(viewport,"pointerenter",e=>{if(e.pointerType==="mouse" && !viewport.matches(":focus-within")) show(1,false);});
      scope.listen(viewport,"pointerleave",()=>{if(!viewport.matches(":focus-within")) show(0,false);});
    }
    scope.cleanup(()=>{
      cancel();note.remove();
      delete root.dataset.epEnhanced;
      viewport.removeAttribute("aria-describedby");
      viewport.removeAttribute("tabindex");
      for(const item of items) {item.inert=false;item.style.removeProperty("--step");item.style.removeProperty("--away");}
    });
    show(0,false);
  });
})();
