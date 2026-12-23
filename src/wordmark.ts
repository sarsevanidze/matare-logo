import manrope from '@fontsource/manrope/files/manrope-latin-800-normal.woff?url';
import { parse } from 'opentype.js';
import { parseSvg, type Shape } from './svg';

export interface Letter {
  char: string;
  shapes: Shape[];
  /** horizontal centre, measured from the middle of the word */
  x: number;
}

const CAP = 0.72; // cap height of Manrope, in ems
const TRACKING = -0.015;

/** outlines of a word in the site's own typeface, each letter centred on its own origin */
export async function createWordmark(text: string, size: number): Promise<{ width: number; letters: Letter[] }> {
  const font = parse(await (await fetch(manrope)).arrayBuffer());
  const scale = size / font.unitsPerEm;
  const cap = size * CAP;
  let cursor = 0;
  const letters = [...text].map((char) => {
    const glyph = font.charToGlyph(char);
    const advance = (glyph.advanceWidth ?? 0) * scale;
    const d = glyph.getPath(0, 0, size).toPathData(3);
    const { shapes } = parseSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${-cap} ${advance} ${cap}"><path fill="#000" d="${d}"/></svg>`);
    const letter = { char, shapes, x: cursor + advance / 2 };
    cursor += advance + size * TRACKING;
    return letter;
  });
  const width = cursor - size * TRACKING;
  for (const letter of letters) letter.x -= width / 2;
  return { width, letters };
}
