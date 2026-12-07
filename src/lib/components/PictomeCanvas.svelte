<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import PictoKeyboard, { type KeyboardPage } from './PictoKeyboard.svelte';
	import KeyboardPageIcon from '../icons/KeyboardPage.svelte';
	import Eraser from '../icons/Eraser.svelte';
	import Share from '../icons/Share.svelte';
	import Undo from '../icons/Undo.svelte';
	import { PEN_SIZES, PictomeEditor } from '#lib/pictome/editor.svelte.ts';
	import { FRAME_COLORS } from '#lib/pictome/frames.ts';
	import { OUT_HEIGHT, OUT_WIDTH } from '#lib/pictome/page.ts';

	// `heading` renders centered above the canvas; `actions` above Clear, right of the keyboard.
	let {
		heading,
		actions,
		onshare
	}: { heading?: Snippet; actions?: Snippet; onshare?: () => void } = $props();

	const editor = new PictomeEditor();
	let canvas: HTMLCanvasElement;
	let keyboardPage = $state<KeyboardPage>('abc');
	const PAGES: { page: KeyboardPage; label: string }[] = [
		{ page: 'abc', label: 'Letters and numbers' },
		{ page: 'accents', label: 'Accents' },
		{ page: 'kana', label: 'Kana' },
		{ page: 'symbols', label: 'Symbols' },
		{ page: 'emoticons', label: 'Emoticons' }
	];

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
	{#if heading}
		<div class="heading">{@render heading()}</div>
	{/if}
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
					aria-label="{size}×{size} size"
					aria-pressed={editor.penSize === size}
					onclick={() => editor.setPenSize(size)}
				>
					<span class="dot" style:width="{size * 3}px" style:height="{size * 3}px"></span>
				</button>
			{/each}
		</div>
		<button
			type="button"
			class="ds-button eraser"
			aria-label="Eraser"
			title="Eraser"
			aria-pressed={editor.isEraser}
			onclick={() => editor.selectEraser()}
		>
			<Eraser size={3} />
		</button>
		<div class="history">
			<button
				type="button"
				class="ds-button"
				aria-label="Undo"
				title="Undo"
				disabled={!editor.canUndo}
				onclick={() => editor.undo()}
			>
				<Undo size={3} />
			</button>
			{#if onshare}
				<button type="button" class="ds-button" aria-label="Share" title="Share" onclick={onshare}>
					<Share size={3} />
				</button>
			{/if}
		</div>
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
			onpointerleave={() => editor.pointerLeave()}
			oncontextmenu={(e) => e.preventDefault()}
		></canvas>
		{#if editor.eraserSquare}
			{@const square = editor.eraserSquare}
			<div
				class="eraser-square"
				style:left="{(square.x / OUT_WIDTH) * 100}%"
				style:top="{(square.y / OUT_HEIGHT) * 100}%"
				style:width="{(square.size / OUT_WIDTH) * 100}%"
				style:height="{(square.size / OUT_HEIGHT) * 100}%"
			></div>
		{/if}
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
		{#each PAGES as { page, label } (page)}
			<button
				type="button"
				class="ds-button"
				aria-label={label}
				title={label}
				aria-pressed={keyboardPage === page}
				onclick={() => (keyboardPage = page)}
			>
				<KeyboardPageIcon {page} />
			</button>
		{/each}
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
	/* Canvas and keyboard share the middle column, so they're the same width and
	   centered. The side columns match: tools and page tabs on the left, frame
	   colors and actions on the right. */
	.pictome {
		--side: 4.75rem;
		display: grid;
		grid-template-columns: var(--side) minmax(0, 1fr) var(--side);
		grid-template-areas:
			'. heading .'
			'tools canvas frames'
			'pages keys actions';
		gap: 0.5rem;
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

	/* Pen tools centered beside the canvas, Undo and Share level with its bottom edge. */
	.tools {
		grid-area: tools;
	}

	.colors,
	.history {
		margin-top: auto;
	}

	/* Five page tabs stacked to the keyboard's height. */
	.pages {
		grid-area: pages;
		gap: 0.25rem;
	}

	.pages .ds-button {
		flex: 1;
		padding: 0;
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
	}

	.actions :global(.ds-button:first-child) {
		flex: 2;
	}

	.tools .ds-button,
	.actions :global(.ds-button) {
		min-height: 44px;
		min-width: 44px;
		touch-action: manipulation;
	}

	.colors,
	.sizes,
	.history {
		display: flex;
		gap: 0.25rem;
	}

	.colors .ds-button,
	.sizes .ds-button,
	.history .ds-button {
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

	.heading {
		grid-area: heading;
		text-align: center;
	}

	.stage {
		grid-area: canvas;
		position: relative;
	}

	/* Beside the canvas, the swatches squeeze to fit its height rather than stretch the row. */
	.frames {
		grid-area: frames;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: center;
		contain: size;
	}

	.frames button {
		flex: 0 1 44px;
		min-height: 0;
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

	/* Drawn just outside the pixels the eraser clears: dark against the paper, white against ink. */
	.eraser-square {
		position: absolute;
		pointer-events: none;
		outline: 1px solid #1a1a1a;
		box-shadow: 0 0 0 2px #ffffff;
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
				'heading heading'
				'tools tools'
				'canvas canvas'
				'frames frames'
				'pages actions'
				'keys keys';
		}

		.pages,
		.actions,
		.frames {
			flex-direction: row;
			flex-wrap: wrap;
		}

		.frames {
			contain: none;
			margin-top: -0.25rem;
		}

		/* Every tool in one row, narrowing evenly on small phones rather than wrapping. */
		.tools {
			flex-direction: row;
			justify-content: center;
			gap: 0.25rem;
		}

		.colors,
		.sizes,
		.history {
			display: contents;
		}

		.tools .ds-button {
			flex: 0 1 44px;
			min-width: 0;
			padding: 0;
		}

		.sizes > :first-child,
		.eraser,
		.history > :first-child {
			margin-left: 0.25rem;
		}

		.actions :global(.ds-button),
		.actions :global(.ds-button:first-child) {
			flex: 0 1 auto;
		}
	}
</style>
