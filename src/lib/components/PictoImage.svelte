<script lang="ts">
	import PixelSpinner from '#lib/components/PixelSpinner.svelte';

	let { src, alt }: { src: string; alt: string } = $props();

	let loaded = $state(false);

	$effect(() => {
		src;
		loaded = false;
	});
</script>

<div class="slot">
	<img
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

	/* Same ratio as the framed canvas, so the space is reserved before the PNG arrives. */
	img {
		display: block;
		width: 100%;
		height: auto;
		aspect-ratio: 230 / 130;
		image-rendering: pixelated;
		image-rendering: crisp-edges;
	}

	.hidden {
		visibility: hidden;
	}

	.placeholder {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		color: #9a9a9a;
	}
</style>
