(() => {
  const nativeEvents = ["click", "dblclick", "pointerenter", "pointerleave", "focusin", "focusout", "keydown", "input", "change", "submit", "load", "ep:statechange"];
  const running = new Map();
  const completed = new WeakMap();
  const observerByNode = new Map();
  const viewportObservers = new Set();
  const layoutMotion = new WeakMap();
  const customByNode = new WeakMap();
  const scrollValues = new WeakMap();
  const lifetime = new AbortController();
  const safeUrl = (value) => /^(?:https?:\/\/|mailto:|tel:|\/|#|\.\/|\.\.\/)/i.test(String(value || ""));

  function readConfigs(node) {
    try {
      const list = JSON.parse(node.getAttribute("data-ep-interactions") || "[]");
      return Array.isArray(list) ? list : [];
    } catch { return []; }
  }

  function allNodes(root = document) {
    return [...root.querySelectorAll("[data-ep-interactions]")];
  }

  function componentRoot(node) {
    return node?.closest?.("[data-ep-component]") || null;
  }

  function resolveTargets(spec, origin) {
    if (!spec || spec === "self") return origin ? [origin] : [];
    if (spec === "parent") return origin?.parentElement ? [origin.parentElement] : [];
    if (spec === "component") return componentRoot(origin) ? [componentRoot(origin)] : [];
    if (typeof spec === "object") {
      if (spec.scope === "component") {
        const root = componentRoot(origin);
        return root ? (spec.selector ? [...root.querySelectorAll(spec.selector)] : [root]) : [];
      }
      if (spec.selector) {
        try { return [...document.querySelectorAll(spec.selector)]; } catch { return []; }
      }
      if (spec.id) return resolveTargets("#" + String(spec.id).replace(/^#/, ""), origin);
    }
    const value = String(spec);
    if (value.startsWith("#")) {
      const node = document.getElementById(value.slice(1));
      return node ? [node] : [];
    }
    if (value.startsWith("component:")) {
      const root = componentRoot(origin);
      if (!root) return [];
      const id = value.slice("component:".length);
      return [...root.querySelectorAll(`[data-ep-id="${CSS.escape(id)}"]`)];
    }
    try { return [...document.querySelectorAll(value)]; } catch { return []; }
  }

  function triggerTargetMatches(target, origin, specification) {
    if (!specification || specification === "self") return origin === target || origin.contains(target);
    const matches = resolveTargets(specification, origin);
    return matches.some((node) => node === target || node.contains(target));
  }

  function compare(left, condition) {
    const right = condition.value;
    switch (condition.operator || "equals") {
      case "notEquals": return String(left) !== String(right);
      case "contains": return String(left ?? "").includes(String(right ?? ""));
      case "greaterThan": return Number(left) > Number(right);
      case "lessThan": return Number(left) < Number(right);
      case "truthy": return Boolean(left);
      case "falsy": return !left;
      default: return String(left) === String(right);
    }
  }

  function conditionMatches(condition, origin) {
    if (!condition || typeof condition !== "object") return Boolean(condition);
    if (condition.type === "media") return matchMedia(String(condition.query || "")).matches;
    const node = resolveTargets(condition.target || "self", origin)[0];
    if (condition.type === "state") return compare(node?.dataset.epState, condition);
    if (condition.type === "checked") return compare(node?.checked, condition);
    if (condition.type === "attribute") return compare(node?.getAttribute(condition.name), condition);
    if (condition.type === "value") return compare(node?.value, condition);
    if (condition.type === "text") return compare(node?.textContent?.trim(), condition);
    return false;
  }

  function conditionsPass(conditions, origin, mode = "all") {
    if (!Array.isArray(conditions) || !conditions.length) return true;
    return mode === "any"
      ? conditions.some((condition) => conditionMatches(condition, origin))
      : conditions.every((condition) => conditionMatches(condition, origin));
  }

  function setVisibility(node, visible) {
    node.hidden = !visible;
    node.setAttribute("aria-hidden", String(!visible));
    if (visible && Object.hasOwn(node.dataset, "epPreviousDisplay")) {
      node.style.display = node.dataset.epPreviousDisplay;
      delete node.dataset.epPreviousDisplay;
    } else if (!visible && getComputedStyle(node).display !== "none") {
      node.dataset.epPreviousDisplay = node.style.display || "";
      node.style.display = "none";
    }
  }

  function safeStyleValue(value) {
    const text = String(value ?? "");
    return !/(?:url\s*\(|expression\s*\(|javascript:|[<>;{}])/i.test(text) ? text : "";
  }

  function actionValue(value, event, origin) {
    const text = String(value ?? "");
    if (text === "{{event.value}}") return event?.target?.value ?? "";
    if (text === "{{event.checked}}") return Boolean(event?.target?.checked);
    if (text === "{{event.key}}") return event?.key ?? "";
    const input = text.match(/^\{\{input:(#[A-Za-z0-9._:-]+)\}\}$/);
    if (input) return document.querySelector(input[1])?.value ?? "";
    return value;
  }

  function cancelLayoutMotion(node) {
    const animation = layoutMotion.get(node);
    if (!animation) return;
    animation.onfinish = null;
    animation.oncancel = null;
    animation.cancel();
    layoutMotion.delete(node);
  }

  function animateLayout(node, from, { duration = 240, opacityFrom, opacityTo, onfinish } = {}) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || typeof node.animate !== "function") {
      onfinish?.();
      return;
    }
    const to = node.getBoundingClientRect();
    const x = from ? from.left - to.left : 0;
    const y = from ? from.top - to.top : 0;
    const individualTranslate = typeof CSS !== "undefined" && CSS.supports?.("translate", "1px 1px");
    const individualScale = typeof CSS !== "undefined" && CSS.supports?.("scale", "1");
    const position = individualTranslate ? "translate" : "transform";
    const moved = from && Math.abs(x) + Math.abs(y) >= 1;
    const resized = from && to.width > 0 && to.height > 0 && (Math.abs(from.width - to.width) >= 1 || Math.abs(from.height - to.height) >= 1);
    const frames = [{}, {}];
    if (moved) {
      frames[0][position] = individualTranslate ? String(x) + "px " + String(y) + "px" : "translate(" + x + "px, " + y + "px)";
      frames[1][position] = individualTranslate ? "0px 0px" : "translate(0, 0)";
    }
    if (resized && individualScale) {
      frames[0].scale = (from.width / to.width) + " " + (from.height / to.height);
      frames[1].scale = "1 1";
    }
    if (opacityFrom !== undefined) frames[0].opacity = opacityFrom;
    if (opacityTo !== undefined) frames[1].opacity = opacityTo;
    if (!moved && !(resized && individualScale) && opacityFrom === undefined) { onfinish?.(); return; }
    cancelLayoutMotion(node);
    try {
      const animation = node.animate(frames, { duration: Math.max(80, Number(duration) || 240), easing: "cubic-bezier(0.2, 0, 0, 1)" });
      layoutMotion.set(node, animation);
      animation.onfinish = () => {
        if (layoutMotion.get(node) !== animation) return;
        layoutMotion.delete(node);
        animation.cancel();
        onfinish?.();
      };
      animation.oncancel = () => { if (layoutMotion.get(node) === animation) layoutMotion.delete(node); };
    } catch { onfinish?.(); }
  }

  function filterCollection(container, action, event, origin) {
    const query = String(actionValue(action.value ?? "{{event.value}}", event, origin) ?? "").trim().toLocaleLowerCase();
    const field = String(action.field || "text");
    const operator = action.operator || "contains";
    const children = [...container.children];
    const before = new Map(children.map((item) => [item, item.getBoundingClientRect()]));
    const wasVisible = new Map(children.map((item) => [item, !item.hidden && item.dataset.epFilterTargetHidden !== "true"]));
    const opacity = new Map(children.map((item) => [item, Number.parseFloat(getComputedStyle(item).opacity) || 1]));
    const nextVisibility = new Map();
    for (const item of children) {
      const attribute = field.startsWith("data-") ? field : "data-" + field;
      const value = field === "text" ? item.textContent : item.getAttribute(attribute);
      const candidate = String(value || "").toLocaleLowerCase();
      const visible = !query || (operator === "equals" ? candidate === query : candidate.includes(query));
      if (!Object.hasOwn(item.dataset, "epFilterOriginalHidden")) item.dataset.epFilterOriginalHidden = String(item.hidden);
      const hidden = !visible || item.dataset.epFilterOriginalHidden === "true";
      nextVisibility.set(item, !hidden);
      item.dataset.epFilterTargetHidden = String(hidden);
      item.setAttribute("aria-hidden", String(hidden));
      item.inert = hidden;
      if (!hidden) item.hidden = false;
      else if (!wasVisible.get(item)) item.hidden = true;
    }
    for (const item of children) {
      const visible = nextVisibility.get(item);
      cancelLayoutMotion(item);
      if (!visible) {
        if (wasVisible.get(item)) {
          item.hidden = false;
          animateLayout(item, null, {
            duration: action.duration || 180,
            opacityFrom: opacity.get(item),
            opacityTo: 0,
            onfinish: () => { if (item.dataset.epFilterTargetHidden === "true") item.hidden = true; }
          });
        }
        continue;
      }
      if (wasVisible.get(item)) animateLayout(item, before.get(item), { duration: action.duration || 240 });
      else animateLayout(item, before.get(item), { duration: action.duration || 200, opacityFrom: opacity.get(item) < 1 ? opacity.get(item) : 0, opacityTo: 1 });
    }
  }

  function sortCollection(container, action) {
    const field = String(action.field || "text");
    const children = [...container.children];
    const before = new Map(children.map((node) => [node, node.getBoundingClientRect()]));
    const sign = action.direction === "desc" ? -1 : 1;
    children.sort((left, right) => {
      const attribute = field.startsWith("data-") ? field : "data-" + field;
      const a = field === "text" ? left.textContent : left.getAttribute(attribute);
      const b = field === "text" ? right.textContent : right.getAttribute(attribute);
      return String(a || "").localeCompare(String(b || ""), document.documentElement.lang || undefined, { numeric: action.numeric !== false, sensitivity: "base" }) * sign;
    });
    children.forEach((node) => container.append(node));
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || typeof Element.prototype.animate !== "function") return;
    for (const node of children) animateLayout(node, before.get(node), { duration: action.duration || 240 });
  }

  async function runAction(action, origin, signal, depth = 0, event = null) {
    if (signal.aborted) throw new DOMException("Interaction cancelled", "AbortError");
    if (depth > 24 || !action || typeof action !== "object") return;
    if (action.type === "branch") {
      const branch = conditionsPass(action.conditions, origin, action.match) ? action.then : action.else;
      await runActions(branch, origin, signal, depth + 1, "serial", event);
      return;
    }
    if (action.type === "group") {
      await runActions(action.actions, origin, signal, depth + 1, action.mode === "parallel" ? "parallel" : "serial", event);
      return;
    }
    if (action.type === "delay") {
      const duration = Math.max(0, Math.min(30000, Number(action.duration) || 0));
      if (!duration) return;
      await new Promise((resolve, reject) => {
        const finish = () => { signal.removeEventListener("abort", abort); resolve(); };
        const abort = () => { clearTimeout(timer); signal.removeEventListener("abort", abort); reject(new DOMException("Interaction cancelled", "AbortError")); };
        const timer = setTimeout(finish, duration);
        signal.addEventListener("abort", abort, { once: true });
      });
      return;
    }
    const targets = resolveTargets(action.target || "self", origin);
    for (const node of targets) {
      if (signal.aborted) throw new DOMException("Interaction cancelled", "AbortError");
      switch (action.type) {
        case "show": setVisibility(node, true); break;
        case "hide": setVisibility(node, false); break;
        case "toggleVisibility": setVisibility(node, node.hidden || getComputedStyle(node).display === "none"); break;
        case "setState":
          node.dataset.epState = String(action.state || "default");
          node.dispatchEvent(new CustomEvent("ep:statechange", { bubbles: true, detail: { state: node.dataset.epState } }));
          break;
        case "toggleState":
          node.dataset.epState = node.dataset.epState === String(action.state || "expanded") ? String(action.fallback || "default") : String(action.state || "expanded");
          node.dispatchEvent(new CustomEvent("ep:statechange", { bubbles: true, detail: { state: node.dataset.epState } }));
          break;
        case "setText": node.textContent = String(actionValue(action.value ?? "", event, origin)); break;
        case "setData": window.EdgePressData?.set(String(action.key || "value"), actionValue(action.value ?? "", event, origin)); break;
        case "filter": filterCollection(node, action, event, origin); break;
        case "sort": sortCollection(node, action); break;
        case "setStyle":
          for (const [property, value] of Object.entries(action.values || {})) {
            const cssProperty = property.startsWith("--") ? property : property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
            if (/^(?:--[a-zA-Z0-9_-]+|[a-zA-Z][a-zA-Z0-9-]*)$/.test(cssProperty)) node.style.setProperty(cssProperty, safeStyleValue(value));
          }
          break;
        case "setAttribute":
          if (/^(?:aria-[a-z-]+|data-[a-z0-9_-]+|title|value|placeholder)$/.test(action.name)) node.setAttribute(action.name, String(actionValue(action.value ?? "", event, origin)));
          break;
        case "focus": node.focus?.({ preventScroll: true }); break;
        case "scrollTo": node.scrollIntoView?.({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : (action.behavior || "smooth"), block: action.block || "start" }); break;
        case "playAnimation": window.EdgePressAnimations?.play(node.dataset.epId, action.direction || "normal"); break;
        case "pauseAnimation": window.EdgePressAnimations?.pause(node.dataset.epId); break;
        case "reverseAnimation": window.EdgePressAnimations?.reverse(node.dataset.epId); break;
        case "dispatch":
          if (/^[a-z][a-z0-9:_-]{0,60}$/i.test(action.name || "")) node.dispatchEvent(new CustomEvent(action.name, { bubbles: true, detail: action.detail ?? null }));
          break;
        case "navigate": if (safeUrl(action.url)) window.location.assign(String(action.url)); break;
        case "submit": node.form?.requestSubmit?.(); break;
        case "module": {
          const handler = window.EdgePressModules?.[action.name];
          if (typeof handler === "function") await handler({ action, element: node, origin, signal });
          break;
        }
      }
      if (action.then) await runActions(action.then, origin, signal, depth + 1, "serial", event);
    }
  }

  async function runActions(actions, origin, signal, depth = 0, mode = "serial", event = null) {
    if (!Array.isArray(actions)) return;
    if (actions.length > 100) throw new Error("An interaction cannot run more than 100 actions");
    if (mode === "parallel") {
      await Promise.all(actions.map((action) => runAction(action, origin, signal, depth + 1, event)));
      return;
    }
    for (const action of actions) await runAction(action, origin, signal, depth + 1, event);
  }

  function matchesEvent(config, event, origin) {
    const trigger = config.trigger || {};
    const aliases = { hover: "pointerenter", leave: "pointerleave", focus: "focusin", blur: "focusout", view: "enterView", statechange: "ep:statechange" };
    if (trigger.type === "custom" ? trigger.name !== event.type : (aliases[trigger.type] || trigger.type) !== event.type) return false;
    if (!triggerTargetMatches(event.target, origin, trigger.target)) return false;
    if (trigger.key && event.key !== trigger.key) return false;
    if (trigger.type === "change" && trigger.value !== undefined && !compare(event.target.value, { value: trigger.value, operator: trigger.operator })) return false;
    return conditionsPass(config.conditions || trigger.conditions, origin, config.match || "all");
  }

  function invoke(origin, config, event, index = 0) {
    if (event && (event.__epDepth || 0) > 12) return;
    const identity = config.id || ("interaction-" + index);
    if (config.once && completed.get(origin)?.has(identity)) return;
    const key = (origin.dataset.epId || "element") + ":" + identity;
    running.get(key)?.abort();
    const controller = new AbortController();
    running.set(key, controller);
    if (config.once) {
      const set = completed.get(origin) || new Set();
      set.add(identity);
      completed.set(origin, set);
    }
    if (event) event.__epDepth = (event.__epDepth || 0) + 1;
    runActions(config.actions, origin, controller.signal, 0, "serial", event)
      .catch((error) => { controller.abort(); if (error?.name !== "AbortError") origin.dispatchEvent(new CustomEvent("ep:interactionerror", { bubbles: true, detail: { id: config.id || "", message: error.message } })); })
      .finally(() => { if (running.get(key) === controller) running.delete(key); });
  }

  for (const type of nativeEvents) {
    document.addEventListener(type, (event) => {
      for (const origin of event.composedPath().filter((node) => node instanceof Element && node.hasAttribute("data-ep-interactions"))) {
        for (const [index, config] of readConfigs(origin).entries()) if (matchesEvent(config, event, origin)) invoke(origin, config, event, index);
      }
    }, { signal: lifetime.signal, capture: ["pointerenter", "pointerleave", "load"].includes(type) });
  }

  function watchViewportTriggers() {
    for (const [node, record] of observerByNode) {
      if (!node.isConnected) {
        record.observer.disconnect();
        viewportObservers.delete(record.observer);
        observerByNode.delete(node);
      }
    }
    for (const origin of allNodes()) {
      const triggers = readConfigs(origin).map((config, index) => ({ config, index })).filter(({ config }) => ["enterView", "leaveView"].includes(config.trigger?.type));
      const signature = JSON.stringify(triggers);
      const previous = observerByNode.get(origin);
      if (!triggers.length || typeof IntersectionObserver !== "function") {
        if (previous) { previous.observer.disconnect(); viewportObservers.delete(previous.observer); observerByNode.delete(origin); }
        continue;
      }
      if (previous?.signature === signature) continue;
      previous?.observer.disconnect();
      if (previous) viewportObservers.delete(previous.observer);
      const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) for (const { config, index } of triggers) {
          if (config.trigger.type === (entry.isIntersecting ? "enterView" : "leaveView")) invoke(origin, config, null, index);
        }
      }, { threshold: 0.01 });
      observer.observe(origin);
      viewportObservers.add(observer);
      observerByNode.set(origin, { observer, signature });
    }
  }

  function bindCustomTriggers() {
    for (const origin of allNodes()) {
      const bound = customByNode.get(origin) || new Map();
      const wanted = new Map();
      for (const [index, config] of readConfigs(origin).entries()) if (config.trigger?.type === "custom" && /^[a-z][a-z0-9:_-]{0,60}$/i.test(config.trigger.name || "")) {
        const name = config.trigger.name;
        const key = name + ":" + String(config.id || index);
        wanted.set(key, { name, config, index, signature: JSON.stringify(config) });
      }
      for (const [key, record] of bound) if (!wanted.has(key) || wanted.get(key).signature !== record.signature) {
        origin.removeEventListener(record.name, record.handler);
        bound.delete(key);
      }
      for (const [key, record] of wanted) {
        if (bound.has(key)) continue;
        const handler = (event) => { if (matchesEvent(record.config, event, origin)) invoke(origin, record.config, event, record.index); };
        origin.addEventListener(record.name, handler, { signal: lifetime.signal });
        bound.set(key, { ...record, handler });
      }
      customByNode.set(origin, bound);
    }
  }

  let scrollFrame = 0;
  function runScrollTriggers() {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      for (const origin of allNodes()) for (const [index, config] of readConfigs(origin).entries()) {
        if (config.trigger?.type !== "scroll" || !conditionsPass(config.conditions || config.trigger.conditions, origin, config.match || "all")) continue;
        const rect = origin.getBoundingClientRect();
        const threshold = Math.min(1, Math.max(0, Number(config.trigger.threshold ?? 0.5)));
        const progress = rect.height > 0 ? Math.min(1, Math.max(0, (innerHeight - rect.top) / (innerHeight + rect.height))) : 0;
        const key = config.id || ("interaction-" + index);
        const values = scrollValues.get(origin) || new Map();
        const previous = values.get(key);
        values.set(key, progress);
        scrollValues.set(origin, values);
        const direction = config.trigger.direction || "both";
        if (previous === undefined) continue;
        const crossedForward = previous < threshold && progress >= threshold;
        const crossedBackward = previous >= threshold && progress < threshold;
        if ((crossedForward && direction !== "backward") || (crossedBackward && direction !== "forward")) invoke(origin, config, { type: "scroll", target: origin, progress }, index);
      }
    });
  }

  function runInitial() {
    for (const origin of allNodes()) for (const [index, config] of readConfigs(origin).entries()) {
      if (config.trigger?.type === "load" && conditionsPass(config.conditions, origin, config.match)) invoke(origin, config, null, index);
    }
    watchViewportTriggers();
    bindCustomTriggers();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", runInitial, { once: true, signal: lifetime.signal });
  else runInitial();
  const observer = new MutationObserver(() => { watchViewportTriggers(); bindCustomTriggers(); });
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-ep-interactions"] });
  window.addEventListener("scroll", runScrollTriggers, { passive: true, signal: lifetime.signal });
  window.addEventListener("pagehide", () => {
    lifetime.abort();
    if (scrollFrame) cancelAnimationFrame(scrollFrame);
    observer.disconnect();
    for (const viewportObserver of viewportObservers) viewportObserver.disconnect();
    viewportObservers.clear();
    observerByNode.clear();
    for (const item of running.values()) item.abort();
    running.clear();
  }, { once: true });
})();
