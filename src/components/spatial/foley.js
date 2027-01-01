(()=>{
  window.EdgePress3D.registerBehavior("foley",(figure,engine,scope)=>{
    // Foley is opt-in and local to the scene. No AudioContext until a keypress.
    const viewport=figure.querySelector(".ep-object3d__viewport") || figure;
    let enabled=false,context,last=-Infinity;
    function strike(base) {
      if(!enabled || context?.state!=="running" || context.currentTime-last<.08) return;
      last=context.currentTime;
      for(const [ratio,level,decay] of [[1,.052,.14],[2.73,.014,.063]]) {
        const oscillator=context.createOscillator(),envelope=context.createGain();
        oscillator.frequency.setValueAtTime(base*ratio,last);
        oscillator.frequency.exponentialRampToValueAtTime(base*ratio*.88,last+.035);
        envelope.gain.setValueAtTime(0,last);
        envelope.gain.linearRampToValueAtTime(level,last+.004);
        envelope.gain.exponentialRampToValueAtTime(.00001,last+decay);
        oscillator.connect(envelope).connect(context.destination);
        oscillator.start(last);
        oscillator.stop(last+decay);
      }
    }
    scope.listen(viewport,"keydown",async e=>{
      if(e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      if(e.key.startsWith("Arrow")) strike(310);
      if(e.key.toLowerCase()!=="s" || !window.AudioContext) return;
      enabled=!enabled;
      try {
        context??=new AudioContext();
        if(enabled) {await context.resume();strike(620);}
        else await context.suspend();
        scope.announce(scope.messages({en:enabled?"Sound on":"Sound off","zh-CN":enabled?"音效开启":"音效关闭",
          "zh-TW":enabled?"音效開啟":"音效關閉",ja:enabled?"効果音オン":"効果音オフ"}));
      } catch {enabled=false;}
    });
    scope.listen(viewport,"pointerdown",e=>{if(e.isPrimary) strike(235);});
    scope.cleanup(()=>{if(context && context.state!=="closed") void context.close();});
  });
})();
