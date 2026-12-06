<script lang="ts">
	let { size = 2 }: { size?: number } = $props();

	// 7x8 pixel grid: [row, columns].
	const ROWS: [number, number[]][] = [
		[0, [2, 3, 4]],
		[1, [0, 1, 2, 3, 4, 5, 6]],
		[2, [1, 2, 3, 4, 5]],
		[3, [1, 3, 5]],
		[4, [1, 3, 5]],
		[5, [1, 3, 5]],
		[6, [1, 3, 5]],
		[7, [1, 2, 3, 4, 5]]
	];
	const pixels = ROWS.flatMap(([y, xs]) => xs.map((x) => ({ x, y })));
</script>

<svg
	aria-hidden="true"
	viewBox="0 0 7 8"
	width={size * 7}
	height={size * 8}
	shape-rendering="crispEdges"
>
	{#each pixels as { x, y } (`${x},${y}`)}
		<rect {x} {y} width="1" height="1" fill="currentColor" />
	{/each}
</svg>

<style>
	svg {
		display: block;
		flex: none;
	}
</style>
