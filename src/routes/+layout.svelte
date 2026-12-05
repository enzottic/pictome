<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import favicon from '#lib/assets/favicon.svg';
	import AuthControls from '#lib/AuthControls.svelte';
	import { initClerk } from '#lib/clerk.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	onMount(() => {
		initClerk();
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<header>
	<a href="/" class="brand">pictome</a>
	<AuthControls />
</header>

{@render children()}

<style>
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.75rem 1rem;
		border-bottom: 1px solid #eee;
	}

	.brand {
		font-weight: 600;
		text-decoration: none;
		color: inherit;
	}
</style>
