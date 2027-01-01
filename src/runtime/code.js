(()=>{
  const engine = window.EdgePress;
  const t = engine.messages({
    en: { copied: "Copied", failed: "Select and copy the code", wrap: "Wrap lines", lines: n => n + (n === 1 ? " line" : " lines"), expand: "Show full code", collapse: "Collapse code" },
    "zh-CN": { copied: "已复制", failed: "请选中并复制代码", wrap: "自动换行", lines: n => n + " 行", expand: "展开全部代码", collapse: "收起代码" },
    "zh-TW": { copied: "已複製", failed: "請選取並複製程式碼", wrap: "自動換行", lines: n => n + " 行", expand: "展開全部程式碼", collapse: "收起程式碼" },
    ja: { copied: "コピーしました", failed: "選択してコピーしてください", wrap: "折り返し", lines: n => n + " 行", expand: "すべて表示", collapse: "折りたたむ" }
  });
  engine.register("code", ".ep-code-block", (block, scope) => {
    const cfg = { wrap: true, collapse: true, lineCount: true, ...(scope.config("code") || {}) };
    const { element, identify, listen, announce } = scope;
    const pre = block.querySelector("pre");
    const code = pre?.querySelector("code");
    const bar = block.querySelector(".ep-code-bar");
    if (!code || !bar) return;
    const button = bar.querySelector("[data-copy-code]");
    const language = bar.querySelector(".ep-code-lang");
    const lines = t.lines((code.textContent.replace(/\n$/, "").match(/\n/g)?.length || 0) + 1);
    const count = element("span", "ep-code-lines", lines);
    const actions = element("div", "ep-code-actions");
    const wrap = element("button", "ep-code-action ep-code-wrap", t.wrap);
    const toggle = element("button", "ep-code-action ep-code-toggle");
    const full = element("button", "ep-code-expand");
    const id = identify(pre, "ep-source");
    const tail = element("span", "ep-code-remainder");
    if (cfg.lineCount !== false) language?.append(count);
    actions.append(wrap);
    if (cfg.collapse !== false) actions.append(toggle);
    bar.append(actions);
    if (cfg.collapse !== false) block.append(full);
    for (const item of [toggle, full, wrap]) item.setAttribute("aria-controls", id);
    let expanded = false, lastWidth, lastLineHeight, lastHeight, lastWrap;
    function show(open) {
      expanded = open;
      if (open) tail.removeAttribute("hidden");
      else tail.setAttribute("hidden", "until-found");
      const hasFold = Boolean(tail.parentNode);
      for (const item of [toggle, full]) {
        item.hidden = !hasFold;
        item.textContent = (open ? t.collapse : t.expand) + (item === full ? " · " + lines : "");
        item.setAttribute("aria-expanded", String(open));
      }
      block.dataset.codeFoldable = String(hasFold);
      block.dataset.codeExpanded = String(open);
      const overflows = pre.scrollWidth > pre.clientWidth + 1;
      block.dataset.codeOverflow = String(overflows);
      pre.tabIndex = overflows ? 0 : -1;
    }
    function join() {
      if (!tail.parentNode) return;
      tail.replaceWith(...tail.childNodes);
      code.normalize();
    }

    // Split a DOM Range at a rendered line boundary. Keep syntax highlighting,
    // the original newlines, full clipboard text and find-in-page support.
    function measure() {
      const width = pre.clientWidth, height = window.innerHeight;
      if (!width) return;
      const style = getComputedStyle(pre);
      const lineHeight = parseFloat(style.lineHeight);
      const wrapping = block.dataset.codeWrap;
      if (lastWidth === width && lastLineHeight === lineHeight && lastHeight === height && lastWrap === wrapping) return;
      lastWidth = width; lastHeight = height; lastLineHeight = lineHeight; lastWrap = wrapping;
      join();
      const rows = cfg.collapse === false
        ? 0
        : (Number(cfg.previewLines) || parseInt(style.getPropertyValue("--ep-code-preview-lines"), 10) || Math.max(6, Math.floor(height * .42 / lineHeight)));
      const limit = rows * lineHeight;
      if (rows > 0 && code.getBoundingClientRect().height > limit + lineHeight * 2) {
        const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        const edge = code.getBoundingClientRect().top + limit;
        while (walker.nextNode()) {
          const text = walker.currentNode;
          range.selectNodeContents(text);
          if (range.getBoundingClientRect().bottom <= edge) continue;
          let lo = 0, hi = text.length;
          while (lo < hi) {
            const mid = (lo + hi + 1) >>> 1;
            range.setEnd(text, mid);
            if (range.getBoundingClientRect().bottom <= edge) lo = mid;
            else hi = mid - 1;
          }
          if (lo && /[\uD800-\uDBFF]/.test(text.data[lo - 1])) lo--;
          if (lo && text.data[lo - 1] === "\n") lo--;
          range.selectNodeContents(code);
          range.setStart(text, lo);
          tail.append(range.extractContents());
          code.append(tail);
          break;
        }
      }
      show(expanded);
    }
    function setWrap(next) {
      block.dataset.codeWrap = String(next);
      wrap.setAttribute("aria-pressed", String(next));
      measure();
    }
    function change() {
      const above = bar.getBoundingClientRect().top;
      show(!expanded);
      if (!expanded || document.activeElement === full) {
        toggle.focus({ preventScroll: true });
        if (above < 0 || bar.getBoundingClientRect().top < above - 1 || !expanded) block.scrollIntoView({ block: "start" });
      }
    }
    listen(wrap, "click", () => setWrap(block.dataset.codeWrap !== "true"));
    listen(toggle, "click", change);
    listen(full, "click", change);
    listen(tail, "beforematch", () => show(true));
    scope.resize(pre, () => scope.frame(measure));
    listen(window, "resize", () => scope.frame(measure));
    setWrap(cfg.wrap !== false && getComputedStyle(block).getPropertyValue("--ep-code-wrap").trim() !== "off");
    if (button) {
      actions.append(button);
      button.hidden = false;
      const label = button.querySelector(".ep-code-copy-label");
      const icon = button.querySelector(".ep-icon");
      const initial = label.textContent;
      let cancel, pending;
      const reset = () => {
        delete button.dataset.copyState;
        label.textContent = initial;
        if (icon) icon.className = "ep-icon ti ti-copy";
      };
      scope.cleanup(reset);
      listen(button, "click", async () => {
        if (pending) return;
        pending = true;
        cancel?.();
        let success = false;
        try { await navigator.clipboard.writeText(code.textContent); success = true; }
        catch {
          show(true);
          const range = document.createRange();
          range.selectNodeContents(code);
          const selection = window.getSelection();
          selection?.removeAllRanges();
          selection?.addRange(range);
        } finally { pending = false; }
        if (scope.signal.aborted) return;
        const state = success ? "copied" : "failed";
        button.dataset.copyState = state;
        if (icon) icon.className = "ep-icon ti ti-" + (success ? "check" : "alert-circle");
        label.textContent = t[state];
        announce(t[state]);
        cancel = scope.timeout(reset, Number(getComputedStyle(block).getPropertyValue("--ep-feedback-ms")) || 2400);
      });
    }
    return () => {
      join();
      count.remove();
      if (button) { button.hidden = true; bar.append(button); }
      actions.remove();
      full.remove();
      pre.removeAttribute("tabindex");
      delete block.dataset.codeExpanded;
      delete block.dataset.codeWrap;
    };
  });
})();
