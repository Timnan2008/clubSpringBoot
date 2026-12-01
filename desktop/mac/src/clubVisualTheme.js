const categories = new Set(["study", "activity", "creativity", "service"]);
const musicNames =
  /合唱|声乐|音乐|乐团|乐队|管弦|器乐|民乐|国乐|\b(?:choir|choral|chorus|orchestra|ensemble|music|band)\b/iu;

const namedMotifs = [
  [/咖啡|coffee/i, "coffee"],
  [/烘焙|甜点|baking/i, "baking"],
  [/足球|football|soccer/i, "football"],
  [/篮球|女篮|男篮|basketball/i, "basketball"],
  [/排球|volleyball/i, "volleyball"],
  [/羽毛球|棍网球|badminton|lacrosse/i, "racquet"],
  [/乒乓|table tennis/i, "pingPong"],
  [/击剑|fencing/i, "fencing"],
  [/高尔夫|golf/i, "golf"],
  [/拳击|boxing/i, "boxing"],
  [/飞盘|frisbee/i, "frisbee"],
  [/舞蹈|dance/i, "dance"],
  [/戏剧|舞台|theatre|theater/i, "theatre"],
  [/摄影|photograph|shutter/i, "photography"],
  [/视角青年|frame\s*&\s*story/i, "film"],
  [/动漫|艺术|anime|\bart\b/i, "art"],
  [/非遗|历史|history|heritage/i, "history"],
  [/化学|chemistry/i, "chemistry"],
  [/物理|physics/i, "physics"],
  [/生物|biology/i, "biology"],
  [/经济|商科|econ(?:omics)?\b|business/i, "economy"],
  [/辩论|debate/i, "debate"],
  [/语言|lingual|linguistics/i, "language"],
  [/模拟联合国|\bmun\b/i, "international"],
  [/手语|sign language/i, "signing"],
  [/环保|环境保护|\beco\b/i, "environment"],
  [/心理|互助|counseling|psychology/i, "wellbeing"],
  [/香氛|parfum|fragrance/i, "fragrance"],
  [/纸上|纸艺|analog interaction/i, "paper"],
];

export function clubVisualTheme(club) {
  const id = Number(club.id);
  if (id === 1) return "programming";
  if (id === 28) return "engineering";
  if (musicNames.test(`${club.clubName ?? club.name ?? ""} ${club.clubNameEn ?? ""}`))
    return "music";
  return categories.has(club.clubClass) ? club.clubClass : "club";
}

export function clubVisualMotif(club, theme) {
  if (theme === "programming" || theme === "engineering" || theme === "music") return theme;
  const name = `${club.clubName ?? club.name ?? ""} ${club.clubNameEn ?? ""}`;
  return namedMotifs.find(([pattern]) => pattern.test(name))?.[1] ?? theme;
}
