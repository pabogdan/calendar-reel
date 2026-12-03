/** Flags for trips abroad, worked out from their labels: "Chile, Peru and the Bahamas" gives Chile's, Peru's and the Bahamas' flags. */
import type { GridCell } from "./cells";

/** Names the English country list does not use, or uses differently. */
const ALIASES: Record<string, string> = {
  usa: "US", us: "US", "united states of america": "US", america: "US",
  uk: "GB", "great britain": "GB", britain: "GB", england: "GB", scotland: "GB", wales: "GB", "northern ireland": "GB",
  holland: "NL", "czech republic": "CZ", turkey: "TR", korea: "KR", russia: "RU", vietnam: "VN", "ivory coast": "CI",
  uae: "AE", emirates: "AE", dubai: "AE", "hong kong": "HK", macau: "MO", "vatican": "VA",
};

let names: Map<string, string> | undefined;

/** Every two-letter region code by its English name, lower case: "new zealand" to NZ. */
function countryNames(): Map<string, string> {
  if (names) return names;
  names = new Map();
  const display = new Intl.DisplayNames(["en"], { type: "region" });
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      let name: string | undefined;
      try { name = display.of(code); } catch { name = undefined; }
      if (name && name !== code) names.set(name.toLowerCase(), code);
    }
  }
  return names;
}

/** The countries a label names, in order and without repeats. Parts that are not countries (a city, "Abroad") are passed over. */
export function countryCodes(label: string | undefined): string[] {
  if (!label) return [];
  const known = countryNames();
  const codes: string[] = [];
  for (const part of label.split(/\s*(?:,|&|\+|\/|\band\b)\s*/i)) {
    const name = part.trim().toLowerCase().replace(/^the\s+/, "");
    const code = ALIASES[name] ?? known.get(name);
    if (code && !codes.includes(code)) codes.push(code);
  }
  return codes;
}

/** A country's flag as an emoji: the two regional indicator letters of its code. */
export function flagEmoji(code: string): string {
  return String.fromCodePoint(...[...code.toUpperCase()].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

/** Where each trip's flags go: its first day in the grid. Trips whose label names no country get none. */
export function tripFlags(cells: GridCell[]): { date: string; row: number; col: number; flags: string[] }[] {
  const seen = new Set<string>();
  const out: { date: string; row: number; col: number; flags: string[] }[] = [];
  for (const c of [...cells].sort((x, y) => x.date.localeCompare(y.date))) {
    if (!c.trip || seen.has(c.trip.key)) continue;
    seen.add(c.trip.key);
    const flags = countryCodes(c.trip.label);
    if (flags.length) out.push({ date: c.date, row: c.row, col: c.col, flags });
  }
  return out;
}

/** The font that draws flag emoji where the system cannot (Windows has no flags in its emoji font). */
export const FLAG_FONT = "Twemoji Country Flags";
/** Where the local server serves that font, when its package is installed. */
export const FLAG_FONT_PATH = "/fonts/flags.woff2";
