<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import favicon from '#lib/assets/favicon.svg';
	import AuthControls from '#lib/AuthControls.svelte';
	import Coffee from '#lib/icons/Coffee.svelte';
	import { initClerk } from '#lib/clerk.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	onMount(() => {
		initClerk();
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>pictome</title>
</svelte:head>

<header>
	<a href="/" class="brand">pictome</a>
	<AuthControls />
</header>

{@render children()}

<footer>
	<p class="credit">created by <a href="https://enzottic.me">enzo</a></p>
	<a class="ds-button" href="https://ko-fi.com/enzottic">
		<Coffee />
		buy me a coffee
	</a>
	<p>
		<a href="https://fontstruct.com/fontstructors/caveras">NDS12</a> font by Caveras,
		<a href="https://creativecommons.org/licenses/by-nc-sa/3.0/">CC BY-NC-SA 3.0</a>
	</p>
</footer>

<style>
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.75rem 1rem;
		border-bottom: 1px solid #eee;
	}

	footer {
		padding: 2rem 1rem 1rem;
		text-align: center;
		font-size: 0.95rem;
		color: #888;
	}

	footer p a {
		color: inherit;
	}

	.credit {
		margin: 0 0 0.5rem;
		font-size: 1.25rem;
		color: #555;
	}

	/* Big like a heading, without being one (each page has its own h1). */
	.brand {
		font-size: 1.875rem;
		font-weight: 600;
		line-height: 1;
		/* The font's ascent leaves empty room above the letters, so trim the
		   line box to the lowercase glyphs and let flex center those. */
		text-box: trim-both ex alphabetic;
		text-decoration: none;
		color: inherit;
	}
</style>
