import { createRoot } from "react-dom/client";
import { ShaderButtons } from "./shaders/shader-buttons/ShaderButtons";
import "./shaders/threeui.css";

const root = document.getElementById("root");
window.addEventListener("message", ({ source, origin, data }) => {
  const effect = root.querySelector("iframe")?.contentWindow;
  if (source === window.parent && data === "club-join-focus") {
    effect?.postMessage(data, "*");
    return;
  }
  if (origin !== "null" || source !== effect) return;
  if (data === "club-join-ready" || data === "club-join-requested") {
    window.parent.postMessage(data, "*");
  }
});

createRoot(root).render(
  <div className="shader-frame">
    <ShaderButtons
      variant="star-portal"
      mode="dark"
      hue={0}
      saturation={1.0}
      brightness={1.0}
      style={{ background: "transparent", colorScheme: "normal" }}
    />
  </div>,
);
