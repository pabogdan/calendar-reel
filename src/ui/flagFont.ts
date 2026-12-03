/** Loads the flag font from the local server, if its package is installed there; without it flags fall back to the system's. */
import { FLAG_FONT, FLAG_FONT_PATH } from "../shared/flags";

let loading: Promise<void> | undefined;

/** `base`: the server's address when the page comes from elsewhere (Remotion's renderer); "" for the picker. Never fails. */
export function loadFlagFont(base = ""): Promise<void> {
  if (typeof FontFace === "undefined" || typeof document === "undefined" || !document.fonts) return Promise.resolve();
  loading ??= new FontFace(FLAG_FONT, `url(${base}${FLAG_FONT_PATH})`, { unicodeRange: "U+1F1E6-1F1FF" })
    .load()
    .then((font) => void document.fonts.add(font))
    .catch(() => undefined);
  return loading;
}
