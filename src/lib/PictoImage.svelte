<script lang="ts">
	import PixelSpinner from '#lib/PixelSpinner.svelte';

	let { src, alt }: { src: string; alt: string } = $props();

	let loaded = $state(false);

	$effect(() => {
		src;
		loaded = false;
	});
</script>

<div class="slot">
	<img
		class="picto-frame"
		class:hidden={!loaded}
		{src}
		{alt}
		onload={() => (loaded = true)}
		onerror={() => (loaded = true)}
	/>
	{#if !loaded}
		<div class="picto-frame placeholder">
			<PixelSpinner size={44} label="Loading picto" />
		</div>
	{/if}
</div>

<style>
	.slot {
		position: relative;
	}

	/* Same ratio as the drawing canvas, so the space is reserved before the PNG arrives. */
	img {
		aspect-ratio: 228 / 128;
	}

	.hidden {
		visibility: hidden;
	}

	.placeholder {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		color: #a24bd6;
	}
</style>
