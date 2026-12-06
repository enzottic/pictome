<script lang="ts">
	let { size = 22, label = 'Working' }: { size?: number; label?: string } = $props();

	const CENTER = 5;
	// Clockwise from north. Straight prongs sit slightly farther out than diagonal
	// ones so all eight look the same length on the pixel grid.
	const DIRECTIONS = [
		{ dx: 0, dy: -1, steps: [3, 4, 5] },
		{ dx: 1, dy: -1, steps: [2, 3, 4] },
		{ dx: 1, dy: 0, steps: [3, 4, 5] },
		{ dx: 1, dy: 1, steps: [2, 3, 4] },
		{ dx: 0, dy: 1, steps: [3, 4, 5] },
		{ dx: -1, dy: 1, steps: [2, 3, 4] },
		{ dx: -1, dy: 0, steps: [3, 4, 5] },
		{ dx: -1, dy: -1, steps: [2, 3, 4] }
	];
</script>

<svg
	class="spinner"
	role="status"
	aria-label={label}
	viewBox="0 0 11 11"
	width={size}
	height={size}
	shape-rendering="crispEdges"
>
	{#each DIRECTIONS as { dx, dy, steps }, i (i)}
		<g class="prong" style:--i={i}>
			{#each steps as step (step)}
				<rect x={CENTER + dx * step} y={CENTER + dy * step} width="1" height="1" fill="currentColor" />
			{/each}
		</g>
	{/each}
</svg>

<style>
	.spinner {
		display: block;
		flex: none;
	}

	/* Stepped, not smooth, so the pixels never blur: one brightness level per prong. */
	.prong {
		animation: trail 0.8s steps(8, jump-none) infinite;
		animation-delay: calc(var(--i) * 0.1s - 0.8s);
	}

	@keyframes trail {
		from {
			opacity: 1;
		}
		to {
			opacity: 0.2;
		}
	}
</style>
