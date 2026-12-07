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

<div class="app">
	<header>
		<a href="/" class="brand">pictome</a>
		<AuthControls />
	</header>

	<div class="content">
		{@render children()}
	</div>

	<footer>
		<div class="credits">
			<p class="credit">created by <a href="https://enzottic.me">enzo</a></p>
			<p>
				<a href="https://fontstruct.com/fontstructors/caveras">NDS12</a> font by Caveras,
				<a href="https://creativecommons.org/licenses/by-nc-sa/3.0/">CC BY-NC-SA 3.0</a>
			</p>
		</div>
		<a class="ds-button" href="https://ko-fi.com/enzottic" target="_blank" rel="noopener">
			<Coffee />
			buy me a coffee
		</a>
	</footer>
</div>

<style>
	/* Content grows to fill the screen, so the footer sits at the bottom on
	   short pages and after the content on long ones. */
	.app {
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
	}

	.content {
		flex: 1;
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.75rem 1rem;
		border-bottom: 1px solid #eee;
	}

	footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem 1.5rem;
		padding: 0.75rem 1rem;
		border-top: 1px solid #eee;
		font-size: 0.95rem;
		color: #888;
	}

	footer p {
		margin: 0;
	}

	footer p a {
		color: inherit;
	}

	.credits {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.credit {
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
