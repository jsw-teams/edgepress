(() => {
  const language = (document.documentElement.lang || "en").toLowerCase().split("-")[0];
  const strings = language === "zh"
    ? { copied: "已复制", copyFailed: "复制失败" }
    : language === "ja"
      ? { copied: "コピーしました", copyFailed: "コピーできませんでした" }
      : { copied: "Copied", copyFailed: "Copy failed" };

  document.querySelectorAll("[data-privacy-settings]").forEach((button) => button.addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("edgepress:privacy-settings"));
  }));
  document.querySelectorAll("[data-copy-code]").forEach((button) => button.addEventListener("click", async () => {
    const code = button.closest(".ep-code-block")?.querySelector("pre code")?.textContent || "";
    try {
      await navigator.clipboard.writeText(code);
      button.textContent = strings.copied;
    } catch {
      button.textContent = strings.copyFailed;
    }
  }));
})();
