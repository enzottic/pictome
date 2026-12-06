<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import PictoKeyboard from './PictoKeyboard.svelte';

  // `actions` renders extra buttons (e.g. Send) in the column right of the keyboard, above Clear.
  // `overlay` renders centered on top of the canvas and never blocks drawing.
  let { actions, overlay }: { actions?: Snippet; overlay?: Snippet } = $props();

  const CANVAS_WIDTH = 228;
  const CANVAS_HEIGHT = 128;

  // 8 ruled lines of 16px. NDS12 is drawn on a 10-units-per-em pixel grid,
  // so at 10px each font pixel is exactly one canvas pixel.
  const LINE_COUNT = 8;
  const LINE_HEIGHT = CANVAS_HEIGHT / LINE_COUNT;
  const FONT = '10px NDS12, monospace'; // monospace only if NDS12 fails to load
  const TEXT_LEFT = 3;
  const TEXT_RIGHT = CANVAS_WIDTH - 2;
  const BASELINE = 12; // from the top of each line: 8px above for caps, room below for descenders

  // Name tag: a fixed-width tab in the top-left corner of line 1.
  const TAG_WIDTH = 76;
  const TAG_TEXT_LEFT = 4;
  const TAG_TEXT_RIGHT = TAG_WIDTH - 4;
  const NAME_STORAGE_KEY = 'pictome:name';

  const PAGE_COLOR = '#fcfcfc';
  const RULE_COLOR = '#e6c3ee';
  const TAG_FILL = '#e3c2f7';
  const TAG_BORDER = '#a24bd6';
  const NAME_COLOR = '#7a1fb0';
  const TEXT_COLOR = '#111111';
  const CARET_COLOR = '#3a8ee6';

  let canvas: HTMLCanvasElement;
  // Two pen colors, like PictoChat: plain black, or a rainbow whose hue shifts
  // a little with every pixel drawn, so strokes come out as a gradient.
  const BLACK = '#111111';
  const RAINBOW_HUE_STEP = 4; // degrees per pixel: a full rainbow every 90px of stroke
  let colorMode = $state<'black' | 'rainbow'>('black');
  let rainbowHue = 0;
  let isEraser = $state(false);
  const PEN_SIZES = [1, 2, 3];
  let penSize = $state(1);
  let keyboardPage = $state<'abc' | 'symbols'>('abc');

  // The picture is layers composited on every render:
  // page + rules + tag, then text (message and name), then the drawing on top.
  let textLayer: HTMLCanvasElement;
  let drawLayer: HTMLCanvasElement;
  let placeholderLayer: HTMLCanvasElement; // faded "Name" hint, on screen only
  let text = '';
  let name = '';
  let typingInto: 'message' | 'name' = 'message';
  let fontReady = false;
  let caret = { x: TAG_WIDTH + 3, line: 0 };

  // Drawing state is per-gesture and doesn't need to be reactive.
  let isDrawing = false;
  let lastPoint: { x: number; y: number } | null = null;
  let frame = 0;
  let destroyed = false;

  // A canvas keeps the options from its first getContext call, so layers we read pixels
  // back from (text) ask for willReadFrequently here, before anything else touches them.
  function makeLayer(readsPixels = false) {
    const layer = document.createElement('canvas');
    layer.width = CANVAS_WIDTH;
    layer.height = CANVAS_HEIGHT;
    if (readsPixels) layer.getContext('2d', { willReadFrequently: true });
    return layer;
  }

  // localStorage can throw (storage blocked, private modes, full quota); the name then
  // just lives for this visit.
  function loadName() {
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  }

  function saveName() {
    try {
      localStorage.setItem(NAME_STORAGE_KEY, name);
    } catch {
      // ignore: see loadName
    }
  }

  onMount(() => {
    textLayer = makeLayer(true);
    drawLayer = makeLayer();
    placeholderLayer = makeLayer(true);
    name = loadName();
    render();
    // If the font fails to load, carry on with the monospace fallback rather than
    // leaving typing disabled.
    document.fonts
      .load(FONT)
      .catch(() => {})
      .then(() => {
        if (destroyed) return;
        fontReady = true;
        drawGlyphs(placeholderLayer, [{ ch: 'Name', x: TAG_TEXT_LEFT, line: 0, color: NAME_COLOR }]);
        renderText();
      });

    return () => {
      destroyed = true;
      cancelAnimationFrame(frame);
    };
  });

  function drawTag(target: CanvasRenderingContext2D) {
    const bottom = LINE_HEIGHT - 1; // sits on line 1's rule
    target.fillStyle = TAG_FILL;
    target.fillRect(0, 0, TAG_WIDTH - 1, bottom);
    target.fillStyle = TAG_BORDER;
    target.fillRect(0, bottom, TAG_WIDTH, 1);
    target.fillRect(TAG_WIDTH - 1, 2, 1, bottom - 2);
    // Rounded top-right corner: knock out the corner, then a diagonal border pixel.
    target.fillRect(TAG_WIDTH - 2, 1, 1, 1);
    target.fillStyle = PAGE_COLOR;
    target.fillRect(TAG_WIDTH - 2, 0, 1, 1);
  }

  function composite(target: CanvasRenderingContext2D, onScreen: boolean) {
    target.fillStyle = PAGE_COLOR;
    target.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    target.fillStyle = RULE_COLOR;
    for (let i = 0; i < LINE_COUNT; i++) {
      target.fillRect(0, (i + 1) * LINE_HEIGHT - 1, CANVAS_WIDTH, 1);
    }
    drawTag(target);
    if (onScreen && !name && typingInto !== 'name') {
      target.globalAlpha = 0.4;
      target.drawImage(placeholderLayer, 0, 0);
      target.globalAlpha = 1;
    }
    target.drawImage(textLayer, 0, 0);
    target.drawImage(drawLayer, 0, 0);
    if (onScreen && caret.line < LINE_COUNT) {
      target.fillStyle = CARET_COLOR;
      target.fillRect(caret.x, caret.line * LINE_HEIGHT + BASELINE - 9, 1, 11);
    }
  }

  function render() {
    if (destroyed || !canvas) return;
    const c = canvas.getContext('2d');
    if (c) composite(c, true);
  }

  // Coalesce many pointer moves into one repaint per frame.
  function scheduleRender() {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      render();
    });
  }

  // Public API: parents call this via `bind:this` on <PictomeCanvas />.
  // Exports without the caret or the name placeholder.
  export function toBlob(): Promise<Blob> {
    const out = makeLayer();
    composite(out.getContext('2d')!, false);
    return new Promise((resolve, reject) => {
      out.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error('Canvas to Blob conversion failed'));
      }, 'image/png');
    });
  }

  // ---- Text ----

  function measure(ch: string) {
    const c = textLayer.getContext('2d')!;
    c.font = FONT;
    return Math.round(c.measureText(ch).width);
  }

  // Character-by-character wrap (like PictoChat). Line 1 starts after the name tag.
  // `fits` is false once text runs past line 5.
  function layoutMessage(value: string) {
    const glyphs: { ch: string; x: number; line: number }[] = [];
    let line = 0;
    let x = TAG_WIDTH + 3;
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
        if (ch === ' ') continue; // a space that wraps is swallowed, not drawn at the start of the next line
      }
      glyphs.push({ ch, x, line });
      x += width;
    }
    return { glyphs, caret: { x, line }, fits: line < LINE_COUNT };
  }

  function nameWidth(value: string) {
    let width = 0;
    for (const ch of value) width += measure(ch);
    return width;
  }

  // Draw glyphs and snap anti-aliased edges to hard pixels so text matches the pixel drawing.
  function drawGlyphs(layer: HTMLCanvasElement, glyphs: { ch: string; x: number; line: number; color: string }[]) {
    const c = layer.getContext('2d')!; // created with willReadFrequently in makeLayer
    c.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    c.font = FONT;
    for (const g of glyphs) {
      c.fillStyle = g.color;
      c.fillText(g.ch, g.x, g.line * LINE_HEIGHT + BASELINE);
    }
    const img = c.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    for (let i = 3; i < img.data.length; i += 4) {
      img.data[i] = img.data[i] >= 128 ? 255 : 0;
    }
    c.putImageData(img, 0, 0);
  }

  function renderText() {
    const message = layoutMessage(text);
    const glyphs = message.glyphs.map((g) => ({ ...g, color: TEXT_COLOR }));
    let x = TAG_TEXT_LEFT;
    for (const ch of name) {
      glyphs.push({ ch, x, line: 0, color: NAME_COLOR });
      x += measure(ch);
    }
    drawGlyphs(textLayer, glyphs);
    caret = typingInto === 'name' ? { x, line: 0 } : message.caret;
    scheduleRender();
  }

  function setTypingInto(target: 'message' | 'name') {
    if (typingInto === target) return;
    typingInto = target;
    if (fontReady) {
      renderText();
    } else {
      // Nothing is drawn yet, so the caret just moves to the start of the tag or the message.
      caret = target === 'name' ? { x: TAG_TEXT_LEFT, line: 0 } : { x: TAG_WIDTH + 3, line: 0 };
      scheduleRender();
    }
  }

  function typeText(value: string) {
    if (!fontReady) return;
    if (typingInto === 'name') {
      if (value === '\n') return setTypingInto('message');
      const next = name + value;
      if (TAG_TEXT_LEFT + nameWidth(next) > TAG_TEXT_RIGHT) return; // tag is full
      name = next;
      saveName();
    } else {
      const next = text + value;
      if (!layoutMessage(next).fits) return; // all 5 lines are full
      text = next;
    }
    renderText();
  }

  function backspace() {
    if (!fontReady) return;
    if (typingInto === 'name') {
      name = Array.from(name).slice(0, -1).join('');
      saveName();
    } else {
      text = Array.from(text).slice(0, -1).join('');
    }
    renderText();
  }

  // Physical keyboard (desktop). Keys go to the canvas unless they're meant for something else:
  // a text field, an open dialog (e.g. Clerk's sign-in), or Enter/Space on a focused link or button.
  function handleKeydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('input, textarea, select, [contenteditable], dialog, [role="dialog"], [aria-modal="true"]')) return;
    if ((e.key === 'Enter' || e.key === ' ') && target?.closest('a, button, [role="button"], summary')) return;

    if (e.key === 'Backspace') backspace();
    else if (e.key === 'Enter') typeText('\n');
    else if (e.key === 'Escape') setTypingInto('message');
    else if (Array.from(e.key).length === 1) typeText(e.key);
    else return;
    e.preventDefault();
  }

  // Clicking or tapping a button in the drawing UI doesn't move focus to it, so physical
  // Enter/Space keep typing into the canvas. Tab-focusing a button still works as usual.
  function keepFocusOffButtons(e: PointerEvent) {
    if (e.target instanceof Element && e.target.closest('button')) e.preventDefault();
  }

  // ---- Drawing ----

  // Paints a penSize square around (x, y); a 2x2 extends right and down. The canvas clips
  // anything past its edges, so a big pen still reaches the border pixels.
  function setPixel(x: number, y: number) {
    const left = x - Math.floor((penSize - 1) / 2);
    const top = y - Math.floor((penSize - 1) / 2);
    const c = drawLayer.getContext('2d')!;
    if (isEraser) {
      c.clearRect(left, top, penSize, penSize);
    } else {
      if (colorMode === 'rainbow') {
        c.fillStyle = `hsl(${rainbowHue} 100% 50%)`;
        rainbowHue = (rainbowHue + RAINBOW_HUE_STEP) % 360;
      } else {
        c.fillStyle = BLACK;
      }
      c.fillRect(left, top, penSize, penSize);
    }
  }

  // Bresenham line so fast pointer movement still produces a continuous stroke.
  function drawLine(x0: number, y0: number, x1: number, y1: number) {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;

    while (true) {
      setPixel(x0, y0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  function toCanvasCoords(e: PointerEvent) {
    // Map from the drawable content box (excluding the border) to canvas pixels,
    // so this stays correct at any on-screen scale.
    const rect = canvas.getBoundingClientRect();
    const left = rect.left + canvas.clientLeft;
    const top = rect.top + canvas.clientTop;
    return {
      x: Math.floor(((e.clientX - left) / canvas.clientWidth) * CANVAS_WIDTH),
      y: Math.floor(((e.clientY - top) / canvas.clientHeight) * CANVAS_HEIGHT)
    };
  }

  const inTag = (p: { x: number; y: number }) => p.x < TAG_WIDTH && p.y < LINE_HEIGHT;

  function handlePointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    // Stops the browser from starting a text selection or long-press menu mid-stroke.
    e.preventDefault();
    const p = toCanvasCoords(e);
    if (inTag(p)) return setTypingInto('name');
    if (typingInto === 'name') return setTypingInto('message');

    isDrawing = true;
    canvas.setPointerCapture(e.pointerId);
    setPixel(p.x, p.y);
    lastPoint = p;
    scheduleRender();
  }

  function handlePointerMove(e: PointerEvent) {
    const p = toCanvasCoords(e);
    if (!isDrawing) {
      canvas.style.cursor = inTag(p) ? 'text' : 'crosshair';
      return;
    }
    if (lastPoint) {
      drawLine(lastPoint.x, lastPoint.y, p.x, p.y);
    } else {
      setPixel(p.x, p.y);
    }
    lastPoint = p;
    scheduleRender();
  }

  function stopDrawing() {
    isDrawing = false;
    lastPoint = null;
  }

  export function clearCanvas() {
    text = '';
    typingInto = 'message';
    drawLayer.getContext('2d')!.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    renderText();
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="pictome" onpointerdown={keepFocusOffButtons}>
  <div class="tools">
    <div class="colors">
      {#each ['black', 'rainbow'] as const as mode (mode)}
        <button
          type="button"
          class="ds-button"
          aria-label="{mode === 'black' ? 'Black' : 'Rainbow'} pen"
          aria-pressed={!isEraser && colorMode === mode}
          onclick={() => {
            colorMode = mode;
            isEraser = false;
          }}
        >
          <span class="swatch {mode}"></span>
        </button>
      {/each}
    </div>
    <!-- The size buttons are the pen: picking one switches off the eraser. -->
    <div class="sizes">
      {#each PEN_SIZES as size (size)}
        <button
          type="button"
          class="ds-button"
          aria-label="{size}×{size} pen"
          aria-pressed={!isEraser && penSize === size}
          onclick={() => {
            penSize = size;
            isEraser = false;
          }}
        >
          <span class="dot" style:width="{size * 3}px" style:height="{size * 3}px"></span>
        </button>
      {/each}
    </div>
    <button type="button" class="ds-button" aria-pressed={isEraser} onclick={() => (isEraser = true)}>Eraser</button>
  </div>

  <div class="stage">
  <canvas
    class="picto-frame"
    bind:this={canvas}
    width={CANVAS_WIDTH}
    height={CANVAS_HEIGHT}
    style:aspect-ratio="{CANVAS_WIDTH} / {CANVAS_HEIGHT}"
    onpointerdown={handlePointerDown}
    onpointermove={handlePointerMove}
    onpointerup={stopDrawing}
    onpointercancel={stopDrawing}
    onlostpointercapture={stopDrawing}
    oncontextmenu={(e) => e.preventDefault()}
  ></canvas>
  <div class="overlay">{@render overlay?.()}</div>
  </div>

  <div class="pages">
    <button type="button" class="ds-button" aria-pressed={keyboardPage === 'abc'} onclick={() => (keyboardPage = 'abc')}>
      ABC
    </button>
    <button
      type="button"
      class="ds-button glyph"
      aria-label="Symbols"
      aria-pressed={keyboardPage === 'symbols'}
      onclick={() => (keyboardPage = 'symbols')}>♥★</button
    >
  </div>

  <div class="keys">
    <PictoKeyboard bind:page={keyboardPage} ontype={typeText} onbackspace={backspace} />
  </div>

  <div class="actions">
    {@render actions?.()}
    <button type="button" class="ds-button" onclick={clearCanvas}>Clear</button>
  </div>
</div>

<style>
  /* Tools | canvas on top; page buttons | keyboard | Send/Clear underneath,
     with keyboard + Send/Clear spanning exactly the canvas width.
     Drawing UI, not text: no selecting labels on mobile. */
  .pictome {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas:
      'tools canvas canvas'
      'pages keys actions';
    gap: 0.75rem 0.5rem;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
  }

  .tools,
  .pages,
  .actions {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .tools {
    grid-area: tools;
    align-self: center;
  }

  .pages {
    grid-area: pages;
  }

  .keys {
    grid-area: keys;
    min-width: 0; /* let the keys shrink instead of widening the page */
  }

  .actions {
    grid-area: actions;
  }

  /* Send/Clear fill the keyboard's height, Send twice as tall. */
  .actions :global(.ds-button) {
    flex: 1;
    min-width: 4.5rem;
  }

  .actions :global(.ds-button:first-child) {
    flex: 2;
  }

  /* Bigger tap targets while drawing on a phone. */
  .tools :global(.ds-button),
  .pages :global(.ds-button),
  .actions :global(.ds-button) {
    min-height: 44px;
    min-width: 44px;
    touch-action: manipulation;
  }

  /* The color and pen-size buttons each share the width of the tools column. */
  .colors,
  .sizes {
    display: flex;
    gap: 0.25rem;
  }

  .tools .colors :global(.ds-button),
  .tools .sizes :global(.ds-button) {
    flex: 1;
    min-width: 0;
    padding: 0;
  }

  .swatch {
    width: 16px;
    height: 16px;
    border: 1px solid #555;
    border-radius: 2px;
  }

  .swatch.black {
    background: #111111;
  }

  .swatch.rainbow {
    background: linear-gradient(135deg, #ff0000, #ff9900, #ffee00, #33cc33, #3399ff, #9933ff);
  }

  .dot {
    background: #1a1a1a;
  }

  .glyph {
    font-family: 'NDS12', monospace;
    font-size: 20px;
  }

  .stage {
    grid-area: canvas;
    position: relative;
  }

  .overlay {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    pointer-events: none;
  }

  canvas {
    touch-action: none;
    cursor: crosshair;
  }

  /* Phones: tools, canvas, then page buttons | Send/Clear, then a full-width keyboard. */
  @media (max-width: 640px) {
    .pictome {
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas:
        'tools tools'
        'canvas canvas'
        'pages actions'
        'keys keys';
    }

    .tools,
    .pages,
    .actions {
      flex-direction: row;
      flex-wrap: wrap;
    }

    .actions :global(.ds-button),
    .actions :global(.ds-button:first-child) {
      flex: 0 1 auto;
    }

    .tools .colors :global(.ds-button),
    .tools .sizes :global(.ds-button) {
      min-width: 44px;
    }
  }
</style>
