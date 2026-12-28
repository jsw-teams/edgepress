(() => {
  if (typeof window === "undefined") return;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement?.getAttribute("data-ep-data-saver") === "low";

  function spring({ from = 0, target = 1, velocity = 0, stiffness = 180, damping = 24, mass = 1, epsilon = 0.001 } = {}) {
    let position = Number(from) || 0;
    let speed = Number(velocity) || 0;
    stiffness = clamp(Number(stiffness) || 180, 1, 2000);
    damping = clamp(Number(damping) || 24, 0, 200);
    mass = clamp(Number(mass) || 1, 0.05, 20);
    return (elapsed = 1 / 60, next = target) => {
      const duration = clamp(Number(elapsed) || 0, 0, 0.08);
      const steps = Math.max(1, Math.ceil(duration * 120));
      const dt = duration / steps;
      next = Number(next) || 0;
      for (let index = 0; index < steps; index++) {
        const acceleration = ((next - position) * stiffness - speed * damping) / mass;
        speed += acceleration * dt;
        position += speed * dt;
      }
      if (Math.abs(next - position) < epsilon && Math.abs(speed) < epsilon) {
        position = next;
        speed = 0;
      }
      return { value: position, velocity: speed, settled: position === next && speed === 0 };
    };
  }

  function stagger(container, { step = 55, max = 600 } = {}) {
    const children = [...(container?.children || [])];
    children.forEach((child, index) => child.setAttribute("data-ep-motion-delay", String(Math.min(max, Math.max(0, index * step)))));
    return () => children.forEach((child) => child.removeAttribute("data-ep-motion-delay"));
  }

  function reveal(root = document) {
    const targets = [...root.querySelectorAll?.('[data-ep-motion]:not([data-ep-motion="none"])') || []];
    if (reduced() || typeof IntersectionObserver === "undefined") {
      targets.forEach((target) => target.classList.add("is-inview"));
      return () => {};
    }
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) {
        const delay = Math.max(0, Number(entry.target.getAttribute("data-ep-motion-delay")) || 0);
        if (delay) entry.target.style.transitionDelay = `${delay}ms`;
        entry.target.classList.add("is-inview");
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.08, rootMargin: "0px 0px -4% 0px" });
    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }

  function bindScroll(element, property = "--ep-scroll-p") {
    if (!element?.getBoundingClientRect || typeof window.addEventListener !== "function") return () => {};
    if (property === "--ep-scroll-p" && globalThis.CSS?.supports?.("animation-timeline: view()")) {
      element.setAttribute("data-ep-scroll-linked", "true");
      return () => element.removeAttribute("data-ep-scroll-linked");
    }
    let frame = 0;
    const update = () => {
      frame = 0;
      const viewport = Math.max(1, window.innerHeight || 1);
      const box = element.getBoundingClientRect();
      const progress = reduced() ? 1 : clamp((viewport - box.top) / (viewport + Math.max(1, box.height)), 0, 1);
      element.style.setProperty(property, progress.toFixed(4));
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(element);
    schedule();
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }

  Object.defineProperty(window, "EdgePressMotion", {
    configurable: true,
    value: Object.freeze({ spring, stagger, reveal, bindScroll })
  });
})();
