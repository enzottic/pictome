<script lang="ts">
	import { auth, openSignIn, openSignUp, userButton } from '#lib/clerk.svelte.ts';
</script>

<div class="auth">
	{#if auth.error}
		<span class="error" title={auth.error}>Sign-in unavailable</span>
	{:else if !auth.loaded}
		<!-- Clerk is loading; render nothing to avoid a signed-out flash. -->
	{:else if auth.user}
		<div {@attach userButton}></div>
	{:else}
		<button type="button" class="ds-button" onclick={openSignIn}>Sign in</button>
		<button type="button" class="ds-button" onclick={openSignUp}>Sign up</button>
	{/if}
</div>

<style>
	.auth {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2rem;
	}

	.error {
		color: #b00020;
		font-size: 0.875rem;
	}
</style>
