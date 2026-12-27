// The host only draws when its pose changes. No orbit loop or ambient audio.
(window.EdgePress3DQueue ||= []).push(({ registerScene, Primitives, Mesh, Material }) => {
  for (const panda of [true, false]) {
    registerScene(panda ? "panda-host" : "bear-host", () => {
      const meshes = [], face = [], eyes = [], arm = [];
      const dark = [38, 34, 35], cream = [255, 237, 202], fur = panda ? cream : [55, 44, 39];
      const scarf = panda ? [212, 66, 35] : [190, 80, 44];
      const coat = panda ? [32, 94, 88] : [94, 114, 66];
      function oval(group, color, position, scale, roll = 0) {
        const radius = Math.max(...scale);
        const mesh = new Mesh(Primitives.smoothSphere(radius), new Material({ type: "clay", color, roughness: .72 }));
        mesh.position = position.slice();
        mesh.scale = scale.map(n => n / radius);
        mesh.rotation[2] = roll;
        mesh.userData.home = position;
        mesh.userData.height = mesh.scale[1];
        meshes.push(mesh);
        group?.push(mesh);
        return mesh;
      }
      oval(null, coat, [0,-.49,0], [.58,.64,.44]);
      oval(null, scarf, [0,-.19,.04], [.59,.145,.48]);
      oval(null, scarf, [-.26,-.48,.425], [.122,.32,.066], -.32);
      oval(null, scarf, [-.13,-.25,.465], [.165,.135,.12]);
      oval(null, coat, [-.51,-.54,.08], [.21,.365,.25], -.36);
      oval(null, dark, [-.61,-.74,.24], [.185,.19,.2]);
      oval(face, fur, [0,.39,0], [.716,.65,.596]);
      for (const side of [-1,1]) {
        const x = .263 * side;
        oval(face, dark, [.538*side,.855,-.052], [.215,.22,.15]);
        oval(face, [117,80,65], [.54*side,.864,.027], [.127,.132,.09]);
        oval(null, dark, [.359*side,-.969,.226], [.289,.198,.29]);
        if (panda) oval(face, dark, [x,.438,.487], [.195,.224,.093], .47*side);
        const white = oval(face, cream, [x,.46,.549], [.102,.118,.053]);
        const pupil = oval(face, [36,24,21], [x,.453,.59], [.073,.088,.045]);
        const glint = oval(face, [255,255,249], [x-.022,.481,.633], [.021,.024,.013]);
        eyes.push(white, pupil, glint);
        if (panda) {
          const rim = Primitives.handle(.169,.013,20);
          const gold = new Material({type:"metallic",color:[129,82,42]});
          for (const sign of [-1,1]) {
            const half = new Mesh(rim, gold);
            half.userData.home = [x,.464,.616];
            half.rotation[2] = sign === 1 ? 0 : Math.PI;
            face.push(half);
            meshes.push(half);
          }
        }
      }
      if (panda) oval(face, [129,82,42], [0,.46,.625], [.104,.014,.012]);
      oval(face, cream, [0,.267,.547], [.26,.17,.115]);
      oval(face, dark, [0,.324,.657], [.095,.055,.048]);
      oval(face, dark, [0,.221,.658], [.077,.029,.015]);
      oval(face, [231,122,107], [0,.211,.672], [.039,.014,.009]);
      oval(arm, coat, [.611,-.374,.101], [.186,.28,.19]);
      oval(arm, dark, [.731,-.171,.232], [.185,.206,.156]);
      oval(arm, [166,103,88], [.731,-.18,.376], [.087,.074,.034]);
      for (let i=-1;i<=1;i++) oval(arm, [199,134,110], [.731+i*.071,-.074-.014*(1-Math.abs(i)),.353], [.027,.035,.025]);

      function interact({ viewport, scene, camera, renderer, reduced }) {
        viewport.setAttribute("role", "button");
        viewport.classList.add("ep-mascot");
        viewport.style.cursor = "pointer";
        viewport.style.touchAction = "pan-y";
        camera.rotation = [0,-.07,0];
        camera.zoom = 1.99;
        let x = 0, y = 0, targetX = 0, targetY = 0, wave = -Infinity;
        let frame = 0, visible = false, last = 0, blink = -Infinity, timer, pointer;
        function request() {
          if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw);
        }
        function scheduleBlink() {
          clearTimeout(timer);
          if (visible && !document.hidden && !reduced()) timer = setTimeout(() => {
            blink = performance.now();
            request();
            scheduleBlink();
          }, 4300);
        }
        function draw(now) {
          frame = 0;
          if (!visible || !viewport.isConnected) return;
          const still = reduced();
          if (!still && now-last < 32) { request(); return; }
          if (pointer && !still) {
            const r = viewport.getBoundingClientRect();
            targetX = Math.max(-1, Math.min(1, (pointer.clientX-r.left)/r.width*2-1));
            targetY = Math.max(-1, Math.min(1, (pointer.clientY-r.top)/r.height*2-1));
            pointer = null;
          }
          const follow = 1 - Math.exp(-Math.min(60, now-last) / 75);
          last = now;
          x = still ? 0 : x + (targetX-x)*follow;
          y = still ? 0 : y + (targetY-y)*follow;
          const phase = Math.max(0, Math.min(1, (now-wave)/1150));
          const lift = still ? 0 : Math.sin(Math.PI*phase);
          const yaw = x*.29, c = Math.cos(yaw), s = Math.sin(yaw);
          const blinkPhase = Math.max(0, Math.min(1,(now-blink)/155));
          const shut = still ? 0 : Math.sin(Math.PI*blinkPhase);
          for (const part of face) {
            const [a,b,d] = part.userData.home;
            const eye = eyes.includes(part);
            part.position = [a*c+d*s+(eye ? x*.024 : 0), b-y*.055+lift*.035-(eye ? y*.022 : 0), d*c-a*s];
            part.userData.yaw = yaw;
            if (eye) part.scale[1] = part.userData.height * (1 - shut*.94);
          }
          for (const part of arm.slice(1)) {
            const [a,b,d] = part.userData.home;
            part.position = [a + lift*(.12 + .10*Math.sin(phase*6*Math.PI)), b + lift*.61, d + lift*.16];
          }
          // Align the sleeve's long axis to the shoulder–wrist segment.
          const [wx,wy,wz] = arm[1].position;
          const dx = wx-.46, dy = wy+.44, dz = wz-.09;
          const span = Math.hypot(dx,dy,dz);
          arm[0].position = [.46+dx*.5, -.44+dy*.5, .09+dz*.5];
          arm[0].scale[1] = (span*.5+.055)/arm[0].geometry.radius;
          arm[0].rotation = [Math.asin(dz/span),0,-Math.atan2(dx,dy)];
          renderer.interacting = !still && phase < 1;
          renderer.render(scene,camera,0);
          if (!still && (phase<1 || blinkPhase<1 || Math.abs(x-targetX)+Math.abs(y-targetY)>.012)) request();
        }
        const greet = () => {
          wave = performance.now();
          if (reduced()) {
            viewport.classList.toggle("is-greeted");
            arm[1].material.color = viewport.classList.contains("is-greeted") ? scarf : dark;
          }
          request();
        };
        viewport.addEventListener("click", greet);
        viewport.addEventListener("keydown", e => {
          if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); greet(); }
        });
        document.addEventListener("pointermove", e => {
          if (!visible || e.pointerType === "touch" || reduced()) return;
          pointer = e;
          request();
        }, { passive: true });
        document.documentElement.addEventListener("pointerleave", () => { pointer = null; targetX = targetY = 0; request(); });
        new ResizeObserver(request).observe(viewport);
        new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          request();
          scheduleBlink();
        }).observe(viewport);
        document.addEventListener("visibilitychange", () => { request(); scheduleBlink(); });
      }
      return { meshes, interact };
    });
  }
});
