<script lang="ts">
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

  function exportPNG() {
    const link = document.createElement('a');
    link.download = 'pixel-art.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  }
</script>

<div class="toolbar">
  <input type="color" bind:value={currentColor} oninput={() => (isEraser = false)} />
  <button class:active={!isEraser} onclick={() => (isEraser = false)}>Pen</button>
  <button class:active={isEraser} onclick={() => (isEraser = true)}>Eraser</button>
  <button onclick={clearCanvas}>Clear</button>
  <button onclick={exportPNG}>Export PNG</button>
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
></canvas>

<style>
  .toolbar {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }

  canvas {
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

  button.active {
    background: #333;
    color: white;
  }
</style>
