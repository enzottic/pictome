export const CANVAS_WIDTH = 228;
export const CANVAS_HEIGHT = 128;

// The frame is drawn into the picture, so the saved PNG carries its color.
export const FRAME = 2;
export const FRAME_RADIUS = 4;
export const OUT_WIDTH = CANVAS_WIDTH + 2 * FRAME;
export const OUT_HEIGHT = CANVAS_HEIGHT + 2 * FRAME;

export const LINE_COUNT = 8;
export const LINE_HEIGHT = CANVAS_HEIGHT / LINE_COUNT;

// NDS12 is drawn on a 10-units-per-em pixel grid, so at 10px each font pixel is one canvas pixel.
export const FONT = '10px NDS12, monospace';
export const BASELINE = 12;
export const TEXT_LEFT = 3;
export const TEXT_RIGHT = CANVAS_WIDTH - 2;

export const TAG_WIDTH = 76;
export const TAG_TEXT_LEFT = 4;
export const TAG_TEXT_RIGHT = TAG_WIDTH - 4;
export const MESSAGE_LEFT = TAG_WIDTH + 3;

export const PAGE_COLOR = '#fcfcfc';
export const INK = '#111111';
export const CARET_COLOR = '#3a8ee6';

export const UNDO_LIMIT = 30;


export type Point = { x: number; y: number };
