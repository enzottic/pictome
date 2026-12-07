<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import PictoKeyboard from './PictoKeyboard.svelte';
	import { PEN_SIZES, PictomeEditor } from '#lib/pictome/editor.svelte.ts';
	import { FRAME_COLORS } from '#lib/pictome/frames.ts';
	import { OUT_HEIGHT, OUT_WIDTH } from '#lib/pictome/page.ts';

	// `actions` renders above Clear, right of the keyboard. `overlay` sits on the canvas without blocking it.
	let { actions, overlay }: { actions?: Snippet; overlay?: Snippet } = $props();

	const editor = new PictomeEditor();
	let canvas: HTMLCanvasElement;
	let keyboardPage = $state<'abc' | 'symbols'>('abc');

	onMount(() => editor.attach(canvas));

	export function toBlob() {
		return editor.toBlob();
	}

	export function clearCanvas() {
		editor.reset();
	}

	// Keys go to the canvas unless they're meant for a text field, a dialog, or a focused link or button.
	function handleKeydown(e: KeyboardEvent) {
		const target = e.target instanceof Element ? e.target : null;
		if (target?.closest('input, textarea, select, [contenteditable], dialog, [role="dialog"], [aria-modal="true"]')) return;
		if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
			editor.undo();
			return e.preventDefault();
		}
		if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
		if ((e.key === 'Enter' || e.key === ' ') && target?.closest('a, button, [role="button"], summary')) return;

		if (e.key === 'Backspace') editor.backspace();
		else if (e.key === 'Enter') editor.typeText('\n');
		else if (e.key === 'Escape') editor.editMessage();
		else if (Array.from(e.key).length === 1) editor.typeText(e.key);
		else return;
		e.preventDefault();
	}

	// Clicked buttons don't take focus, so physical Enter/Space keep typing into the canvas.
	function keepFocusOffButtons(e: PointerEvent) {
		if (e.target instanceof Element && e.target.closest('button')) e.preventDefault();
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
					aria-pressed={!editor.isEraser && editor.colorMode === mode}
					onclick={() => editor.setColorMode(mode)}
				>
					<span class="swatch {mode}"></span>
				</button>
			{/each}
		</div>
		<div class="sizes">
			{#each PEN_SIZES as size (size)}
				<button
					type="button"
					class="ds-button"
					aria-label="{size}×{size} pen"
					aria-pressed={!editor.isEraser && editor.penSize === size}
					onclick={() => editor.setPenSize(size)}
				>
					<span class="dot" style:width="{size * 3}px" style:height="{size * 3}px"></span>
				</button>
			{/each}
		</div>
		<button type="button" class="ds-button" aria-pressed={editor.isEraser} onclick={() => editor.selectEraser()}>
			Eraser
		</button>
		<button type="button" class="ds-button" disabled={!editor.canUndo} onclick={() => editor.undo()}>Undo</button>
	</div>

	<div class="stage">
		<canvas
			bind:this={canvas}
			width={OUT_WIDTH}
			height={OUT_HEIGHT}
			style:aspect-ratio="{OUT_WIDTH} / {OUT_HEIGHT}"
			onpointerdown={(e) => editor.pointerDown(e)}
			onpointermove={(e) => editor.pointerMove(e)}
			onpointerup={() => editor.pointerUp()}
			onpointercancel={() => editor.pointerUp()}
			onlostpointercapture={() => editor.pointerUp()}
			oncontextmenu={(e) => e.preventDefault()}
		></canvas>
		<div class="overlay">{@render overlay?.()}</div>
	</div>

	<div class="frames" role="group" aria-label="Frame color">
		{#each FRAME_COLORS as color (color.id)}
			<button
				type="button"
				aria-label="{color.label} frame"
				aria-pressed={editor.theme === color}
				title={color.label}
				style:--swatch={color.frame}
				onclick={() => (editor.theme = color)}
			></button>
		{/each}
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
			onclick={() => (keyboardPage = 'symbols')}
		>
			♥★
		</button>
	</div>

	<div class="keys">
		<PictoKeyboard
			bind:page={keyboardPage}
			ontype={(value) => editor.typeText(value)}
			onbackspace={() => editor.backspace()}
		/>
	</div>

	<div class="actions">
		{@render actions?.()}
		<button type="button" class="ds-button" disabled={!editor.canUndo} onclick={() => editor.clear()}>Clear</button>
	</div>
</div>

<style>
	.pictome {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		grid-template-areas:
			'tools canvas canvas'
			'. frames frames'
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
		min-width: 0;
	}

	.actions {
		grid-area: actions;
	}

	/* Send (from the parent) and Clear fill the keyboard's height, Send twice as tall. */
	.actions :global(.ds-button) {
		flex: 1;
		min-width: 4.5rem;
	}

	.actions :global(.ds-button:first-child) {
		flex: 2;
	}

	.tools .ds-button,
	.pages .ds-button,
	.actions :global(.ds-button) {
		min-height: 44px;
		min-width: 44px;
		touch-action: manipulation;
	}

	.colors,
	.sizes {
		display: flex;
		gap: 0.25rem;
	}

	.colors .ds-button,
	.sizes .ds-button {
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

	.frames {
		grid-area: frames;
		display: flex;
		justify-content: center;
		flex-wrap: wrap;
		margin-top: -0.25rem;
	}

	.frames button {
		width: 44px;
		height: 44px;
		padding: 0;
		border: none;
		background: none;
		cursor: pointer;
		touch-action: manipulation;
		display: grid;
		place-items: center;
	}

	.frames button::before {
		content: '';
		width: 24px;
		height: 24px;
		border-radius: 50%;
		background: var(--swatch);
		border: 2px solid #ffffff;
		box-shadow: 0 0 0 1px #7b7b7b;
	}

	.frames button[aria-pressed='true']::before {
		box-shadow: 0 0 0 3px #1a1a1a;
	}

	.frames button:focus-visible {
		outline: 2px solid #3a8ee6;
		outline-offset: -2px;
		border-radius: 50%;
	}

	canvas {
		display: block;
		width: 100%;
		height: auto;
		image-rendering: pixelated;
		image-rendering: crisp-edges;
		touch-action: none;
		cursor: crosshair;
	}

	@media (max-width: 640px) {
		.pictome {
			grid-template-columns: minmax(0, 1fr) auto;
			grid-template-areas:
				'tools tools'
				'canvas canvas'
				'frames frames'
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

		.colors .ds-button,
		.sizes .ds-button {
			min-width: 44px;
		}
	}
</style>
