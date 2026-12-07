import type { FrameColor } from './frames.ts';
import type { Caret, Glyph } from './layout.ts';
import {
	BASELINE,
	CANVAS_HEIGHT,
	CANVAS_WIDTH,
	CARET_COLOR,
	FONT,
	FRAME,
	FRAME_RADIUS,
	LINE_COUNT,
	LINE_HEIGHT,
	OUT_HEIGHT,
	OUT_WIDTH,
	PAGE_COLOR,
	TAG_WIDTH,
	type Point
} from './page.ts';

export function createLayer(width: number, height: number, readsPixels = false) {
	const layer = document.createElement('canvas');
	layer.width = width;
	layer.height = height;

	if (readsPixels) layer.getContext('2d', { willReadFrequently: true });
	return layer;
}

export function drawPaperLines(c: CanvasRenderingContext2D, theme: FrameColor) {
	c.fillStyle = PAGE_COLOR;
	c.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

	c.fillStyle = theme.line;
	for (let i = 0; i < LINE_COUNT-1; i++) {
		c.fillRect(0, (i + 1) * LINE_HEIGHT - 1, CANVAS_WIDTH, 1);
	}

	drawTag(c, theme);
}

function drawTag(c: CanvasRenderingContext2D, theme: FrameColor) {
	const bottom = LINE_HEIGHT - 1;
	c.fillStyle = theme.tag;
	c.fillRect(0, 0, TAG_WIDTH - 1, bottom);
	c.fillStyle = theme.frame;
	c.fillRect(0, bottom, TAG_WIDTH, 1);
	c.fillRect(TAG_WIDTH - 1, 2, 1, bottom - 2);

	// Rounded top-right corner: a diagonal border pixel, then knock out the corner.
	c.fillRect(TAG_WIDTH - 2, 1, 1, 1);
	c.fillStyle = PAGE_COLOR;
	c.fillRect(TAG_WIDTH - 2, 0, 1, 1);
}

export function drawCaret(c: CanvasRenderingContext2D, caret: Caret) {
	if (caret.line >= LINE_COUNT) return;
	c.fillStyle = CARET_COLOR;
	c.fillRect(caret.x, caret.line * LINE_HEIGHT + BASELINE - 9, 1, 11);
}

// Whether pixel (x, y)'s center lies inside a rectangle with corners rounded to radius r.
function insideRounded(x: number, y: number, left: number, top: number, right: number, bottom: number, r: number) {
	const px = x + 0.5;
	const py = y + 0.5;
	if (px < left || py < top || px > right || py > bottom) return false;
	const cx = Math.min(Math.max(px, left + r), right - r);
	const cy = Math.min(Math.max(py, top + r), bottom - r);
	return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}

export function fillRounded(c: CanvasRenderingContext2D, width: number, height: number, color: string) {
	c.fillStyle = color;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (insideRounded(x, y, 0, 0, width, height, FRAME_RADIUS)) c.fillRect(x, y, 1, 1);
		}
	}
}

export function drawFrameRing(c: CanvasRenderingContext2D, color: string) {
	c.clearRect(0, 0, OUT_WIDTH, OUT_HEIGHT);
	c.fillStyle = color;

	const innerRadius = FRAME_RADIUS - FRAME;

	for (let y = 0; y < OUT_HEIGHT; y++) {
		for (let x = 0; x < OUT_WIDTH; x++) {
			const inOuter = insideRounded(x, y, 0, 0, OUT_WIDTH, OUT_HEIGHT, FRAME_RADIUS);
			const inInner = insideRounded(x, y, FRAME, FRAME, OUT_WIDTH - FRAME, OUT_HEIGHT - FRAME, innerRadius);
			if (inOuter && !inInner) c.fillRect(x, y, 1, 1);
		}
	}
}

// Snaps anti-aliased edges to hard pixels so text matches the pixel drawing.
export function drawGlyphs(c: CanvasRenderingContext2D, glyphs: (Glyph & { color: string })[]) {
	const { width, height } = c.canvas;
	c.clearRect(0, 0, width, height);
	c.font = FONT;
	for (const g of glyphs) {
		c.fillStyle = g.color;
		c.fillText(g.ch, g.x, g.line * LINE_HEIGHT + BASELINE);
	}

	const img = c.getImageData(0, 0, width, height);
	for (let i = 3; i < img.data.length; i += 4) {
		img.data[i] = img.data[i] >= 128 ? 255 : 0;
	}
	c.putImageData(img, 0, 0);
}

// Bresenham, so fast pointer movement still produces a continuous stroke.
export function plotLine(from: Point, to: Point, plot: (x: number, y: number) => void) {
	let { x, y } = from;
	const dx = Math.abs(to.x - x);
	const dy = -Math.abs(to.y - y);
	const sx = x < to.x ? 1 : -1;
	const sy = y < to.y ? 1 : -1;
	let err = dx + dy;

	while (true) {
		plot(x, y);
		if (x === to.x && y === to.y) break;
		const e2 = 2 * err;
		if (e2 >= dy) {
			err += dy;
			x += sx;
		}
		if (e2 <= dx) {
			err += dx;
			y += sy;
		}
	}
}
