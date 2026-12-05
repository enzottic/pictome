<script lang="ts">
  import type { Snippet } from 'svelte';

  // `actions` renders extra buttons (e.g. Send) in the right-hand column under Clear.
  let { actions }: { actions?: Snippet } = $props();

  const CANVAS_WIDTH = 228;
  const CANVAS_HEIGHT = 80;
  const DISPLAY_SCALE = 4;

  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null = null;
  let currentColor = $state('#ff3e00');
  let isEraser = $state(false);

  // Drawing state is per-gesture and doesn't need to be reactive.
  let isDrawing = false;
  let lastPoint: { x: number; y: number } | null = null;

  const pixels: (string | null)[] = Array(CANVAS_WIDTH * CANVAS_HEIGHT).fill(null);

  function getCtx() {
    ctx ??= canvas.getContext('2d');
    return ctx;
  }

  // Public API: parents call this via `bind:this` on <PictomeCanvas />.
  export function toBlob(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error('Canvas to Blob conversion failed'));
      }, 'image/png');
    });
  }

  function setPixel(x: number, y: number) {
    if (x < 0 || x >= CANVAS_WIDTH || y < 0 || y >= CANVAS_HEIGHT) return;
    const c = getCtx();
    if (!c) return;

    const color = isEraser ? null : currentColor;
    pixels[y * CANVAS_WIDTH + x] = color;

    if (color) {
      c.fillStyle = color;
      c.fillRect(x, y, 1, 1);
    } else {
      c.clearRect(x, y, 1, 1);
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

  function handlePointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    // Stops the browser from starting a text selection or long-press menu mid-stroke.
    e.preventDefault();
    isDrawing = true;
    canvas.setPointerCapture(e.pointerId);
    const p = toCanvasCoords(e);
    setPixel(p.x, p.y);
    lastPoint = p;
  }

  function handlePointerMove(e: PointerEvent) {
    if (!isDrawing) return;
    const p = toCanvasCoords(e);
    if (lastPoint) {
      drawLine(lastPoint.x, lastPoint.y, p.x, p.y);
    } else {
      setPixel(p.x, p.y);
    }
    lastPoint = p;
  }

  function stopDrawing() {
    isDrawing = false;
    lastPoint = null;
  }

  function clearCanvas() {
    pixels.fill(null);
    getCtx()?.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }
</script>

<div class="pictome">
  <div class="tools">
    <input type="color" aria-label="Pen color" bind:value={currentColor} oninput={() => (isEraser = false)} />
    <button type="button" class="ds-button" aria-pressed={!isEraser} onclick={() => (isEraser = false)}>Pen</button>
    <button type="button" class="ds-button" aria-pressed={isEraser} onclick={() => (isEraser = true)}>Eraser</button>
  </div>

  <canvas
    bind:this={canvas}
    width={CANVAS_WIDTH}
    height={CANVAS_HEIGHT}
    style:max-width="{CANVAS_WIDTH * DISPLAY_SCALE}px"
    style:aspect-ratio="{CANVAS_WIDTH} / {CANVAS_HEIGHT}"
    onpointerdown={handlePointerDown}
    onpointermove={handlePointerMove}
    onpointerup={stopDrawing}
    onpointercancel={stopDrawing}
    onlostpointercapture={stopDrawing}
    oncontextmenu={(e) => e.preventDefault()}
  ></canvas>

  <div class="actions">
    {@render actions?.()}
    <button type="button" class="ds-button" onclick={clearCanvas}>Clear</button>
  </div>
</div>

<style>
  /* Pen settings | canvas | Send/Clear. Drawing UI, not text: no selecting labels on mobile. */
  .pictome {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: 'tools canvas actions';
    align-items: center;
    gap: 0.75rem;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
  }

  .tools,
  .actions {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .tools {
    grid-area: tools;
  }

  .actions {
    grid-area: actions;
  }

  /* Bigger tap targets while drawing on a phone. */
  .pictome :global(.ds-button),
  .tools input {
    min-height: 44px;
    min-width: 44px;
    touch-action: manipulation;
  }

  .tools input {
    width: 100%;
  }

  canvas {
    grid-area: canvas;
    display: block;
    box-sizing: border-box;
    width: 100%;
    height: auto;
    border: 2px solid #333;
    image-rendering: pixelated;
    image-rendering: crisp-edges;
    touch-action: none;
    cursor: crosshair;
    background-size: 16px 16px;
  }

  /* Phones: not enough width for side columns, so stack tools above and actions below. */
  @media (max-width: 640px) {
    .pictome {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'tools' 'canvas' 'actions';
    }

    .tools,
    .actions {
      flex-direction: row;
      flex-wrap: wrap;
    }

    .actions {
      justify-content: flex-end;
    }

    .tools input {
      width: auto;
    }
  }
</style>
