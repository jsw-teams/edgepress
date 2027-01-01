(()=>{
  const api=window.EdgePress3D;
  const clip=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const angle=v=>clip(v,-Math.PI*.485,Math.PI*.485);
  const distance=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  const midpoint=(a,b)=>[(a.clientX+b.clientX)*.5,(a.clientY+b.clientY)*.5];
  class OrbitControls {
    constructor(el,camera,options={}) {
      this.el=el;
      this.camera=camera;
      this.options=options;
      this.defaultRot=camera.rotation.slice();
      this.defaultZoom=camera.zoom;
      this.defaultPan=camera.pan.slice();
      this.autoRotate=options.autoRotate??false;
      this.autoSpeed=options.autoSpeed??.5;
      this.vx=this.vy=0;
      this.dragging=this.moved=false;
      this.onChange=options.onChange;
      this.pointers=new Map();
      this.release=[];
      this.bind();
    }
    get active() {return this.pointers.size>0;}
    get moving() {return !!this._flight || Math.hypot(this.vx,this.vy)>.002;}
    get speed() {return this.options.sensitivity??Math.PI/(this.el.clientWidth||Math.PI/.009);}
    clampZoom(value) {return clip(value,this.options.minZoom??.48,this.options.maxZoom??4);}
    stop() {this._flight=null; this.vx=this.vy=0;}
    begin(e,resume=false) {
      this.first=this.last=e;
      this.sample=null;
      this.dragging=true;
      this.moved=resume;
      this.stop();
      this.mode=e.shiftKey && this.options.scrub ? "scrub" : e.altKey?"pan":"rotate";
      this.el.classList.add("is-dragging");
      if(!resume && this.options.hold && typeof setTimeout!=="undefined") {
        this.hold=setTimeout(()=>{
          if(this.moved || !this.dragging) return;
          this.mode=this.options.hold(e)||this.mode;
          this.moved=true;
          this.last=e;
          this.options.invalidate?.();
        },this.options.holdDelay??420);
      }
    }
    cancelHold() {
      if(this.hold!=null) { clearTimeout(this.hold); this.hold=null; }
    }
    flushDrag() {
      if(!this.sample || !this.dragging) return;
      const e=this.sample, last=this.last;
      this.sample=null;
      if(!this.moved && distance(e,this.first)<(e.pointerType==="touch"?6:3)) return;
      this.moved=true;
      this.last=e;
      const dx=e.clientX-last.clientX,dy=e.clientY-last.clientY;
      const w=this.el.clientWidth||360,h=this.el.clientHeight||360;
      if(this.mode==="scrub") this.options.scrub?.((dx-dy)*1.6/Math.min(w,h),e);
      else if(this.mode==="pan") this.pan(dx/w,dy/h);
      else {
        const dt=clip((e.timeStamp-last.timeStamp)*.001,.008,.1);
        const x=dx*this.speed, y=dy*this.speed;
        this.vy=clip(x/dt,-4,4);
        this.vx=clip(y/dt,-3,3);
        this.camera.rotation[1]+=x;
        this.camera.rotation[0]=angle(this.camera.rotation[0]+y);
      }
      this.onChange?.();
    }
    pan(x,y) {
      const pos=this.camera.pan;
      pos[0]=clip(pos[0]+x,-.48,.48);
      pos[1]=clip(pos[1]+y,-.48,.48);
    }
    zoomAt(zoom,x,y,pan=this.camera.pan,initial=this.camera.zoom) {
      this.camera.zoom=this.clampZoom(zoom);
      const ratio=this.camera.zoom/initial;
      this.camera.pan=[clip(x+(pan[0]-x)*ratio,-.48,.48),clip(y+(pan[1]-y)*ratio,-.48,.48)];
    }
    bind() {
      const {el,camera,options,pointers}=this;
      const listen=(target,name,handler,opts,bag=this.release)=>{
        target.addEventListener(name,handler,opts);
        bag.push(()=>target.removeEventListener(name,handler,opts));
      };
      const temporary=[];
      const clear=()=>{
        this.cancelHold();
        for(const fn of temporary.splice(0)) fn();
        this.sample=this.pinch=null;
        this.dragging=false;
        el.classList.remove("is-dragging");
        for(const id of pointers.keys()) if(el.hasPointerCapture?.(id)) el.releasePointerCapture(id);
        pointers.clear();
      };
      this.release.push(clear);
      const move=e=>{
        if(!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId,e);
        if(this.pinch) {
          const [a,b]=pointers.values(),pos=midpoint(a,b),p=this.pinch;
          this.zoomAt(p.zoom*distance(a,b)/p.distance,p.x,p.y,p.pan,p.zoom);
          this.pan((pos[0]-p.mid[0])/p.width,(pos[1]-p.mid[1])/p.height);
          this.onChange?.();
        } else if(this.dragging) {
          this.sample=e;
          if(distance(this.first,e)>=(e.pointerType==="touch"?6:3)) {this.cancelHold();this.moved=true;}
          options.invalidate?.();
        }
      };
      const end=e=>{
        if(!pointers.has(e.pointerId)) return;
        this.cancelHold();
        const tap=e.type==="pointerup" && !this.pinch;
        if(tap && (this.sample || distance(e,this.last)>0)) {this.sample=e;this.flushDrag();}
        pointers.delete(e.pointerId);
        if(el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
        if(!tap || e.timeStamp-this.last.timeStamp>70 || api.reduced()) this.stop();
        if(pointers.size) {
          this.pinch=null;
          this.begin(pointers.values().next().value,true);
          return;
        }
        clear();
        if(tap && !this.moved) {
          if(this.tap && e.timeStamp-this.tap.timeStamp<(options.doubleDelay??320) && distance(e,this.tap)<24) {
            this.reset();
            this.tap=null;
          } else {
            this.tap=e;
            options.tap?.(e);
          }
        } else this.tap=null;
        options.end?.(this.mode,e);
        options.invalidate?.();
      };
      const cancel=()=>{this.stop();clear();this.tap=null;options.invalidate?.();};
      listen(el,"pointerdown",e=>{
        if(e.button!==0 || pointers.has(e.pointerId) || pointers.size>=2 ||
          (pointers.size && (e.pointerType!=="touch" || this.first.pointerType!=="touch"))) return;
        if(e.target!==el && e.target.closest?.("a[href],button,input,select,textarea,[contenteditable]")) return;
        pointers.set(e.pointerId,e);
        if(e.isTrusted) el.setPointerCapture?.(e.pointerId);
        if(pointers.size===1) {
          this.begin(e);
          options.start?.(e);
          // Captured events stay local. Synthetic and older pointer sources can
          // release outside the surface and must not leave it in drag state.
          if(!el.hasPointerCapture?.(e.pointerId)) for(const name of ["pointermove","pointerup","pointercancel"]) {
            listen(window,name,ev=>{
              if(ev.target!==el && !el.contains?.(ev.target)) (name==="pointermove"?move:end)(ev);
            },{passive:true},temporary);
          }
          listen(window,"blur",cancel,undefined,temporary);
        } else {
          this.cancelHold();
          this.flushDrag();
          this.stop();
          this.dragging=false;
          this.moved=true;
          const [a,b]=pointers.values(),mid=midpoint(a,b);
          const box=el.getBoundingClientRect?.()||{left:0,top:0,width:360,height:360};
          const width=box.width||1,height=box.height||1;
          this.pinch={zoom:camera.zoom,pan:camera.pan.slice(),distance:Math.max(1,distance(a,b)),mid,width,height,
            x:(mid[0]-box.left)/width-.5,y:(mid[1]-box.top)/height-.5};
        }
        options.invalidate?.();
      });
      listen(el,"pointermove",move,{passive:true});
      for(const name of ["pointerup","pointercancel","lostpointercapture"]) listen(el,name,end);
      listen(el,"wheel",e=>{
        if(e.ctrlKey || e.metaKey || (!e.shiftKey && document.activeElement!==el)) return;
        e.preventDefault();
        this.stop();
        const box=el.getBoundingClientRect();
        const length=e.deltaMode===1?16:e.deltaMode===2?box.height:1;
        const change=clip((e.deltaY||e.deltaX)*length,-200,200);
        this.zoomAt(camera.zoom*Math.exp(-change*.002),(e.clientX-box.left)/box.width-.5,(e.clientY-box.top)/box.height-.5);
        this.onChange?.();
      },{passive:false});
      listen(el,"keydown",e=>{
        if(e.target!==el || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
        const k=e.key, dx=(k==="ArrowRight")-(k==="ArrowLeft"),dy=(k==="ArrowDown")-(k==="ArrowUp");
        if(dx || dy) {
          this.stop();
          if(e.shiftKey) this.pan(dx*.05,dy*.05);
          else {
            camera.rotation[1]+=dx*Math.PI/16;
            camera.rotation[0]=angle(camera.rotation[0]+dy*Math.PI/16);
          }
        } else if(["+","=","-","_"].includes(k)) {
          this.stop();
          camera.zoom=this.clampZoom(camera.zoom*(k==="-"||k==="_"?1/1.12:1.12));
        } else if(k==="Home" || k==="0") this.reset();
        else if(!options.key?.(e)) return;
        e.preventDefault();
        this.onChange?.();
      });
    }
    flyTo(view={}) {
      this.stop();
      const {rotation,pan,zoom}=this.camera;
      const yaw=Number.isFinite(view.ry)?view.ry-rotation[1]:0;
      const target=[Number.isFinite(view.rx)?angle(view.rx):rotation[0],
        rotation[1]+Math.atan2(Math.sin(yaw),Math.cos(yaw)),
        Number.isFinite(view.zoom)?this.clampZoom(view.zoom):zoom,
        ...pan.map((v,i)=>Number.isFinite(view.pan?.[i])?clip(view.pan[i],-.48,.48):v)];
      const duration=clip(view.duration??this.options.duration??.55,0,8);
      this._flight={from:[...rotation.slice(0,2),zoom,...pan],target,elapsed:0,duration};
      if(api.reduced()||!duration) this.update(duration);
      this.onChange?.();
    }
    update(dt) {
      if(this.active) {this.flushDrag();return;}
      const camera=this.camera;
      if(this._flight) {
        const f=this._flight;
        f.elapsed+=dt;
        const t=api.reduced()||!f.duration ? 1 : Math.min(1,f.elapsed/f.duration);
        const ease=t*t*(3-2*t);
        const v=f.from.map((n,i)=>n+(f.target[i]-n)*ease);
        [camera.rotation[0],camera.rotation[1],camera.zoom,camera.pan[0],camera.pan[1]]=v;
        if(t===1) this._flight=null;
      } else if(api.reduced()) this.stop();
      else if(this.moving) {
        const drag=clip(this.options.damping??8,1,50);
        const damping=Math.exp(-drag*dt),step=(1-damping)/drag;
        camera.rotation[1]+=this.vy*step;
        camera.rotation[0]=angle(camera.rotation[0]+this.vx*step);
        this.vx*=damping; this.vy*=damping;
      } else if(this.autoRotate) camera.rotation[1]+=this.autoSpeed*dt;
    }
    reset() {
      this.stop();
      this.camera.rotation=this.defaultRot.slice();
      this.camera.pan=this.defaultPan.slice();
      this.camera.zoom=this.defaultZoom;
      this.options.reset?.();
      this.onChange?.();
    }
    dispose() {
      this.stop();
      for(const off of this.release.splice(0)) off();
      this.tap=this.first=this.last=null;
    }
  }
  api.OrbitControls=OrbitControls;
})();
