(() => {
  document.documentElement.setAttribute("data-club-join-only", "");
  const presentation = document.createElement("style");
  presentation.textContent = `
    html[data-club-join-only], html[data-club-join-only] body {
      background: transparent !important;
      color-scheme: normal !important;
    }
    html[data-club-join-only] body {
      justify-content: flex-start !important;
      padding-inline-start: 16px !important;
    }
    #ambient-starfield, #portal-stars { display: none !important; }
  `;
  document.head.append(presentation);

  const button = document.querySelector(".holo-btn");
  const label = [...button.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
  label.textContent = "申请加入";
  button.setAttribute("role", "button");
  button.setAttribute("aria-haspopup", "dialog");
  button.querySelector("iconify-icon")?.setAttribute("aria-hidden", "true");
  document.documentElement.lang = "zh-CN";

  const activate = (event) => {
    event.preventDefault();
    if (event.isTrusted) window.parent.postMessage("club-join-requested", "*");
  };
  button.addEventListener("click", activate);
  button.addEventListener("keydown", (event) => {
    if (event.code === "Space") event.preventDefault();
  });
  button.addEventListener("keyup", (event) => {
    if (event.code === "Space") activate(event);
  });
  window.addEventListener("message", ({ source, data }) => {
    if (source === window.parent && data === "club-join-focus") button.focus();
  });

  const reportReady = () => {
    if (!document.body.hasAttribute("data-threeui-ready") || parseFloat(getComputedStyle(button).paddingTop) === 0) return;
    observer.disconnect();
    window.parent.postMessage("club-join-ready", "*");
  };
  const observer = new MutationObserver(reportReady);
  observer.observe(document.body, { attributes: true, attributeFilter: ["data-threeui-ready"] });
  observer.observe(document.head, { childList: true, subtree: true });
  reportReady();
})();
