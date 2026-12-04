(() => {
  if (window.parent === window) return;
  let editing = true;
  let selected = null;
  let gesture = null;
  let markdownEdit = null;
  let overlay;
  let handle;
  const announce = (message) => window.parent.postMessage(message, location.origin);

  function ensureOverlay() {
    if (overlay) return;
    const style = document.createElement("style");
    style.dataset.edgepressEditor = "true";
    style.textContent = `
      [data-ep-editor-selected]{outline:2px solid #3c7657!important;outline-offset:2px!important;cursor:move!important}
      [data-ep-editor-editing]{outline:2px solid #2863c7!important;outline-offset:2px!important;cursor:text!important}
      #ep-editor-overlay{position:fixed;z-index:2147483646;pointer-events:none;border:1px solid #3c7657;box-sizing:border-box}
      #ep-editor-overlay::before{content:attr(data-label);position:absolute;inset-block-start:-20px;inset-inline-start:-1px;max-width:220px;padding:1px 5px;background:#315f4a;color:#fff;font:11px/18px system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #ep-editor-resize{position:absolute;inset-inline-end:-6px;inset-block-end:-6px;width:12px;height:12px;border:2px solid #fff;border-radius:50%;background:#315f4a;pointer-events:auto;cursor:nwse-resize}
    `;
    document.head.append(style);
    overlay = document.createElement("div"); overlay.id = "ep-editor-overlay";
    handle = document.createElement("button"); handle.type = "button"; handle.id = "ep-editor-resize"; handle.setAttribute("aria-label", "Resize element");
    overlay.append(handle); document.body.append(overlay);
    handle.addEventListener("pointerdown", startResize);
  }

  function placeOverlay() {
    if (!selected || !overlay) return;
    const rect = selected.getBoundingClientRect();
    overlay.hidden = rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth;
    if (overlay.hidden) return;
    overlay.style.left = `${rect.left}px`; overlay.style.top = `${rect.top}px`;
    overlay.style.width = `${rect.width}px`; overlay.style.height = `${rect.height}px`;
    overlay.dataset.label = `${selected.dataset.epType || "element"} #${selected.dataset.epId || ""}`;
  }

  function select(node) {
    if (!node || node.id === "ep-editor-overlay" || node.closest("#ep-editor-overlay")) return;
    ensureOverlay();
    selected?.removeAttribute("data-ep-editor-selected");
    selected = node;
    selected.setAttribute("data-ep-editor-selected", "true");
    placeOverlay();
    announce({ type: "edgepress:select", id: selected.dataset.epId, elementType: selected.dataset.epType });
  }

  function blockFromEvent(event) {
    const path = event.composedPath?.() || [event.target];
    return path.find((node) => node instanceof Element && node.matches("[data-ep-id]") && !node.closest("#ep-editor-overlay"));
  }

  function safeMarkdownHref(value) {
    const href = String(value || "").trim();
    return /^(?:https?:\/\/|\/|#|mailto:|tel:|\.\/|\.\.\/)/i.test(href) && !/[\s)]/.test(href) ? href : "";
  }

  function serializeInlineMarkdown(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = node.tagName.toLowerCase();
    if (tag === "br") return node.dataset.epBlockSeparator === "true" ? "\n\n" : "  \n";
    if (tag === "img") {
      const src = safeMarkdownHref(node.getAttribute("src"));
      const alt = node.getAttribute("alt") || "";
      return src ? `![${alt}](${src})` : alt;
    }
    const body = [...node.childNodes].map(serializeInlineMarkdown).join("");
    if (["strong", "b"].includes(tag)) return `**${body}**`;
    if (["em", "i"].includes(tag)) return `*${body}*`;
    if (["del", "s", "strike"].includes(tag)) return `~~${body}~~`;
    if (tag === "code") {
      const content = node.textContent || "";
      const ticks = "`".repeat(Math.max(1, ...[...content.matchAll(/`+/g)].map((match) => match[0].length + 1)));
      const padding = /^`|`$|^\s|\s$/.test(content) ? " " : "";
      return `${ticks}${padding}${content}${padding}${ticks}`;
    }
    if (tag === "a") {
      const href = safeMarkdownHref(node.getAttribute("href"));
      return href ? `[${body}](${href})` : body;
    }
    return body;
  }

  function serializeMarkdownInlineBlock(node) {
    const tag = node.tagName.toLowerCase();
    const heading = /^h([1-4])$/.exec(tag);
    const body = [...node.childNodes].map(serializeInlineMarkdown).join("");
    if (heading) return `${"#".repeat(Number(heading[1]))} ${body}`;
    if (tag === "p") return body;
    return null;
  }

  function insertMarkdownBreak(node, splitBlock) {
    const doc = node.ownerDocument;
    const selection = doc.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : doc.createRange();
    if (!selection?.rangeCount || !node.contains(range.startContainer)) {
      range.selectNodeContents(node);
      range.collapse(false);
    }
    range.deleteContents();
    const br = doc.createElement("br");
    if (splitBlock) br.dataset.epBlockSeparator = "true";
    range.insertNode(br);
    range.setStartAfter(br);
    range.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  function startMarkdownInlineEdit(node) {
    const source = serializeMarkdownInlineBlock(node);
    if (source === null) return false;
    const session = { node, source, html: node.innerHTML, cancelled: false, finished: false, finish: null };
    markdownEdit = session;
    node.dataset.epEditorEditing = "markdown";
    node.contentEditable = "true";
    node.focus();

    const onKeyDown = (event) => {
      if (event.key === "/" && node.tagName.toLowerCase() === "p" && !(node.textContent || "").trim()) {
        event.preventDefault();
        announce({ type: "edgepress:slash-command", id: node.dataset.epId });
        return;
      }
      if (event.key !== "Enter") return;
      event.preventDefault();
      insertMarkdownBreak(node, /^h[1-4]$/.test(node.tagName.toLowerCase()) || !event.shiftKey);
    };
    const finish = () => {
      if (session.finished) return;
      session.finished = true;
      node.removeAttribute("contenteditable");
      node.removeAttribute("data-ep-editor-editing");
      node.removeEventListener("keydown", onKeyDown);
      if (markdownEdit === session) markdownEdit = null;
      if (!session.cancelled) {
        const next = serializeMarkdownInlineBlock(node);
        if (next !== null && next !== session.source) announce({ type: "edgepress:markdown-source", id: node.dataset.epId, source: next });
      }
      placeOverlay();
    };
    session.finish = finish;
    node.addEventListener("keydown", onKeyDown);
    node.addEventListener("blur", finish, { once: true });
    return true;
  }

  document.addEventListener("click", (event) => {
    if (!editing) return;
    const node = blockFromEvent(event);
    if (!node) return;
    if (event.target.closest?.("a")) event.preventDefault();
    select(node);
  }, true);

  document.addEventListener("dblclick", (event) => {
    if (!editing) return;
    const node = blockFromEvent(event);
    if (node?.dataset.epType === "markdown") {
      event.preventDefault();
      select(node);
      if (startMarkdownInlineEdit(node)) return;
      announce({ type: "edgepress:markdown-edit", id: node.dataset.epId });
      return;
    }
    if (!node || !["heading", "text", "button", "link"].includes(node.dataset.epType)) return;
    event.preventDefault();
    select(node);
    node.setAttribute("data-ep-editor-editing", "true");
    node.contentEditable = "plaintext-only";
    node.focus();
    const finish = () => {
      node.contentEditable = "false";
      node.removeAttribute("data-ep-editor-editing");
      announce({ type: "edgepress:text", id: node.dataset.epId, text: node.textContent || "" });
      node.removeEventListener("blur", finish);
      placeOverlay();
    };
    node.addEventListener("blur", finish, { once: true });
  }, true);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (markdownEdit && markdownEdit.node.contains(event.target)) {
        const session = markdownEdit;
        event.preventDefault();
        event.stopImmediatePropagation();
        session.cancelled = true;
        session.node.innerHTML = session.html;
        session.finish();
        session.node.blur();
        return;
      }
      if (event.target.isContentEditable) event.target.blur();
      announce({ type: "edgepress:escape" });
      return;
    }
    const target = event.target;
    const editingText = target.isContentEditable || target.closest?.("input,textarea,select,[contenteditable]:not([contenteditable='false'])");
    if (!editing || !selected || editingText || target.closest?.("button")) return;
    const command = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (command && (["s", "z", "y", "k"].includes(key) || (key === "n" && event.altKey))) {
      event.preventDefault();
      announce({ type: "edgepress:shortcut", key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, shiftKey: event.shiftKey });
    } else if ((event.key === "Delete" || event.key === "Backspace") && !command) {
      event.preventDefault();
      announce({ type: "edgepress:delete", id: selected.dataset.epId });
    } else if (command && key === "d") {
      event.preventDefault();
      announce({ type: "edgepress:duplicate", id: selected.dataset.epId });
    }
  }, true);

  document.addEventListener("pointerdown", (event) => {
    if (!editing || event.button !== 0 || event.target.closest?.("#ep-editor-overlay")) return;
    if (event.target.isContentEditable || event.target.closest?.('[contenteditable="true"]')) return;
    const node = blockFromEvent(event);
    if (!node || event.target.closest?.("input,textarea,select,video,audio,button[contenteditable]")) return;
    select(node);
    gesture = { node, pointer: event.pointerId, x: event.clientX, y: event.clientY, mode: "move", started: false };
  }, true);

  document.addEventListener("pointermove", (event) => {
    if (!gesture || gesture.pointer !== event.pointerId) { placeOverlay(); return; }
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (!gesture.started && Math.hypot(dx, dy) < 4) return;
    gesture.started = true;
    event.preventDefault();
    if (gesture.mode === "resize") {
      const width = Math.max(24, gesture.width + dx), height = Math.max(18, gesture.height + dy);
      gesture.node.style.width = `${width}px`; gesture.node.style.height = `${height}px`;
    } else {
      gesture.node.style.translate = `${dx}px ${dy}px`;
    }
    placeOverlay();
  }, { passive: false, capture: true });

  document.addEventListener("pointerup", (event) => {
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    const current = gesture;
    gesture = null;
    if (!current.started) return;
    if (current.mode === "resize") {
      announce({ type: "edgepress:resize", id: current.node.dataset.epId, width: current.node.style.width, height: current.node.style.height });
    } else {
      current.node.style.translate = "none";
      announce({ type: "edgepress:move", id: current.node.dataset.epId, x: dx, y: dy });
    }
    placeOverlay();
  }, true);

  function startResize(event) {
    if (!editing || !selected) return;
    event.preventDefault(); event.stopPropagation();
    const rect = selected.getBoundingClientRect();
    gesture = { node: selected, pointer: event.pointerId, x: event.clientX, y: event.clientY, width: rect.width, height: rect.height, mode: "resize", started: true };
    handle.setPointerCapture?.(event.pointerId);
  }

  for (const type of ["scroll", "resize"]) window.addEventListener(type, placeOverlay, { passive: true });
  document.addEventListener("ep:animationerror", (event) => announce({ type: "edgepress:animationerror", message: event.detail?.message || "Animation error" }));

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    if (event.data?.type === "edgepress:mode") {
      editing = event.data.mode !== "preview";
      if (overlay) overlay.hidden = !editing;
      if (selected) selected.removeAttribute("data-ep-editor-selected");
      if (!editing) selected = null;
    }
    if (event.data?.type === "edgepress:select") {
      const node = [...document.querySelectorAll("[data-ep-id]")].find((item) => item.dataset.epId === event.data.id);
      if (node) select(node);
    }
  });
})();
