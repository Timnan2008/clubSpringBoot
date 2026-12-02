import { createRoot } from "react-dom/client";
import { PortalFieldCollection } from "./shaders/portal-field/PortalFieldCollection";
import "./shaders/threeui.css";

createRoot(document.getElementById("root")).render(
  <div className="shader-frame">
    <PortalFieldCollection variant="cloud-field" hue={0} saturation={1.0} brightness={1.0} />
  </div>,
);
