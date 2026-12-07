import { LINE_COUNT, MESSAGE_LEFT, TAG_TEXT_LEFT, TAG_TEXT_RIGHT, TEXT_LEFT, TEXT_RIGHT } from './page.ts';

export type Glyph = { ch: string; x: number; line: number };
export type Caret = { x: number; line: number };
export type Layout = { glyphs: Glyph[]; caret: Caret; fits: boolean };

type Measure = (ch: string) => number;

// Wraps character by character, like PictoChat. Line 1 starts after the name tag.
export function layoutMessage(value: string, measure: Measure): Layout {
	const glyphs: Glyph[] = [];
	let line = 0;
	let x = MESSAGE_LEFT;
	for (const ch of value) {
		if (ch === '\n') {
			line++;
			x = TEXT_LEFT;
			continue;
		}
		const width = measure(ch);
		if (x + width > TEXT_RIGHT) {
			line++;
			x = TEXT_LEFT;
			if (ch === ' ') continue; // a wrapping space is swallowed
		}
		glyphs.push({ ch, x, line });
		x += width;
	}
	return { glyphs, caret: { x, line }, fits: line < LINE_COUNT };
}

export function layoutName(value: string, measure: Measure): Layout {
	const glyphs: Glyph[] = [];
	let x = TAG_TEXT_LEFT;
	for (const ch of value) {
		glyphs.push({ ch, x, line: 0 });
		x += measure(ch);
	}
	return { glyphs, caret: { x, line: 0 }, fits: x <= TAG_TEXT_RIGHT };
}
