import React, { useState } from "react";
import { imageURL } from "./data";
import { clubVisualMotif, clubVisualTheme } from "./clubVisualTheme";
import { ClubMotifIcon } from "./ClubOrnaments";
import "./club-logo.css";

export default function ClubLogo({ club, base }) {
  const [failedSource, setFailedSource] = useState("");
  const source = imageURL(club.clubItem, base);
  const name = club.clubName || club.name || "社团";
  const isDefault =
    source === "../assets/crest.svg" ||
    /(?:^|\/)default-logo\.png(?:[?#]|$)/i.test(club.clubItem || "");
  if (source && !isDefault && source !== failedSource) {
    return (
      <img
        className="club-logo-image"
        src={source}
        alt={`${name}标志`}
        loading="lazy"
        decoding="async"
        onError={() => setFailedSource(source)}
      />
    );
  }
  const theme = clubVisualTheme(club);
  const label = source && !isDefault ? `${name}标志暂时无法显示` : `${name}暂无专属标志`;
  return (
    <div className="club-logo-fallback" data-logo-theme={theme} role="img" aria-label={label}>
      <div className="club-logo-mark" aria-hidden="true">
        <ClubMotifIcon motif={clubVisualMotif(club, theme)} weight="duotone" />
      </div>
      <span aria-hidden="true">{name}</span>
    </div>
  );
}
