<script lang="ts">
	import { apiFetch, auth, openSignIn } from '#lib/clerk.svelte.ts';

	type Profile = { userId: string; handle: string | null };
	type Message = { id: string; createdAt: string; url: string };

	let profile = $state<Profile | null>(null);
	let messages = $state<Message[]>([]);
	let handleInput = $state('');
	let saving = $state(false);
	let error = $state<string | null>(null);

	// Only refetch when the signed-in user actually changes (Clerk replaces the
	// user object on any update, but the ID stays the same).
	const signedInId = $derived(auth.user?.id ?? null);

	$effect(() => {
		if (signedInId) {
			loadProfile();
		} else {
			profile = null;
			messages = [];
		}
	});

	const inboxLink = $derived(profile?.handle ? `${location.origin}/u/${profile.handle}` : null);

	async function loadProfile() {
		error = null;
		const res = await apiFetch('/api/me');
		if (!res.ok) {
			error = 'Could not load your profile.';
			return;
		}
		profile = await res.json();
		if (profile?.handle) await loadMessages();
	}

	async function loadMessages() {
		const res = await apiFetch('/api/me/messages');
		if (res.ok) messages = (await res.json()).messages;
	}

	async function claimHandle(event: SubmitEvent) {
		event.preventDefault();
		saving = true;
		error = null;
		const res = await apiFetch('/api/me/handle', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ handle: handleInput })
		});
		saving = false;
		const body = await res.json();
		if (!res.ok) {
			error = body.error ?? 'Could not save your handle.';
			return;
		}
		profile = { userId: body.userId, handle: body.handle };
		await loadMessages();
	}

	async function deleteMessage(message: Message) {
     	const res = await apiFetch(`/api/me/messages/${message.id}`, {
          method: 'DELETE',
          headers: {'Content-Type': 'application/json'},
      })

		if (res.ok) messages = messages.filter((m) => m.id !== message.id)
	}

</script>

<main>
	{#if !auth.loaded}
		<!-- waiting for Clerk -->
	{:else if !auth.user}
		<h1>pictome</h1>
		<p>Get an inbox your friends can leave Pictos in.</p>
		<button type="button" class="ds-button" onclick={openSignIn}>Sign in to get yours</button>
	{:else if !profile}
		<p>Loading…</p>
	{:else if !profile.handle}
		<h1>Pick your handle</h1>
		<p>Your inbox link will be <code>{location.origin}/u/<strong>{handleInput || 'yourname'}</strong></code></p>
		<form onsubmit={claimHandle}>
			<input
				bind:value={handleInput}
				placeholder="yourname"
				pattern="[a-z0-9_]{'{3,20}'}"
				title="3-20 characters: a-z, 0-9 and _"
				autocapitalize="none"
				autocomplete="off"
				required
			/>
			<button type="submit" class="ds-button" disabled={saving}><span class="ds-badge">A</span>{saving ? 'Saving…' : 'Claim'}</button>
		</form>
	{:else}
		<h1>Your inbox</h1>
		<p>Share this link: <a href={inboxLink}>{inboxLink}</a></p>
		<button type="button" class="ds-button" onclick={loadMessages}>Refresh</button>

		{#if messages.length === 0}
			<p>No messages yet.</p>
		{:else}
			<ul class="messages">
				{#each messages as message (message.id)}
					<li>
						<img class="picto-frame" src={message.url} alt="A drawing left in your inbox" />
						<div class="meta">
							<time datetime={message.createdAt}>{new Date(message.createdAt).toLocaleString()}</time>
							<button class="ds-button" onclick={() => deleteMessage(message)}>Delete</button>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}

	{#if error}
		<p class="error">{error}</p>
	{/if}
</main>

<style>
	main {
		max-width: 48rem;
		margin: 0 auto;
		padding: 1.5rem 1rem;
	}

	form {
		display: flex;
		gap: 0.5rem;
	}

	input {
		font: inherit;
		padding: 0.35rem 0.6rem;
	}

	/* One message per row, each drawing stretched to the full page width. */
	.messages {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 0.5rem;
	}

	.meta time {
		font-size: 1rem;
		color: #555;
	}

	.error {
		color: #b00020;
	}
</style>
