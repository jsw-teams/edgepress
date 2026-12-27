// The host only draws when its pose changes. No orbit loop or ambient audio.
(window.EdgePress3DQueue ||= []).push(({ registerScene, Primitives, Mesh, Material }) => {
  for (const panda of [true, false]) {
    registerScene(panda ? "panda-host" : "bear-host", (_, { figure }) => {
      const lines = figure.dataset;
      const habitat = lines.epHabitat;
      const desk = habitat === "desk", orbit = habitat === "orbit", forest = habitat === "forest";
      const props = [], leftArm = [];
      const meshes = [], face = [], eyes = [], arm = [];
      const dark = [38, 34, 35], cream = [255, 237, 202], fur = panda ? cream : [55, 44, 39];
      const scarf = panda ? [212, 66, 35] : [190, 80, 44];
      const coat = desk ? [73,79,127] : orbit ? [46,95,169] : panda ? [32, 94, 88] : [94, 114, 66];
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
      oval(leftArm, coat, [-.51,-.54,.08], [.21,.365,.25], -.36);
      oval(leftArm, dark, [-.61,-.74,.24], [.185,.19,.2]);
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

      // Region IDs follow the visible mesh, even when the paw crosses the body.
      const body = meshes.filter(mesh => !face.includes(mesh) && !arm.includes(mesh));
      if (desk) {
        oval(face, coat, [-.1,.987,0], [.478,.143,.41], .13);
        oval(face, scarf, [-.19,1.12,0], [.05,.066,.05]);
        // Pencil held upright beside the paw.
        oval(arm, [240,158,43], [.88,-.06,.25], [.054,.47,.054], -.19);
        oval(arm, cream, [.966,.39,.25], [.043,.096,.043], -.19);
        oval(arm, dark, [.982,.468,.25], [.022,.04,.022], -.19);
      } else if (orbit) {
        body.push(oval(null, [170,207,250], [0,-.56,.42], [.225,.185,.055]));
        body.push(oval(null, coat, [0,-.56,.48], [.145,.11,.03]));
        oval(props, [239,162,52], [-.99,.58,-.18], [.245,.245,.245]);
        oval(props, [255,224,151], [-.99,.58,-.18], [.395,.044,.302], .31);
        oval(props, [86,174,203], [.91,.97,-.2], [.102,.102,.102]);
      } else if (forest) {
        oval(face, scarf, [0,.966,.02], [.54,.22,.44]);
        oval(face, cream, [.04,1.195,.025], [.088,.09,.09]);
        for (const side of [-1,1]) {
          const x = side*1.02;
          oval(null, [98,64,43], [x,-.72,-.6], [.065,.44,.07]);
          for (let i=0; i<3; i++) oval(null, [40,99+18*i,79], [x,-.45+i*.31,-.61], [.34-i*.065,.41,.28]);
        }
        oval(props, [255,210,108], [.94,.55,-.3], [.16,.16,.16]);
      } else if (habitat === "bamboo") {
        for (const side of [-1,1]) {
          oval(null, [71,126,70], [side*1.03,-.1,-.52], [.052,1.04,.06], -.09*side);
          for (let i=0; i<4; i++) oval(props, [76,145+12*i,75], [side*(1.03+.09*(.94-i*.32)+(i%2 ? -.135 : .135)),.84-i*.32,-.47], [.068,.215,.052], side*(i%2 ? .95 : -.93));
        }
      }
      for (const mesh of body) mesh.userData.region = leftArm.includes(mesh) ? 2 : 3;
      for (const mesh of face) mesh.userData.region = 1;
      for (const mesh of arm) mesh.userData.region = 2;
      function interact({ viewport, scene, camera, renderer, reduced }) {
        scene.pickRegions = true;
        const chat = document.createElement("div");
        chat.className = "ep-host-chat";
        const speech = document.createElement("div");
        speech.setAttribute("role", "status");
        speech.textContent = lines.epGreeting || "";
        chat.append(speech);
        if (lines.epGreeting) {
          viewport.after(chat);
          // Reserve the lower strip for the conversation while it crosses the music dock.
          if (document.querySelector('.ep-listen, script[src*="/ep-music."]')) {
            let dock;
            const observeDock = () => {
              dock?.disconnect();
              dock = new IntersectionObserver(([entry]) => {
                chat.classList.toggle("at-dock", entry.isIntersecting);
              }, { rootMargin: "-" + Math.max(0, innerHeight-104) + "px 0px 0px" });
              dock.observe(chat);
            };
            observeDock();
            window.addEventListener("resize", observeDock);
          }
        }
        viewport.setAttribute("role", "button");
        viewport.classList.add("ep-mascot");
        viewport.style.cursor = "pointer";
        viewport.style.touchAction = "pan-y";
        camera.rotation = [0,-.07,0];
        camera.zoom = habitat ? 1.89 : 1.99;
        let action = 2;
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
          const jump = orbit && action === 2 ? .29*lift : 0;
          for (const part of body) part.position[1] = part.userData.home[1] + jump;
          const nod = action === 1 ? -.115 : desk ? -.066 : .038;
          const sway = lift * (forest ? -.19 : orbit ? .18 : desk ? -.095 : .08);
          for (const prop of props) {
            const [a,b,d] = prop.userData.home;
            prop.position = [a + (orbit ? lift*.18 : 0), b + lift*(forest ? .36 : orbit ? .12 : .035), d];
          }
          const yaw = x*.29+sway, c = Math.cos(yaw), s = Math.sin(yaw);
          const blinkPhase = Math.max(0, Math.min(1,(now-blink)/155));
          const shut = still ? 0 : Math.max(Math.sin(Math.PI*blinkPhase), action === 1 ? lift : 0);
          for (const part of face) {
            const [a,b,d] = part.userData.home;
            const eye = eyes.includes(part);
            part.position = [a*c+d*s+(eye ? x*.024 : 0), b+jump-y*.055+lift*nod-(eye ? y*.022 : 0), d*c-a*s];
            part.userData.yaw = yaw;
            if (eye) part.scale[1] = part.userData.height * (1 - shut*.94);
          }
          const wiggle = Math.sin(phase * Math.PI * (desk ? 8 : 4));
          const reach = action === 1 ? .08 : action === 3 ? .17 : desk ? .16 : orbit ? .72 : forest ? .36 : .58;
          for (const part of arm.slice(1)) {
            const [a,b,d] = part.userData.home;
            part.position = [a + lift*(desk ? .08*wiggle : forest ? .22 : .12+.09*wiggle), b + jump + lift*(reach + (desk ? .08*wiggle : 0)), d + lift*(action === 2 ? .28 : .14)];
          }
          // Align the sleeve's long axis to the shoulder–wrist segment.
          const [wx,wy,wz] = arm[1].position;
          const dx = wx-.46, dy = wy+.44-jump, dz = wz-.09;
          const span = Math.hypot(dx,dy,dz);
          arm[0].position = [.46+dx*.5, -.44+jump+dy*.5, .09+dz*.5];
          arm[0].scale[1] = (span*.5+.055)/arm[0].geometry.radius;
          arm[0].rotation = [Math.asin(dz/span),0,-Math.atan2(dx,dy)];
          renderer.interacting = !still && phase < 1;
          renderer.render(scene,camera,0);
          if (!still && (phase<1 || blinkPhase<1 || Math.abs(x-targetX)+Math.abs(y-targetY)>.012)) request();
        }
        const greet = (region, text) => {
          action = region;
          speech.textContent = text || lines.epGreeting || "";
          wave = performance.now();
          if (reduced()) {
            viewport.classList.toggle("is-greeted");
            arm[1].material.color = viewport.classList.contains("is-greeted") ? scarf : dark;
          }
          request();
        };
        for (const [question, answer, region] of [[lines.epAsk, lines.epReply, 2], [lines.epMore, lines.epAnswer, 3]]) {
          if (!question || !answer) continue;
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = question;
          button.addEventListener("click", () => greet(region, answer));
          chat.append(button);
        }
        const touch = region => greet(region, [null, lines.epHead, lines.epPaw, lines.epBelly][region]);
        viewport.addEventListener("click", e => {
          if (!e.detail) return touch(2);
          const canvas = renderer.canvas, rect = canvas.getBoundingClientRect();
          const px = Math.floor((e.clientX-rect.left)*canvas.width/rect.width);
          const py = Math.floor((e.clientY-rect.top)*canvas.height/rect.height);
          const region = renderer.depthPass?.hits?.[py*canvas.width+px];
          if (region) touch(region);
          else if (!lines.epGreeting) touch(2);
        });
        viewport.addEventListener("keydown", e => {
          if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); touch(2); }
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
