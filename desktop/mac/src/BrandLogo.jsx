import React, { useEffect } from "react";
import darkLogo from "../assets/brand/logo-dark.svg";
import lightLogo from "../assets/brand/logo-light.svg";

export function useThemeFavicon() {
  useEffect(() => {
    const icon = document.getElementById("app-favicon");
    if (!icon) return;
    const update = () => {
      icon.href = document.documentElement.dataset.theme === "dark" ? darkLogo : lightLogo;
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
}

export default function BrandLogo({ className = "", label = "青浦世外社团管理" }) {
  return (
    <span className={`brand-logo ${className}`.trim()} role="img" aria-label={label}>
      <img className="brand-logo-dark" src={darkLogo} alt="" aria-hidden="true" />
      <img className="brand-logo-light" src={lightLogo} alt="" aria-hidden="true" />
    </span>
  );
}
