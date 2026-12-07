import favicon from '#lib/assets/favicon.svg';
import { FRAME_COLORS, RETIRED_FRAME_COLORS } from './frames.ts';
import { createLayer, fillRounded } from './paint.ts';
import { FONT, FRAME, OUT_HEIGHT, OUT_WIDTH } from './page.ts';

const SHARE_HOST = 'pictome.fun';

const SCALE = 4;
const BANNER_HEIGHT = 10;
const CARD_HEIGHT = OUT_HEIGHT + BANNER_HEIGHT;
const ICON_SIZE = 8;
const ICON_LEFT = FRAME + 2;
const ICON_TOP = OUT_HEIGHT - FRAME + (FRAME + BANNER_HEIGHT - ICON_SIZE) / 2;
const TEXT_LEFT = ICON_LEFT + ICON_SIZE + 3;
// Output pixels per font pixel: smaller than the picto's SCALE, but whole so the text stays crisp.
const TEXT_PIXEL = 3;
const TEXT_FONT = `${10 * TEXT_PIXEL}px NDS12, monospace`;
const TEXT_ASCENT = 9;
const TEXT_DESCENT = 2;
const FALLBACK_INK = '#4a4a4a';
const THEME_TOLERANCE = 24;

function loadImage(src: string) {
	const img = new Image();
	img.src = src;
	return img.decode().then(() => img);
}

async function loadPicto(url: string) {
	const res = await fetch(url, { cache: 'no-store' });
	if (!res.ok) throw new Error(`Picto fetch failed: ${res.status}`);
	return createImageBitmap(await res.blob(), { colorSpaceConversion: 'none' });
}

function frameTheme(card: HTMLCanvasElement) {
	const [r, g, b] = card.getContext('2d')!.getImageData(OUT_WIDTH / 2, 0, 1, 1).data;
	const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
	// Nearest rather than exact: color management can shift the saved frame by a few levels.
	// A little stupid hack, but because there could be slight variations in how the color from the image is
	// gathered, we just choose which one is closest for the frame color.
	//
	// The alternative is just storing frame color on each message, but would need to backfill existing
	// images (or just leave this in here as fallback)
	//
	// too lazy to fix. . whatever..
	let ink = FALLBACK_INK;
	let best = THEME_TOLERANCE;
	for (const theme of [...FRAME_COLORS, ...RETIRED_FRAME_COLORS]) {
		const t = parseInt(theme.frame.slice(1), 16);
		const distance = Math.abs(r - (t >> 16)) + Math.abs(g - ((t >> 8) & 255)) + Math.abs(b - (t & 255));
		if (distance <= best) {
			best = distance;
			ink = theme.name;
		}
	}
	return { frame: hex, ink };
}

// Drawn at output resolution, snapped to hard pixels like the picto's own text.
function drawBannerText(text: string, color: string) {
	const layer = createLayer(OUT_WIDTH * SCALE, CARD_HEIGHT * SCALE, true);
	const c = layer.getContext('2d')!;

	const stripTop = (OUT_HEIGHT - FRAME) * SCALE;
	const stripHeight = (FRAME + BANNER_HEIGHT) * SCALE;
	const textHeight = (TEXT_ASCENT + TEXT_DESCENT) * TEXT_PIXEL;
	const baseline = stripTop + Math.round((stripHeight - textHeight) / 2) + TEXT_ASCENT * TEXT_PIXEL;

	let x = TEXT_LEFT * SCALE;
	c.fillStyle = color;
	for (const ch of text) {
		c.font = FONT;
		const width = c.measureText(ch).width;
		c.font = TEXT_FONT;
		c.fillText(ch, x, baseline);
		x += width * TEXT_PIXEL;
	}

	const img = c.getImageData(0, stripTop, layer.width, stripHeight);
	for (let i = 3; i < img.data.length; i += 4) {
		img.data[i] = img.data[i] >= 128 ? 255 : 0;
	}
	c.putImageData(img, 0, stripTop);
	return layer;
}

// The picto with its frame's bottom edge extended into a banner with the owner's link, for saving and sharing.
export async function renderShareImage(url: string, handle: string): Promise<Blob> {
	const [picto, icon] = await Promise.all([loadPicto(url), loadImage(favicon), document.fonts.load(FONT)]);

	const card = createLayer(OUT_WIDTH, CARD_HEIGHT, true);
	const cc = card.getContext('2d')!;
	cc.drawImage(picto, 0, 0);
	const theme = frameTheme(card);
	cc.globalCompositeOperation = 'destination-over';
	fillRounded(cc, OUT_WIDTH, CARD_HEIGHT, theme.frame);

	const out = createLayer(OUT_WIDTH * SCALE, CARD_HEIGHT * SCALE);
	const c = out.getContext('2d')!;
	c.imageSmoothingEnabled = false;
	c.scale(SCALE, SCALE);
	c.drawImage(card, 0, 0);
	// Drawn after upscaling so the icon keeps its own finer pixel grid.
	c.drawImage(icon, ICON_LEFT, ICON_TOP, ICON_SIZE, ICON_SIZE);
	c.setTransform(1, 0, 0, 1, 0, 0);
	c.drawImage(drawBannerText(`${SHARE_HOST}/u/${handle}`, theme.ink), 0, 0);

	return new Promise((resolve, reject) => {
		out.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Canvas to Blob conversion failed'))), 'image/png');
	});
}
