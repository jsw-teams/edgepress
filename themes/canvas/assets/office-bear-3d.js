/**
 * EdgePress3D Creative Extensions (Zero WebGL2, 100% Code-Extensible):
 * 1. `custom:office-bear` — 零穿模高精度 3D 坐在电脑前办公的黑熊
 *    - 使用细分桌面（boxGrid）+ 精确几何间距 + 面部法线遮挡剔除（faceNormal/depthBias）彻底杜绝 360° 旋转穿模
 *    - 鼠标悬停注视、点击加速敲代码并迸发 3D 发光代码火花
 * 2. `custom:kinetic-portal` — 交互式 3D 磁力星环时空门
 */
(() => {
  const registerExtensions = (EP3D) => {
    const { Primitives, Mesh, Material, Light } = EP3D;

    // =========================================================================
    // Extension 1: Zero-Clipping High-Precision 3D Office Bear
    // =========================================================================
    EP3D.registerScene("office-bear", (_api, opts = {}) => {
      const matType = opts.material || "metallic";
      const s = opts.scale || 1;
      const part = (geo, color, pos = [0, 0, 0], rot = [0, 0, 0], sc = [1, 1, 1], extra = {}) => {
        const m = new Mesh(geo, new Material({
          type: extra.type || matType,
          color,
          accent: extra.accent || color,
          roughness: extra.roughness ?? 0.42,
          opacity: extra.opacity ?? 1,
          wireframe: Boolean(opts.wireframe)
        }));
        m.position = [pos[0] * s, pos[1] * s, pos[2] * s];
        m.rotation = rot.slice();
        m.scale = [sc[0] * s, sc[1] * s, sc[2] * s];
        m.userData.basePos = m.position.slice();
        m.userData.baseRot = m.rotation.slice();
        if (extra.depthBias) m.userData.depthBias = extra.depthBias;
        if (extra.faceNormal) m.userData.faceNormal = extra.faceNormal;
        return m;
      };

      const FUR = [38, 42, 54];
      const FUR_DARK = [20, 23, 32];
      const INNER_EAR = [132, 92, 76];
      const SNOUT = [216, 176, 138];
      const EYE = [248, 250, 255];
      const WOOD = [190, 136, 86];
      const METAL = [72, 82, 102];
      const CHAIR = [56, 68, 96];
      const LAPTOP = [172, 184, 204];
      const SCREEN = [56, 189, 248];
      const MUG = [232, 114, 86];
      const STEAM = [228, 238, 255];

      // 1. Subdivided Oak Desk (z from -0.04 to +0.88, top surface at y = -0.175)
      const deskTop = part(Primitives.boxGrid(2.14, 0.09, 0.92, 5, 3), WOOD, [0, -0.22, 0.42]);
      const legFL = part(Primitives.box(0.075, 0.68, 0.075), METAL, [-0.92, -0.60, 0.78]);
      const legFR = part(Primitives.box(0.075, 0.68, 0.075), METAL, [0.92, -0.60, 0.78]);
      const legBL = part(Primitives.box(0.075, 0.68, 0.075), METAL, [-0.92, -0.60, 0.06]);
      const legBR = part(Primitives.box(0.075, 0.68, 0.075), METAL, [0.92, -0.60, 0.06]);

      // 2. Ergonomic Chair cleanly behind the bear (z = -0.58 to -0.92)
      const chairSeat = part(Primitives.box(0.76, 0.085, 0.62), CHAIR, [0, -0.45, -0.56]);
      const chairBack = part(Primitives.box(0.72, 0.80, 0.085), CHAIR, [0, 0.03, -0.90], [-0.08, 0, 0]);
      const chairPost = part(Primitives.cylinder(0.055, 0.075, 0.44, 14), METAL, [0, -0.71, -0.58]);

      // 3. Black Bear positioned cleanly behind desk (torso z = -0.48, radius 0.36 -> max z = -0.12 < desk -0.04!)
      const torso = part(Primitives.smoothSphere(0.37), FUR, [0, 0.04, -0.48], [0, 0, 0], [1.06, 1.15, 0.92], { accent: [78, 92, 138] });
      const belly = part(Primitives.smoothSphere(0.24), [68, 76, 98], [0, 0.01, -0.25], [0, 0, 0], [0.94, 0.96, 0.55], { faceNormal: [0, 0, 1], depthBias: 0.06 });

      // Head at [0, 0.60, -0.44], radius 0.31 — facial features sit on front hemisphere with faceNormal culling (ZERO clipping!)
      const head = part(Primitives.smoothSphere(0.31), FUR, [0, 0.60, -0.44], [0, 0, 0], [1.05, 0.98, 0.98], { accent: [96, 118, 178] });
      const earL = part(Primitives.smoothSphere(0.105), FUR_DARK, [-0.24, 0.84, -0.46]);
      const earR = part(Primitives.smoothSphere(0.105), FUR_DARK, [0.24, 0.84, -0.46]);
      const earInL = part(Primitives.smoothSphere(0.055), INNER_EAR, [-0.24, 0.84, -0.37], [0, 0, 0], [1, 1, 1], { faceNormal: [0, 0, 1], depthBias: 0.06 });
      const earInR = part(Primitives.smoothSphere(0.055), INNER_EAR, [0.24, 0.84, -0.37], [0, 0, 0], [1, 1, 1], { faceNormal: [0, 0, 1], depthBias: 0.06 });
      const snout = part(Primitives.smoothSphere(0.135), SNOUT, [0, 0.53, -0.17], [0, 0, 0], [1.08, 0.84, 0.85], { faceNormal: [0, 0, 1], depthBias: 0.08 });
      const nose = part(Primitives.smoothSphere(0.05), FUR_DARK, [0, 0.57, -0.06], [0, 0, 0], [1.15, 0.82, 0.9], { roughness: 0.1, faceNormal: [0, 0, 1], depthBias: 0.14 });
      const eyeL = part(Primitives.smoothSphere(0.04), EYE, [-0.115, 0.66, -0.17], [0, 0, 0], [1, 1, 1], { roughness: 0.1, faceNormal: [0, 0, 1], depthBias: 0.12 });
      const eyeR = part(Primitives.smoothSphere(0.04), EYE, [0.115, 0.66, -0.17], [0, 0, 0], [1, 1, 1], { roughness: 0.1, faceNormal: [0, 0, 1], depthBias: 0.12 });
      const pupilL = part(Primitives.smoothSphere(0.022), FUR_DARK, [-0.115, 0.66, -0.13], [0, 0, 0], [1, 1, 1], { roughness: 0.08, faceNormal: [0, 0, 1], depthBias: 0.17 });
      const pupilR = part(Primitives.smoothSphere(0.022), FUR_DARK, [0.115, 0.66, -0.13], [0, 0, 0], [1, 1, 1], { roughness: 0.08, faceNormal: [0, 0, 1], depthBias: 0.17 });

      // Arms arch cleanly OVER the desk edge (y >= 0.02) down to paws hovering cleanly ABOVE the keyboard (y = -0.02)
      const shoulderL = part(Primitives.smoothSphere(0.135), FUR, [-0.33, 0.17, -0.34]);
      const shoulderR = part(Primitives.smoothSphere(0.135), FUR, [0.33, 0.17, -0.34]);
      const forearmL = part(Primitives.smoothSphere(0.105), FUR, [-0.26, 0.06, -0.08], [0, 0, 0], [0.95, 0.88, 1.35]);
      const forearmR = part(Primitives.smoothSphere(0.105), FUR, [0.26, 0.06, -0.08], [0, 0, 0], [0.95, 0.88, 1.35]);
      const pawL = part(Primitives.smoothSphere(0.088), FUR_DARK, [-0.16, -0.02, 0.18], [0, 0, 0], [1.08, 0.72, 1.12], { depthBias: 0.05 });
      const pawR = part(Primitives.smoothSphere(0.088), FUR_DARK, [0.16, -0.02, 0.18], [0, 0, 0], [1.08, 0.72, 1.12], { depthBias: 0.05 });

      // 4. Laptop resting cleanly ON deskTop (y = -0.155 base, keyboard top = -0.125, well below paws at y = -0.02!)
      const laptopBase = part(Primitives.box(0.76, 0.036, 0.46), LAPTOP, [0, -0.155, 0.34]);
      const keyboard = part(Primitives.box(0.62, 0.016, 0.26), FUR_DARK, [0, -0.13, 0.28]);
      const laptopLid = part(Primitives.box(0.76, 0.48, 0.032), LAPTOP, [0, 0.09, 0.59], [-0.20, 0, 0]);
      const screenGlow = part(Primitives.box(0.66, 0.38, 0.022), SCREEN, [0, 0.09, 0.568], [-0.20, 0, 0], [1, 1, 1], { accent: [125, 211, 252] });

      // 5. Coffee Mug resting cleanly ON deskTop at right (y = -0.075, bottom = -0.175 = deskTop!)
      const mug = part(Primitives.cylinder(0.095, 0.085, 0.19, 18), MUG, [0.72, -0.078, 0.32]);
      const steam1 = part(Primitives.smoothSphere(0.05), STEAM, [0.72, 0.12, 0.32], [0, 0, 0], [1, 1, 1], { opacity: 0.55 });
      const steam2 = part(Primitives.smoothSphere(0.038), STEAM, [0.75, 0.24, 0.30], [0, 0, 0], [1, 1, 1], { opacity: 0.42 });

      // 6. Floating 3D Holographic Code Sparks rising well clear above the laptop
      const spark1 = part(Primitives.spark("{ }", 13), [56, 189, 248], [-0.22, 0.46, 0.46], [0, 0, 0], [1, 1, 1], { opacity: 0.85 });
      const spark2 = part(Primitives.spark("</>", 12), [168, 85, 247], [0.24, 0.56, 0.42], [0, 0, 0], [1, 1, 1], { opacity: 0.8 });
      const spark3 = part(Primitives.spark("3D", 12), [52, 211, 153], [0.02, 0.66, 0.50], [0, 0, 0], [1, 1, 1], { opacity: 0.75 });

      const headGroup = [head, earL, earR, earInL, earInR, snout, nose, eyeL, eyeR, pupilL, pupilR];
      const meshes = [
        deskTop, legFL, legFR, legBL, legBR,
        chairSeat, chairBack, chairPost,
        torso, belly, shoulderL, shoulderR, ...headGroup,
        forearmL, forearmR, pawL, pawR,
        laptopBase, keyboard, laptopLid, screenGlow,
        mug, steam1, steam2,
        spark1, spark2, spark3
      ];

      const lights = [
        new Light({ type: "directional", direction: [0.65, 0.85, 0.78], color: [255, 250, 244], intensity: 1.12 }),
        new Light({ type: "directional", direction: [-0.7, 0.3, 0.6], color: [150, 205, 255], intensity: 0.65 }),
        new Light({ type: "rim", direction: [0, 0.4, -0.9], color: [215, 232, 255], intensity: 0.68 })
      ];

      return {
        meshes,
        depthTest: true,
        lights,
        description: "一只坐在木质办公桌前的高精度 3D 黑熊，双手在笔记本电脑键盘上交替敲击代码，上方飘浮着发光代码符号，右手边放着冒热气的咖啡。支持鼠标拖动 360 度旋转、悬停跟随注视、点击触发加速敲代码，以及键盘方向键操控。",
        onFrame(t, _dt, _controls, ptr = { x: 0, y: 0, hovering: false, pulse: 0 }) {
          const boost = 1 + ptr.pulse * 1.8;
          // Crisp upward-only typing bounce (base y = -0.02, NEVER dips below keyboard at -0.125!)
          const tapL = Math.max(0, Math.sin(t * 7.2 * boost)) * (0.055 + ptr.pulse * 0.03) * s;
          const tapR = Math.max(0, Math.sin(t * 7.2 * boost + Math.PI)) * (0.055 + ptr.pulse * 0.03) * s;
          pawL.position[1] = pawL.userData.basePos[1] + tapL;
          pawR.position[1] = pawR.userData.basePos[1] + tapR;
          forearmL.position[1] = forearmL.userData.basePos[1] + tapL * 0.45;
          forearmR.position[1] = forearmR.userData.basePos[1] + tapR * 0.45;

          // Subtle head breathing + cursor gaze tracking (clamped so head never clips torso)
          const nod = Math.sin(t * 2.2) * 0.018 * s;
          const gazeX = ptr.hovering ? ptr.x * 0.045 * s : 0;
          const gazeY = ptr.hovering ? Math.max(-0.02, -ptr.y * 0.025) * s : 0;
          for (const h of headGroup) {
            h.position[0] = h.userData.basePos[0] + gazeX;
            h.position[1] = h.userData.basePos[1] + nod + gazeY;
          }

          // Rising coffee steam
          const st1 = (t * 0.34) % 1;
          const st2 = (t * 0.34 + 0.5) % 1;
          steam1.position[1] = (0.07 + st1 * 0.30) * s;
          steam1.position[0] = (0.72 + Math.sin(t * 3) * 0.03) * s;
          steam1.material.opacity = (1 - st1) * 0.65;
          steam2.position[1] = (0.07 + st2 * 0.30) * s;
          steam2.position[0] = (0.74 + Math.cos(t * 2.6) * 0.03) * s;
          steam2.material.opacity = (1 - st2) * 0.55;

          // Floating 3D code sparks above the laptop
          const spA = (t * (0.28 + ptr.pulse * 0.45)) % 1;
          const spB = (t * (0.28 + ptr.pulse * 0.45) + 0.33) % 1;
          const spC = (t * (0.28 + ptr.pulse * 0.45) + 0.66) % 1;
          spark1.position = [(-0.24 + Math.sin(t * 2.1) * 0.08) * s, (0.38 + spA * 0.58) * s, 0.48 * s];
          spark1.material.opacity = Math.sin(spA * Math.PI) * (0.72 + ptr.pulse * 0.28);
          spark2.position = [(0.24 + Math.cos(t * 1.9) * 0.08) * s, (0.40 + spB * 0.58) * s, 0.44 * s];
          spark2.material.opacity = Math.sin(spB * Math.PI) * (0.72 + ptr.pulse * 0.28);
          spark3.position = [(Math.sin(t * 2.5) * 0.1) * s, (0.42 + spC * 0.64) * s, 0.52 * s];
          spark3.material.opacity = Math.sin(spC * Math.PI) * (0.68 + ptr.pulse * 0.32);
        }
      };
    });

    // =========================================================================
    // Extension 2: Kinetic 3D Magnetic Portal ("交互式 3D 磁力星环时空门")
    // =========================================================================
    EP3D.registerScene("kinetic-portal", (_api, opts = {}) => {
      const s = opts.scale || 1;
      const makeRing = (R, r, segU, segV, color, type = "metallic") => {
        const v = [], f = [];
        for (let i = 0; i < segU; i++) {
          const u = (i / segU) * Math.PI * 2;
          const cu = Math.cos(u), su = Math.sin(u);
          for (let j = 0; j < segV; j++) {
            const vv = (j / segV) * Math.PI * 2;
            v.push([(R + r * Math.cos(vv)) * cu, r * Math.sin(vv), (R + r * Math.cos(vv)) * su]);
          }
        }
        for (let i = 0; i < segU; i++) {
          const ni = (i + 1) % segU;
          for (let j = 0; j < segV; j++) {
            const nj = (j + 1) % segV;
            const a = i * segV + j, b = ni * segV + j, c = ni * segV + nj, d = i * segV + nj;
            f.push([a, b, c], [a, c, d]);
          }
        }
        const m = new Mesh(new EP3D.Geometry(v, f, { normalize: false }), new Material({ type, color, accent: [125, 211, 252] }));
        m.scale = [s, s, s];
        return m;
      };

      const outerRing = makeRing(1.12, 0.055, 36, 10, [79, 86, 229], "metallic");
      const midRing = makeRing(0.82, 0.048, 32, 10, [14, 165, 233], "glass");
      const innerRing = makeRing(0.54, 0.042, 28, 8, [168, 85, 247], "hologram");
      const core = new Mesh(Primitives.smoothSphere(0.26), new Material({ type: "metallic", color: [99, 102, 241], accent: [56, 189, 248], roughness: 0.12 }));
      core.scale = [s, s, s];

      const satellites = Array.from({ length: 6 }, (_, i) => {
        const sat = new Mesh(
          Primitives.smoothSphere(0.065 + (i % 2) * 0.025),
          new Material({ type: "metallic", color: i % 2 === 0 ? [56, 189, 248] : [244, 114, 182], roughness: 0.15 })
        );
        sat.scale = [s, s, s];
        return sat;
      });

      const meshes = [outerRing, midRing, innerRing, core, ...satellites];
      return {
        meshes,
        description: "交互式 3D 磁力星环时空门：三层同心陀螺光环与悬浮发光内核随鼠标磁力偏转，点击触发能量脉冲扩散。",
        onFrame(t, _dt, _controls, ptr = { x: 0, y: 0, hovering: false, pulse: 0 }) {
          const mx = ptr.hovering ? ptr.x * 0.55 : 0;
          const my = ptr.hovering ? ptr.y * 0.55 : 0;
          const energy = 1 + ptr.pulse * 0.35;

          outerRing.rotation = [0.35 + my + Math.sin(t * 0.6) * 0.25, t * 0.35 + mx, 0.2];
          midRing.rotation = [-0.55 - my * 0.8 + Math.cos(t * 0.85) * 0.35, -t * 0.52, 0.75 + mx * 0.5];
          innerRing.rotation = [0.9 + Math.sin(t * 1.1) * 0.4, t * 0.85, -0.5 + my];

          const coreScale = s * (1 + Math.sin(t * 3.2) * 0.06 + ptr.pulse * 0.28);
          core.scale = [coreScale, coreScale, coreScale];

          satellites.forEach((sat, i) => {
            const ang = t * (0.7 + i * 0.12) + (i * Math.PI * 2) / satellites.length;
            const rad = (0.94 + (i % 2) * 0.28 + ptr.pulse * 0.24) * s;
            sat.position = [
              Math.cos(ang) * rad,
              Math.sin(ang * 1.5 + i) * 0.42 * s + my * 0.25 * s,
              Math.sin(ang) * rad
            ];
          });
          outerRing.scale = [s * energy, s * energy, s * energy];
        }
      };
    });
  };

  if (window.EdgePress3D) {
    registerExtensions(window.EdgePress3D);
  } else {
    window.EdgePress3DQueue = window.EdgePress3DQueue || [];
    window.EdgePress3DQueue.push(registerExtensions);
  }
})();
