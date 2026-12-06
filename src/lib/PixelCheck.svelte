<script lang="ts">
	let { size = 5, label = 'Done' }: { size?: number; label?: string } = $props();

	// Chunky checkmark on a 10x6 pixel grid: [row, columns].
	const ROWS: [number, number[]][] = [
		[0, [8, 9]],
		[1, [7, 8]],
		[2, [0, 1, 6, 7]],
		[3, [1, 2, 5, 6]],
		[4, [2, 3, 4, 5]],
		[5, [3, 4]]
	];
	const pixels = ROWS.flatMap(([y, xs]) => xs.map((x) => ({ x, y })));
</script>

<svg
	class="check"
	role="img"
	aria-label={label}
	viewBox="0 0 10 7"
	width={size * 10}
	height={size * 7}
	shape-rendering="crispEdges"
>
	{#each pixels as { x, y } (`${x},${y}`)}
		<rect {x} y={y + 1} width="1" height="1" fill="#1b6b2f" />
	{/each}
	{#each pixels as { x, y } (`${x},${y}`)}
		<rect {x} {y} width="1" height="1" fill="#3fcf5f" />
	{/each}
</svg>

<style>
	.check {
		display: block;
		flex: none;
		/* Stepped pop-in so the pixels stay crisp. */
		animation: pop 0.3s steps(3) both;
	}

	@keyframes pop {
		from {
			opacity: 0;
			transform: translateY(0.75rem);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}
</style>
