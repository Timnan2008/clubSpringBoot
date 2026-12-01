import React, { useEffect, useState } from "react";
import {
  Atom,
  Basketball,
  BookOpen,
  BoxingGlove,
  Camera,
  ChartLineUp,
  ChatCircleDots,
  Circuitry,
  Code,
  Coffee,
  Cookie,
  Diamond,
  Disc,
  Dna,
  FilmStrip,
  Flask,
  Flower,
  Globe,
  Golf,
  HandHeart,
  HandPeace,
  Leaf,
  MaskHappy,
  MusicNotes,
  Palette,
  PaperPlaneTilt,
  PersonSimpleRun,
  PingPong,
  Racquet,
  Scroll,
  SoccerBall,
  Sparkle,
  Sword,
  Translate,
  Volleyball,
  WaveSine,
} from "@phosphor-icons/react";

const motifs = {
  programming: Code,
  engineering: Circuitry,
  music: MusicNotes,
  study: BookOpen,
  activity: PersonSimpleRun,
  creativity: Palette,
  service: HandHeart,
  club: Diamond,
  coffee: Coffee,
  baking: Cookie,
  football: SoccerBall,
  basketball: Basketball,
  volleyball: Volleyball,
  racquet: Racquet,
  pingPong: PingPong,
  fencing: Sword,
  golf: Golf,
  boxing: BoxingGlove,
  frisbee: Disc,
  dance: WaveSine,
  theatre: MaskHappy,
  photography: Camera,
  film: FilmStrip,
  art: Palette,
  history: Scroll,
  chemistry: Flask,
  physics: Atom,
  biology: Dna,
  economy: ChartLineUp,
  debate: ChatCircleDots,
  language: Translate,
  international: Globe,
  signing: HandPeace,
  environment: Leaf,
  wellbeing: HandHeart,
  fragrance: Flower,
  paper: PaperPlaneTilt,
};

export function ClubMotifIcon({ motif, ...props }) {
  const Icon = motifs[motif] || Diamond;
  return <Icon {...props} />;
}

export function ClubOrnaments({ motif }) {
  return (
    <div className="club-ornaments" data-motif={motif} aria-hidden="true">
      <div className="club-ornament-rays" />
      <div className="club-motif">
        <ClubMotifIcon motif={motif} weight="duotone" />
      </div>
      <Sparkle className="club-ornament-spark club-ornament-spark-top" weight="duotone" />
      <Sparkle className="club-ornament-spark club-ornament-spark-bottom" weight="duotone" />
      {motif === "music" && (
        <div className="club-staff">
          <MusicNotes weight="duotone" />
          <MusicNotes weight="fill" />
          <MusicNotes weight="duotone" />
          <WaveSine className="club-melody" weight="light" />
        </div>
      )}
    </div>
  );
}

const ribbonColors = ["#e6ab4a", "#f7dc87", "#f47da6", "#9f77e6", "#64c9ee", "#6bd9b2"];
const ribbons = Array.from({ length: 28 }, (_, index) => {
  const position = index % 14;
  const direction = index < 14 ? -1 : 1;
  return {
    "--ribbon-origin": direction < 0 ? "24%" : "76%",
    "--ribbon-x": direction * (0.32 + ((position * 7) % 13) / 16),
    "--ribbon-y": (0.46 + ((position * 5) % 13) / 14).toFixed(3),
    "--ribbon-turn": `${direction * (170 + position * 23)}deg`,
    "--ribbon-delay": `${(position % 6) * 14}ms`,
    "--ribbon-color": ribbonColors[index % ribbonColors.length],
  };
});

export function ClubConfetti() {
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    // Remove particles even if reduced-motion settings disable the CSS animation.
    const timeout = window.setTimeout(() => setPlaying(false), 1160);
    return () => window.clearTimeout(timeout);
  }, []);

  if (!playing) return null;
  return (
    <div className="club-confetti" aria-hidden="true">
      {ribbons.map((style, index) => (
        <i key={index} style={style} />
      ))}
    </div>
  );
}
