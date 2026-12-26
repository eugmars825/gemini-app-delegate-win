export const JG_COLORS = {
  wall: "#12262C",
  wallHigh: "#1C363D",
  sectionWall: "#1B343B",
  text: "#F0F3EE",
  soft: "#A9BCBD",
  sun: "#FFD27A",
  ink: "#10242C",
  silhouette: "#081619",
  rule: "#FFFFFF24",
  frame: "#E9EDE9",
  sill: "#CBD3CF",
  glowCore: "#FFFFFF",
  glowHalo: "#FFE9B0",
  haze: "#FFF1D2",
  beamNear: "#FFE0A0",
  beamFar: "#FFC766",
} as const;

export const JG_DAY_RAMP = [
  "#121F45",
  "#182650",
  "#2D3A70",
  "#6E6295",
  "#DD9693",
  "#F7C99C",
  "#F4DDB8",
  "#DFE2D0",
  "#C7E0E4",
  "#B5D8E5",
  "#A7D1E4",
  "#9CCBE3",
  "#95C7E2",
  "#92C5E2",
  "#93C6E0",
  "#9AC8DE",
  "#A6CCD9",
  "#B6D1D2",
  "#CBD8CA",
  "#E0D8B2",
  "#F1CD84",
  "#F7B160",
  "#EF824B",
  "#BC515D",
  "#663F72",
  "#333165",
  "#19234F",
  "#151F46",
  "#111B3D",
  "#0E1835",
  "#0D1632",
  "#0C152F",
] as const;

export const JG_RADII = {
  slat: 0,
  sharp: 0,
  nowMarker: 3,
  frame: 4,
  iconNav: 10,
  iconHero: 20,
  tile: 20,
  card: 24,
  diagram: 28,
  pill: 9999,
} as const;

export const JG_SPACING = {
  margin: 24,
  diagramMargin: 16,
  opening: 236,
  slatPitch: 19.9,
  tileSlatPitch: 13,
  tileFrame: 7,
  sillHeight: 9,
  sillOverhang: 5,
  columnGap: 26,
  tileGap: 30,
  rowHeight: 44,
  chartHeight: 356,
  diagramHeight: 400,
  buttonHeight: 52,
} as const;

export const JG_TYPOGRAPHY = {
  condensed: '"Bahnschrift Condensed", "DIN Condensed", "Roboto Condensed", "Arial Narrow", sans-serif',
  sans: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
  mono: '"JetBrains Mono", "Cascadia Mono", "Consolas", ui-monospace, monospace',
  scale: {
    clock: { size: 92, weight: 500, lineHeight: 0.96 },
    figure: { size: 44, weight: 600, lineHeight: 1.2 },
    pageTitle: { size: 34, weight: 700, lineHeight: 1.2 },
    finding: { size: 28, weight: 700, lineHeight: 1.2 },
    status: { size: 22, weight: 600, lineHeight: 1.25 },
    tileTitle: { size: 20, weight: 600, lineHeight: 1.25 },
    body: { size: 17, weight: 400, lineHeight: 1.3 },
    rowValue: { size: 17, weight: 600, lineHeight: 1.3 },
    button: { size: 17, weight: 600, lineHeight: 1.0 },
    tileLine: { size: 15, weight: 400, lineHeight: 1.3 },
    slatEvent: { size: 14, weight: 600, lineHeight: 1.0 },
    slatHour: { size: 13, weight: 500, lineHeight: 1.0 },
    axis: { size: 13, weight: 400, lineHeight: 1.3 },
  },
} as const;

export const JG_SPRING = {
  type: "spring" as const,
  stiffness: 450,
  damping: 36,
  mass: 0.8,
};

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : clean;
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

function toHexByte(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
}

export function mixHex(a: string, b: string, t: number): string {
  const ratio = Math.max(0, Math.min(1, t));
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  return `#${toHexByte(ar + (br - ar) * ratio)}${toHexByte(ag + (bg - ag) * ratio)}${toHexByte(ab + (bb - ab) * ratio)}`;
}

// 4-stop louvre lighting: pale upper edge, pure face, subtle shadow, dark lower lip.
export function getSlatGradient(hex: string): string {
  const top = mixHex(hex, "#FFFFFF", 0.30);
  const shade = mixHex(hex, "#000000", 0.13);
  const lip = mixHex(hex, "#000000", 0.46);
  return `linear-gradient(180deg, ${top} 0%, ${hex} 28%, ${shade} 86%, ${lip} 100%)`;
}

export function getRampInk(hex: string): string {
  const [r, g, b] = parseHex(hex);
  const luma = 0.2126 * (r / 255) + 0.7152 * (g / 255) + 0.0722 * (b / 255);
  return luma > 0.50 ? JG_COLORS.ink : JG_COLORS.text;
}

export function getPartingScale(distance: number): number {
  const d = Math.abs(Math.round(distance));
  if (d <= 0) return 0;
  if (d === 1) return 0.34;
  if (d === 2) return 0.62;
  if (d === 3) return 0.84;
  return 1.0;
}

// Tint horizon layers toward the wall blue-green rather than pure black.
export function getHorizonTints(hex: string): { ridge: string; skyline: string } {
  return {
    ridge: mixHex(hex, JG_COLORS.wall, 0.38),
    skyline: mixHex(hex, JG_COLORS.wall, 0.68),
  };
}
