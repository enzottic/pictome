<script lang="ts">
	let { size = 2 }: { size?: number } = $props();

	// 7x8 pixel grid, a tilted eraser on a line: [row, columns].
	const ROWS: [number, number[]][] = [
		[0, [4]],
		[1, [3, 5]],
		[2, [2, 6]],
		[3, [1, 2, 5]],
		[4, [0, 1, 2, 3]],
		[5, [1, 2, 3]],
		[6, [2]],
		[7, [0, 1, 2, 3, 4, 5, 6]]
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
