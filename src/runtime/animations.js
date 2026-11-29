(() => {
  const groups = new Map();
  const properties = new WeakMap();
  const lifetime = new AbortController();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function springLinear(easing, owner, id, property) {
    const match = String(easing || "").match(/^spring\(([^)]*)\)$/i);
    if (!match) return String(easing || "ease");
    const values = match[1].split(",").map((value) => Number(value.trim()));
    if (values.length !== 4 || values.some((value) => !Number.isFinite(value))) {
      owner.dispatchEvent(new CustomEvent("ep:animationerror", { bubbles: true, detail: { id, property, message: "Spring easing requires mass, stiffness, damping, and velocity." } }));
      return "ease-out";
    }
    const [massValue, stiffnessValue, dampingValue, velocityValue] = values;
    if (massValue <= 0 || stiffnessValue <= 0 || dampingValue < 0) {
      owner.dispatchEvent(new CustomEvent("ep:animationerror", { bubbles: true, detail: { id, property, message: "Spring mass and stiffness must be positive; damping cannot be negative." } }));
      return "ease-out";
    }
    if (typeof CSS === "undefined" || typeof CSS.supports !== "function" || !CSS.supports("animation-timing-function", "linear(0, 1)")) {
      owner.dispatchEvent(new CustomEvent("ep:animationerror", { bubbles: true, detail: { id, property, message: "This browser cannot play spring easing; ease-out is used instead." } }));
      return "ease-out";
    }

    const mass = clamp(massValue, 0.05, 20);
    const stiffness = clamp(stiffnessValue, 1, 2000);
    const damping = clamp(dampingValue, 0, 300);
    const velocity = clamp(velocityValue, -100, 100);
    const naturalFrequency = Math.sqrt(stiffness / mass);
    const ratio = damping / (2 * Math.sqrt(stiffness * mass));
    const sample = (time) => {
      if (ratio < 0.9999) {
        const dampedFrequency = naturalFrequency * Math.sqrt(1 - ratio * ratio);
        const b = (velocity - ratio * naturalFrequency) / dampedFrequency;
        const decay = Math.exp(-ratio * naturalFrequency * time);
        const cosine = Math.cos(dampedFrequency * time);
        const sine = Math.sin(dampedFrequency * time);
        const offset = decay * (-cosine + b * sine);
        const derivative = decay * (ratio * naturalFrequency * (cosine - b * sine) + dampedFrequency * (sine + b * cosine));
        return [1 + offset, derivative];
      }
      if (ratio <= 1.0001) {
        const b = velocity - naturalFrequency;
        const decay = Math.exp(-naturalFrequency * time);
        const offset = decay * (-1 + b * time);
        return [1 + offset, decay * (b + naturalFrequency - naturalFrequency * b * time)];
      }
      const root = Math.sqrt(ratio * ratio - 1);
      const first = -naturalFrequency * (ratio - root);
      const second = -naturalFrequency * (ratio + root);
      const a = (velocity + second) / (first - second);
      const b = -1 - a;
      const firstTerm = a * Math.exp(first * time);
      const secondTerm = b * Math.exp(second * time);
      return [1 + firstTerm + secondTerm, first * firstTerm + second * secondTerm];
    };

    const step = 1 / 240;
    let duration = 0;
    let settled = 0;
    for (let time = step; time <= 8; time += step) {
      const [position, speed] = sample(time);
      if (Math.abs(1 - position) < 0.008 && Math.abs(speed) < 0.04) settled += 1;
      else settled = 0;
      if (settled >= 12) { duration = time; break; }
    }
    if (!duration) duration = clamp((Math.PI * 4) / Math.max(0.1, naturalFrequency), 0.35, 8);
    const stops = [];
    const count = 32;
    for (let index = 0; index <= count; index++) {
      const progress = index / count;
      const position = index === count ? 1 : sample(progress * duration)[0];
      stops.push((Number.isFinite(position) ? position : progress).toFixed(4) + (index ? " " + (progress * 100).toFixed(2) + "%" : ""));
    }
    const curve = "linear(" + stops.join(", ") + ")";
    if (CSS.supports("animation-timing-function", curve)) return curve;
    owner.dispatchEvent(new CustomEvent("ep:animationerror", { bubbles: true, detail: { id, property, message: "The generated spring curve is unsupported; ease-out is used instead." } }));
    return "ease-out";
  }

  function targetsFor(spec, owner) {
    if (!spec || spec === "self") return [owner];
    if (spec === "parent") return owner.parentElement ? [owner.parentElement] : [];
    if (spec === "component") {
      const component = owner.closest("[data-ep-component]");
      return component ? [component] : [];
    }
    if (typeof spec === "object") {
      if (spec.id) return targetsFor("#" + String(spec.id).replace(/^#/, ""), owner);
      if (spec.selector) {
        const root = spec.scope === "component" ? owner.closest("[data-ep-component]") : document;
        try { return root ? [...root.querySelectorAll(spec.selector)] : []; } catch { return []; }
      }
    }
    const value = String(spec);
    if (value.startsWith("#")) {
      const found = document.getElementById(value.slice(1));
      return found ? [found] : [];
    }
    try { return [...document.querySelectorAll(value)]; } catch { return []; }
  }

  function collectTracks(config, offset = 0, output = []) {
    const timeline = config.timeline || config;
    const base = Number(timeline.offset ?? offset) || 0;
    for (const track of timeline.tracks || []) output.push({ ...track, start: base + (Number(track.start) || 0), duration: Number(track.duration) || Number(timeline.duration) || undefined });
    for (const child of timeline.children || []) collectTracks(child, base + (Number(child.offset) || 0), output);
    return output;
  }

  function progressOf(driver, target) {
    const container = driver.container && driver.container !== "window"
      ? document.querySelector(driver.container)
      : null;
    const scroll = container ? container.scrollTop : window.scrollY;
    let start = Number(driver.start);
    let end = Number(driver.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      const rect = target.getBoundingClientRect();
      const viewport = container ? container.clientHeight : window.innerHeight;
      const scrollStart = container ? container.scrollTop : window.scrollY;
      const elementTop = container ? rect.top - container.getBoundingClientRect().top + scrollStart : rect.top + scrollStart;
      const resolvePoint = (value, fallback) => {
        if (typeof value === "number" && Number.isFinite(value)) return value;
        const [elementEdge = "top", viewportEdge = "bottom"] = String(value || fallback).toLowerCase().split(/\s+/);
        const elementOffset = elementEdge === "bottom" ? target.offsetHeight : elementEdge === "center" ? target.offsetHeight / 2 : 0;
        const viewportOffset = viewportEdge === "top" ? 0 : viewportEdge === "center" ? viewport / 2 : viewport;
        return elementTop + elementOffset - viewportOffset;
      };
      start = resolvePoint(driver.start, "top bottom");
      end = resolvePoint(driver.end, "bottom top");
    }
    return clamp((scroll - start) / Math.max(1, end - start), 0, 1);
  }

  function freeze(animation) {
    try { animation.commitStyles?.(); } catch {}
    animation.cancel();
  }

  function rememberProperty(element, property, animation, conflict) {
    const map = properties.get(element) || new Map();
    const previous = map.get(property);
    if (previous && previous !== animation) {
      if (conflict === "pause") {
        previous.pause();
        animation.__edgePressPrevious = previous;
        animation.addEventListener("finish", () => previous.play(), { once: true });
      }
      else if (conflict === "add") {
        try { animation.effect.updateTiming({ composite: "add" }); } catch { freeze(previous); }
      } else if (conflict === "ignore") return false;
      else freeze(previous);
    }
    map.set(property, animation);
    properties.set(element, map);
    return true;
  }

  function makeKeyframes(track, owner, id) {
    return (Array.isArray(track.keyframes) ? track.keyframes : [])
      .map((frame) => {
        const raw = Number(frame.offset ?? frame.at ?? 0);
        const offset = clamp(raw > 1 ? raw / 100 : raw, 0, 1);
        const frameData = { offset, [track.property]: frame.value };
        if (frame.easing) frameData.easing = springLinear(frame.easing, owner, id, track.property);
        if (frame.composite && ["replace", "add", "accumulate"].includes(frame.composite)) frameData.composite = frame.composite;
        return frameData;
      })
      .sort((a, b) => a.offset - b.offset);
  }

  function applyFinal(track, owner) {
    const frame = [...(track.keyframes || [])].sort((a, b) => Number(a.offset ?? a.at ?? 0) - Number(b.offset ?? b.at ?? 0)).at(-1);
    if (!frame) return;
    for (const element of targetsFor(track.target || "self", owner)) {
      if (track.property.startsWith("--") || /^[a-zA-Z][a-zA-Z0-9-]*$/.test(track.property)) element.style.setProperty(track.property, String(frame.value));
    }
  }

  function createGroup(owner, config) {
    const id = owner.dataset.epId;
    const tracks = collectTracks(config);
    const animations = [];
    const timeline = config.timeline || config;
    const duration = Math.max(1, Number(timeline.duration ?? config.duration) || 600);
    const speed = clamp(Number(config.playback?.speed ?? config.speed ?? 1) || 1, 0.05, 20);
    let scrollFrame = 0;
    let targetProgress = 0;
    let currentProgress = 0;
    let disposed = false;
    let animationsCreated = false;
    let motionDriver = null;
    let motionDriverDurationMs = duration / speed;
    let motionDriverInfinite = false;
    const changedStyles = [];

    function setOwnedStyle(element, property, value) {
      const previous = element.style.getPropertyValue(property);
      const priority = element.style.getPropertyPriority(property);
      element.style.setProperty(property, value);
      changedStyles.push({ element, property, previous, priority, applied: element.style.getPropertyValue(property) });
    }

    function createAnimations() {
      if (animationsCreated) return;
      animationsCreated = true;
      for (const track of tracks) {
        if (!/^(?:--[a-zA-Z0-9_-]+|[a-zA-Z][a-zA-Z0-9-]*)$/.test(track.property || "")) continue;
        const keyframes = makeKeyframes(track, owner, id);
        if (keyframes.length < 2) continue;
        const targets = targetsFor(track.target || "self", owner);
        for (let index = 0; index < targets.length; index++) {
          const element = targets[index];
          try {
            const stagger = Number(config.timeline?.stagger || config.stagger) || 0;
            const animation = element.animate(keyframes, {
              duration: Math.max(1, Number(track.duration) || duration) / speed,
              delay: Math.max(0, Number(track.start) + Number(config.delay || 0) + index * stagger) / speed,
              iterations: config.playback?.repeat === "infinite" ? Infinity : Math.max(1, Number(config.playback?.repeat ?? config.repeat) || 1),
              direction: ["normal", "reverse", "alternate", "alternate-reverse"].includes(config.playback?.direction || config.direction) ? (config.playback?.direction || config.direction) : "normal",
              fill: ["none", "forwards", "backwards", "both"].includes(config.playback?.fill || config.fill) ? (config.playback?.fill || config.fill) : "both",
              easing: springLinear(track.easing || config.playback?.easing || config.easing || "ease", owner, id, track.property)
            });
            animation.pause();
            if (!rememberProperty(element, track.property, animation, track.conflict || config.conflict || "replace")) {
              animation.cancel();
              continue;
            }
            animations.push({ animation, element, track });
          } catch (error) {
            owner.dispatchEvent(new CustomEvent("ep:animationerror", { bubbles: true, detail: { id, property: track.property, message: error.message } }));
            applyFinal(track, owner);
          }
        }
      }
      if (animations.length && typeof window.Motion?.animate === "function") {
        const endTimes = animations.map(({ animation }) => Number(animation.effect.getComputedTiming().endTime));
        const cycles = animations.map(({ animation }) => {
          const timing = animation.effect.getTiming();
          return Math.max(0, Number(timing.delay) || 0) + Math.max(1, Number(timing.duration) || duration / speed);
        });
        motionDriverInfinite = endTimes.some((endTime) => !Number.isFinite(endTime));
        motionDriverDurationMs = Math.max(1, ...(motionDriverInfinite ? cycles : endTimes.filter(Number.isFinite)));
        motionDriver = window.Motion.animate(0, 1, {
          duration: motionDriverDurationMs / 1000,
          ease: "linear",
          autoplay: false,
          repeat: motionDriverInfinite ? Infinity : 0,
          onUpdate() {
            const elapsed = Number(motionDriver?.time);
            if (Number.isFinite(elapsed)) setAnimationTime(elapsed * 1000);
          }
        });
        motionDriver.pause();
      }
    }

    function setAnimationTime(timeMs) {
      const elapsed = Math.max(0, Number(timeMs) || 0);
      for (const { animation } of animations) {
        animation.pause();
        const endTime = Number(animation.effect.getComputedTiming().endTime);
        animation.currentTime = Math.min(Number.isFinite(endTime) ? endTime : Infinity, elapsed);
      }
    }

    function seek(progress) {
      const value = clamp(Number(progress) || 0, 0, 1);
      if (!animationsCreated) createAnimations();
      const elapsed = value * duration / speed;
      setAnimationTime(elapsed);
      currentProgress = value;
      if (motionDriver) {
        motionDriver.pause();
        motionDriver.speed = 1;
        motionDriver.time = Math.min(motionDriverDurationMs, elapsed) / 1000;
      }
    }

    function play(direction = "normal") {
      if (reducedMotion.matches) {
        for (const track of tracks) applyFinal(track, owner);
        return;
      }
      if (!animations.length) createAnimations();
      if (motionDriver) {
        if (direction === "reverse") {
          if (Number(motionDriver.time) <= 0) motionDriver.time = motionDriverDurationMs / 1000;
          motionDriver.speed = -1;
        } else if (direction !== "resume") {
          motionDriver.speed = 1;
          motionDriver.time = 0;
        }
        motionDriver.play();
        return;
      }
      for (const { animation } of animations) {
        if (direction === "reverse") animation.reverse();
        else if (direction === "resume") animation.play();
        else { animation.currentTime = 0; animation.play(); }
      }
    }

    function pause() {
      if (motionDriver) {
        motionDriver.pause();
        setAnimationTime(Number(motionDriver.time) * 1000);
      }
      else for (const { animation } of animations) animation.pause();
    }
    function reverse() {
      if (!animationsCreated) createAnimations();
      if (motionDriver) {
        if (Number(motionDriver.time) <= 0) motionDriver.time = motionDriverDurationMs / 1000;
        motionDriver.speed = Number(motionDriver.speed) < 0 ? 1 : -1;
        motionDriver.play();
        return;
      }
      for (const { animation } of animations) {
        if (Number(animation.currentTime) <= 0) animation.currentTime = Number(animation.effect.getComputedTiming().endTime) || duration;
        animation.reverse();
      }
    }

    function updateScroll() {
      if (scrollFrame || disposed) return;
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        const next = progressOf(config.driver, owner);
        targetProgress = next;
        const smoothing = config.driver.scrub === true ? 1 : Number(config.driver.scrub);
        const follow = Number.isFinite(smoothing) && smoothing > 0 ? clamp(1 / smoothing, 0.08, 1) : 1;
        currentProgress += (targetProgress - currentProgress) * follow;
        seek(currentProgress);
        if (Math.abs(targetProgress - currentProgress) > 0.001) updateScroll();
      });
    }

    function attachScroll() {
      if (!config.driver || config.driver.type !== "scroll") return;
      createAnimations();
      const container = config.driver.container && config.driver.container !== "window"
        ? document.querySelector(config.driver.container)
        : window;
      container?.addEventListener("scroll", updateScroll, { passive: true, signal: lifetime.signal });
      window.addEventListener("resize", updateScroll, { passive: true, signal: lifetime.signal });
      if (config.driver.pin) {
        if (getComputedStyle(owner).position !== "sticky") setOwnedStyle(owner, "position", "sticky");
        setOwnedStyle(owner, "top", String(config.driver.pinOffset || "0px"));
      }
      if (config.driver.snap) {
        setOwnedStyle(owner, "scroll-snap-align", "start");
        if (container !== window && container instanceof Element && !container.style.scrollSnapType) setOwnedStyle(container, "scroll-snap-type", "y proximity");
      }
      if (typeof ResizeObserver === "function") {
        group.resizeObserver = new ResizeObserver(updateScroll);
        group.resizeObserver.observe(owner);
        owner.querySelectorAll("img,video").forEach((media) => group.resizeObserver.observe(media));
      }
      updateScroll();
    }

    const group = {
      id,
      owner,
      config,
      tracks,
      animations,
      seek,
      play,
      pause,
      reverse,
      dispose() {
        disposed = true;
        motionDriver?.stop();
        group.resizeObserver?.disconnect();
        group.intersectionObserver?.disconnect();
        group.triggerCleanup?.();
        if (scrollFrame) cancelAnimationFrame(scrollFrame);
        for (const { animation, element, track } of animations) {
          if (animation.__edgePressPrevious?.playState === "paused") animation.__edgePressPrevious.play();
          if (properties.get(element)?.get(track.property) === animation) properties.get(element).delete(track.property);
          animation.cancel();
        }
        for (const { element, property, previous, priority, applied } of changedStyles.reverse()) {
          if (element.style.getPropertyValue(property) !== applied) continue;
          if (previous) element.style.setProperty(property, previous, priority);
          else element.style.removeProperty(property);
        }
        groups.delete(id);
      }
    };
    if (config.driver?.type === "scroll") attachScroll();
    else if (config.trigger?.type === "load") play();
    else if (config.trigger?.type === "enterView" && typeof IntersectionObserver === "function") {
      group.intersectionObserver = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) play();
      }, { threshold: clamp(Number(config.trigger.threshold) || 0.01, 0, 1), rootMargin: config.trigger.rootMargin || "0px" });
      group.intersectionObserver.observe(owner);
    } else if (["click", "hover", "leave", "focus"].includes(config.trigger?.type)) {
      const eventName = { hover: "pointerenter", leave: "pointerleave", focus: "focusin" }[config.trigger.type] || config.trigger.type;
      const handler = (event) => { if (event.target === owner || owner.contains(event.target)) play(); };
      owner.addEventListener(eventName, handler, { signal: lifetime.signal });
      group.triggerCleanup = () => owner.removeEventListener(eventName, handler);
    }
    return group;
  }

  function initialize() {
    for (const owner of document.querySelectorAll("[data-ep-animation]")) {
      try {
        const config = JSON.parse(owner.getAttribute("data-ep-animation"));
        if (!owner.dataset.epId || !config || typeof config !== "object") continue;
        groups.get(owner.dataset.epId)?.dispose();
        groups.set(owner.dataset.epId, createGroup(owner, config));
      } catch { /* An invalid animation never prevents the content from rendering. */ }
    }
  }

  function findGroup(id) {
    if (!id) return null;
    if (groups.has(id)) return groups.get(id);
    const owner = document.querySelector(`[data-ep-id="${CSS.escape(String(id))}"]`);
    return owner ? groups.get(owner.dataset.epId) : null;
  }

  window.EdgePressAnimations = {
    play(id, direction) { findGroup(id)?.play(direction); },
    pause(id) { findGroup(id)?.pause(); },
    reverse(id) { findGroup(id)?.reverse(); },
    seek(id, progress) { findGroup(id)?.seek(progress); },
    seekAll(progress) { for (const group of groups.values()) group.seek(progress); },
    destroy() { for (const group of [...groups.values()]) group.dispose(); }
  };

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const { type, id, progress } = event.data || {};
    if (type === "edgepress:seek") {
      if (id) window.EdgePressAnimations.seek(id, progress);
      else window.EdgePressAnimations.seekAll(progress);
    } else if (type === "edgepress:play") window.EdgePressAnimations.play(id);
    else if (type === "edgepress:pause") window.EdgePressAnimations.pause(id);
    else if (type === "edgepress:reverse") window.EdgePressAnimations.reverse(id);
  }, { signal: lifetime.signal });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true, signal: lifetime.signal });
  else initialize();
  window.addEventListener("pagehide", () => {
    lifetime.abort();
    window.EdgePressAnimations.destroy();
  }, { once: true });
})();
