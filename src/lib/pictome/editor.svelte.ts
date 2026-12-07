import { FRAME_COLORS, type FrameColor } from './frames.ts';
import { layoutMessage, layoutName, type Caret } from './layout.ts';
import {
	CANVAS_HEIGHT,
	CANVAS_WIDTH,
	FONT,
	FRAME,
	INK,
	LINE_HEIGHT,
	MESSAGE_LEFT,
	OUT_HEIGHT,
	OUT_WIDTH,
	TAG_TEXT_LEFT,
	TAG_WIDTH,
	type Point
} from './page.ts';
import { createLayer, drawCaret, drawFrameRing, drawGlyphs, drawPaperLines, drawTag, plotLine } from './paint.ts';

export type ColorMode = 'black' | 'rainbow';
export const PEN_SIZES = [1, 2, 3];

const RAINBOW_HUE_STEP = 4;
const UNDO_LIMIT = 30;
const NAME_KEY = 'pictome:name';
const FRAME_KEY = 'pictome:frame';

const dropLast = (s: string) => Array.from(s).slice(0, -1).join('');

// localStorage can throw (blocked storage, private modes, full quota); the name and frame then last for this visit.
function load(key: string) {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function save(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {}
}

export class PictomeEditor {
	colorMode = $state<ColorMode>('black');
	isEraser = $state(false);
	penSize = $state(1);
	#theme = $state.raw<FrameColor>(FRAME_COLORS[0]);
	canUndo = $state(false);

	#history: ImageData[] = [];

	#canvas!: HTMLCanvasElement;
	#textLayer!: HTMLCanvasElement;
	#drawLayer!: HTMLCanvasElement;
	#placeholderLayer!: HTMLCanvasElement;
	#frameLayer!: HTMLCanvasElement;

	#text = '';
	#name = '';
	typingFocus: 'message' | 'name' = 'message';
	#caret: Caret = { x: MESSAGE_LEFT, line: 0 };
	#fontReady = false;

	#lastPoint: Point | null = null;
	#hover = $state.raw<Point | null>(null);
	#rainbowHue = 0;
	#renderFrame = 0;

	// History!!
	// Set the canvas layers, with the main canvas coming from the Canvas svelte component
	attach(canvas: HTMLCanvasElement) {
		this.#canvas = canvas;
		this.#textLayer = createLayer(CANVAS_WIDTH, CANVAS_HEIGHT, true);
		this.#drawLayer = createLayer(CANVAS_WIDTH, CANVAS_HEIGHT, true);
		this.#placeholderLayer = createLayer(CANVAS_WIDTH, CANVAS_HEIGHT, true);
		this.#frameLayer = createLayer(OUT_WIDTH, OUT_HEIGHT);
		this.#name = load(NAME_KEY) ?? '';
		this.#theme = FRAME_COLORS.find((c) => c.id === load(FRAME_KEY)) ?? FRAME_COLORS[0];
		this.#applyTheme();

		let detached = false;
		document.fonts
			.load(FONT)
			.catch(() => {})
			.then(() => {
				if (detached) return;
				this.#fontReady = true;
				this.#applyTheme();
			});

		return () => {
			detached = true;
			cancelAnimationFrame(this.#renderFrame);
		};
	}

	//
	// Tool Setters and such
	//
	get theme() {
		return this.#theme;
	}

	set theme(theme: FrameColor) {
		this.#theme = theme;
		save(FRAME_KEY, theme.id);
		this.#applyTheme();
	}

	setColorMode(mode: ColorMode) {
		this.colorMode = mode;
		this.isEraser = false;
	}

	// The size is shared by the pen and the eraser, so this keeps the current tool.
	setPenSize(size: number) {
		this.penSize = size;
	}

	selectEraser() {
		this.isEraser = true;
	}

	//
	// Text and glpyhs (the little icon guys)
	//
	typeText(value: string) {
		if (!this.#fontReady) return;
		if (this.typingFocus === 'name') {
			if (value === '\n') return this.editMessage();
			if (!layoutName(this.#name + value, this.#measure).fits) return;
			this.#name += value;
			save(NAME_KEY, this.#name);
		} else {
			if (!layoutMessage(this.#text + value, this.#measure).fits) return;
			this.#text += value;
		}
		this.#redrawText();
	}

	backspace() {
		if (!this.#fontReady) return;
		if (this.typingFocus === 'name') {
			this.#name = dropLast(this.#name);
			save(NAME_KEY, this.#name);
		} else {
			this.#text = dropLast(this.#text);
		}
		this.#redrawText();
	}

	editMessage() {
		this.#setTypingFocus('message');
	}

	// Undoable for the drawing only; the message stays cleared.
	clear() {
		this.#saveUndoStep();
		this.#text = '';
		this.typingFocus = 'message';
		this.#drawLayer.getContext('2d')!.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
		this.#redrawText();
	}

	// After a send: clear, and forget the history so the sent picture can't come back.
	reset() {
		this.clear();
		this.#history = [];
		this.canUndo = false;
	}

	//
	// Drawing Stuff!
	//

	pointerDown(e: PointerEvent) {
		if (e.button !== 0) return;
		e.preventDefault();
		const p = this.#toPagePoint(e);
		if (this.#inTag(p)) return this.#setTypingFocus('name');
		if (this.typingFocus === 'name') return this.#setTypingFocus('message');

		this.#saveUndoStep();
		this.#canvas.setPointerCapture(e.pointerId);
		this.#stamp(p.x, p.y);
		this.#lastPoint = p;
		this.#scheduleRender();
	}

	pointerMove(e: PointerEvent) {
		const p = this.#toPagePoint(e);
		// A finger covers the spot anyway, and has no hover to leave an outline behind after.
		this.#hover = e.pointerType === 'touch' ? null : p;

		if (!this.#lastPoint) {
			this.#canvas.style.cursor = this.#inTag(p) ? 'text' : this.eraserSquare ? 'none' : 'crosshair';
			return;
		}

		plotLine(this.#lastPoint, p, (x, y) => this.#stamp(x, y));
		this.#lastPoint = p;
		this.#scheduleRender();
	}

	pointerUp() {
		this.#lastPoint = null;
	}

	pointerLeave() {
		this.#hover = null;
	}

	// The square the eraser would clear under the pointer, in output pixels, or null when there's none to show.
	get eraserSquare() {
		const p = this.#hover;
		if (!this.isEraser || !p || this.#inTag(p)) return null;
		if (p.x < 0 || p.y < 0 || p.x >= CANVAS_WIDTH || p.y >= CANVAS_HEIGHT) return null;
		const { left, top } = this.#squareAt(p.x, p.y);
		return { x: left + FRAME, y: top + FRAME, size: this.penSize };
	}

	// history

	undo() {
		if (this.#lastPoint) return;
		const previous = this.#history.pop();
		if (!previous) return;
		this.#drawLayer.getContext('2d')!.putImageData(previous, 0, 0);
		this.canUndo = this.#history.length > 0;
		this.#scheduleRender();
	}

	// private methods
	//

	#applyTheme() {
		drawFrameRing(this.#frameLayer.getContext('2d')!, this.#theme.frame);
		if (this.#fontReady) {
			drawGlyphs(this.#placeholderLayer.getContext('2d')!, [
				{ ch: 'Name', x: TAG_TEXT_LEFT, line: 0, color: this.#theme.name }
			]);
		}
		this.#redrawText();
	}

	#saveUndoStep() {
		this.#history.push(this.#drawLayer.getContext('2d')!.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT));
		if (this.#history.length > UNDO_LIMIT) this.#history.shift();
		this.canUndo = true;
	}

	#setTypingFocus(target: 'message' | 'name') {
		if (this.typingFocus === target) return;
		this.typingFocus = target;
		this.#redrawText();
	}

	#measure = (ch: string) => {
		const c = this.#textLayer.getContext('2d')!;
		c.font = FONT;
		return Math.round(c.measureText(ch).width);
	};

	#redrawText() {
		const message = layoutMessage(this.#text, this.#measure);
		const name = layoutName(this.#name, this.#measure);
		drawGlyphs(this.#textLayer.getContext('2d')!, [
			...message.glyphs.map((g) => ({ ...g, color: INK })),
			...name.glyphs.map((g) => ({ ...g, color: this.#theme.name }))
		]);
		this.#caret = this.typingFocus === 'name' ? name.caret : message.caret;
		this.#scheduleRender();
	}

	// A penSize square around (x, y); a 2x2 extends right and down.
	#squareAt(x: number, y: number) {
		const offset = Math.floor((this.penSize - 1) / 2);
		return { left: x - offset, top: y - offset };
	}

	#stamp(x: number, y: number) {
		const { left, top } = this.#squareAt(x, y);
		const c = this.#drawLayer.getContext('2d')!;

		if (this.isEraser) {
			c.clearRect(left, top, this.penSize, this.penSize);
			return;
		}

		if (this.colorMode === 'rainbow') {
			c.fillStyle = `hsl(${this.#rainbowHue} 100% 50%)`;
			this.#rainbowHue = (this.#rainbowHue + RAINBOW_HUE_STEP) % 360;
		} else {
			c.fillStyle = INK;
		}

		c.fillRect(left, top, this.penSize, this.penSize);
	}

	#toPagePoint(e: PointerEvent): Point {
		const rect = this.#canvas.getBoundingClientRect();
		return {
			x: Math.floor(((e.clientX - rect.left) / rect.width) * OUT_WIDTH) - FRAME,
			y: Math.floor(((e.clientY - rect.top) / rect.height) * OUT_HEIGHT) - FRAME
		};
	}

	#inTag(p: Point) {
		return p.x < TAG_WIDTH && p.y < LINE_HEIGHT;
	}

	//
	// Rendering and Saving
	//
	#scheduleRender() {
		this.#renderFrame ||= requestAnimationFrame(() => {
			this.#renderFrame = 0;
			const c = this.#canvas.getContext('2d');
			if (c) this.#composite(c, true);
		});
	}

	toBlob(): Promise<Blob> {
		const out = createLayer(OUT_WIDTH, OUT_HEIGHT);
		this.#composite(out.getContext('2d')!, false);
		return new Promise((resolve, reject) => {
			out.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Canvas to Blob conversion failed'))), 'image/png');
		});
	}

	// Draws all canvas layers, in this order:
	// - Paper lines
	// - The name tag, unless saving with no name
	// - If previewing in the editor, and no name, the placeholder name
	// - Text layer
	// - Pen drawing layer
	// - If previewing in the editor, draw the text caret
	// - The border around the picto
	#composite(c: CanvasRenderingContext2D, forPreview: boolean) {
		c.clearRect(0, 0, OUT_WIDTH, OUT_HEIGHT);
		c.save();
		c.translate(FRAME, FRAME);
		drawPaperLines(c, this.#theme);
		if (forPreview || this.#name) drawTag(c, this.#theme);
		if (forPreview && !this.#name && this.typingFocus !== 'name') {
			c.globalAlpha = 0.4;
			c.drawImage(this.#placeholderLayer, 0, 0);
			c.globalAlpha = 1;
		}
		c.drawImage(this.#textLayer, 0, 0);
		c.drawImage(this.#drawLayer, 0, 0);
		if (forPreview) drawCaret(c, this.#caret);
		c.restore();
		c.drawImage(this.#frameLayer, 0, 0);
	}
}
