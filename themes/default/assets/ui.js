(() => {
  const language = (document.documentElement.lang || "en").toLowerCase().split("-")[0];
  const strings = language === "zh"
    ? { copy: "复制代码", copied: "代码已复制", copyFailed: "复制失败" }
    : language === "ja"
      ? { copy: "コードをコピー", copied: "コードをコピーしました", copyFailed: "コピーできませんでした" }
      : { copy: "Copy code", copied: "Code copied", copyFailed: "Copy failed" };

  document.querySelectorAll("[data-privacy-settings]").forEach((button) => button.addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("edgepress:privacy-settings"));
  }));
  document.querySelectorAll("[data-copy-code]").forEach((button) => {
    button.setAttribute("aria-label", strings.copy);
    button.addEventListener("click", async () => {
    const code = button.closest(".ep-code-block")?.querySelector("pre code")?.textContent || "";
    try {
      await navigator.clipboard.writeText(code);
      button.setAttribute("aria-label", strings.copied);
      button.dataset.copyState = "copied";
    } catch {
      button.setAttribute("aria-label", strings.copyFailed);
      button.dataset.copyState = "error";
    }
    clearTimeout(button._epCopyTimer);
    button._epCopyTimer = setTimeout(() => {
      button.setAttribute("aria-label", strings.copy);
      button.dataset.copyState = "";
    }, 1800);
    });
  });
})();
