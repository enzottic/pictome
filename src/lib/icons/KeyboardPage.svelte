<script lang="ts">
	import type { KeyboardPage } from '#lib/components/PictoKeyboard.svelte';

	let { page, size = 2 }: { page: KeyboardPage; size?: number } = $props();

	const ART: Record<KeyboardPage, string[]> = {
		abc: [
			'..#......',
			'.#.#.....',
			'.#.#...#.',
			'#####.#..',
			'#...##...',
			'#...#.##.',
			'...#...#.',
			'..#....#.',
			'.#.....#.',
			'#......#.'
		],
		accents: [
			'..#..',
			'...#.',
			'.....',
			'..#..',
			'.#.#.',
			'.#.#.',
			'.#.#.',
			'#####',
			'#...#',
			'#...#',
			'#...#'
		],
		kana: [
			'...#.....',
			'########.',
			'...#.....',
			'..#####..',
			'.#.#.#.#.',
			'#..#.#..#',
			'#..##...#',
			'#..#...#.',
			'.##.#.#..'
		],
		symbols: [
			'..###..',
			'.#...#.',
			'#..##.#',
			'#.#.#.#',
			'#.#.#.#',
			'#.#.#.#',
			'#..###.',
			'.#.....',
			'..####.'
		],
		emoticons: [
			'#########',
			'#.......#',
			'#..#.#..#',
			'#..#.#..#',
			'#.......#',
			'#.#...#.#',
			'#..###..#',
			'#.......#',
			'#########'
		]
	};

	const rows = $derived(ART[page]);
	const pixels = $derived(
		rows.flatMap((row, y) => Array.from(row).flatMap((c, x) => (c === '#' ? [{ x, y }] : [])))
	);
</script>

<svg
	aria-hidden="true"
	viewBox="0 0 {rows[0].length} {rows.length}"
	width={size * rows[0].length}
	height={size * rows.length}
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
