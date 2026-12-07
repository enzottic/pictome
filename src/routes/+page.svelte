<script lang="ts">
	import { apiFetch, auth, openSignIn, reloadUser } from '#lib/clerk.svelte.ts';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import PageLoading from '#lib/components/PageLoading.svelte';
	import PictoImage from '#lib/components/PictoImage.svelte';
	import PixelCheck from '#lib/components/PixelCheck.svelte';
	import PixelShare from '#lib/components/PixelShare.svelte';
	import PixelTrash from '#lib/components/PixelTrash.svelte';
	import SharePicto from '#lib/components/SharePicto.svelte';

	type Profile = { userId: string; handle: string | null };
	type Message = { id: string; createdAt: string; url: string };

	const REFRESH_MS = 45_000;

	let profile = $state<Profile | null>(null);
	let messages = $state<Message[]>([]);
	let handleInput = $state('');
	let saving = $state(false);
	let error = $state<string | null>(null);
	let pendingDelete = $state<Message | null>(null);
	let sharing = $state<{ name: string; load: () => Promise<Blob> } | null>(null);
	let copied = $state(false);
	let copiedTimer: ReturnType<typeof setTimeout> | undefined;
	let now = $state(Date.now());

	// Newest message time from the previous visit; undefined until the first load.
	let seenBefore = $state<string | null | undefined>(undefined);

	const canShare = typeof navigator.share === 'function';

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

	// Replaces a refresh button: check again when the tab comes back, and now and then while it's open.
	$effect(() => {
		if (!profile?.handle) return;
		const refreshIfVisible = () => {
			if (!document.hidden) loadMessages();
		};
		const timer = setInterval(refreshIfVisible, REFRESH_MS);
		document.addEventListener('visibilitychange', refreshIfVisible);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', refreshIfVisible);
		};
	});

	const inboxLink = $derived(profile?.handle ? `${location.origin}/u/${profile.handle}` : null);
	const displayLink = $derived(profile?.handle ? `${location.host}/u/${profile.handle}` : null);

	const newCount = $derived(messages.filter(isNew).length);

	function isNew(message: Message) {
		return seenBefore != null && Date.parse(message.createdAt) > Date.parse(seenBefore);
	}

	function markSeen() {
		const key = `pictome:lastSeen:${profile!.userId}`;
		if (seenBefore === undefined) seenBefore = localStorage.getItem(key);
		const newest = Math.max(...messages.map((m) => Date.parse(m.createdAt)));
		if (Number.isFinite(newest)) localStorage.setItem(key, new Date(newest).toISOString());
	}

	const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
	const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
		['year', 31_536_000],
		['month', 2_592_000],
		['week', 604_800],
		['day', 86_400],
		['hour', 3_600],
		['minute', 60]
	];

	function timeAgo(iso: string) {
		const seconds = (Date.parse(iso) - now) / 1000;
		for (const [unit, size] of UNITS) {
			if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
		}
		return 'just now';
	}

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(inboxLink!);
		} catch {
			error = 'Could not copy the link.';
			return;
		}
		copied = true;
		clearTimeout(copiedTimer);
		copiedTimer = setTimeout(() => (copied = false), 1500);
	}

	function shareLink() {
		// Rejects when the user closes the share sheet; nothing to do then.
		navigator.share({ title: 'pictome', text: 'Leave me a Picto!', url: inboxLink! }).catch(() => {});
	}

	async function loadProfile() {
		error = null;
		seenBefore = undefined;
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
		if (!res.ok) return;
		messages = (await res.json()).messages;
		now = Date.now();
		markSeen();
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
		reloadUser();

		await loadMessages();
	}

	async function deleteMessage(message: Message) {
     	const res = await apiFetch(`/api/me/messages/${message.id}`, {
          method: 'DELETE',
          headers: {'Content-Type': 'application/json'},
      })

		if (res.ok) messages = messages.filter((m) => m.id !== message.id)
	}

	async function fetchPng(url: string) {
		const res = await fetch(url, { cache: 'no-store' });
		if (!res.ok) throw new Error(`Picto fetch failed: ${res.status}`);
		return res.blob();
	}

	async function freshUrl(id: string) {
		const res = await apiFetch(`/api/me/messages/${id}`);
		if (!res.ok) throw new Error(`Message fetch failed: ${res.status}`);
		return (await res.json()).url as string;
	}

	function share({ id, url }: Message) {
		// The signed URL may have expired since the list loaded; ask for a fresh one then.
		sharing = { name: id, load: () => fetchPng(url).catch(async () => fetchPng(await freshUrl(id))) };
	}

	function confirmDelete() {
		if (pendingDelete) deleteMessage(pendingDelete);
		pendingDelete = null;
	}
</script>

<main>
	{#if !auth.loaded}
		<!-- waiting for Clerk -->
	{:else if !auth.user}
		<h1>pictome</h1>
		<p>Send handcrafted messages to your friends</p>
		<button type="button" class="ds-button" onclick={openSignIn}>Sign in to get yours</button>
	{:else if !profile}
		<PageLoading />
	{:else if !profile.handle}
		<h1>Pick your handle</h1>
		<p>Your inbox link will be</p>
		<p class="link-preview">{location.host}/u/<span class="handle-preview">{handleInput || 'yourname'}</span></p>
		<form onsubmit={claimHandle}>
			<input
				bind:value={handleInput}
				placeholder="handle"
				pattern="[a-z0-9_]{'{3,20}'}"
				title="3-20 characters: a-z, 0-9 and _"
				autocapitalize="none"
				autocomplete="off"
				required
			/>
			<button type="submit" class="ds-button" disabled={saving}>{saving ? 'Saving…' : 'Claim'}</button>
		</form>
	{:else}
		<h1>
			Your inbox{#if newCount > 0}<span class="new-count"> · {newCount} new</span>{/if}
		</h1>

		<section class="share" aria-label="Your inbox link">
			<a class="share-link" href={inboxLink}>{displayLink}</a>
			<button type="button" class="ds-button copy" onclick={copyLink}>
				{#if copied}<PixelCheck size={2} label="" />Copied!{:else}Copy{/if}
			</button>
			{#if canShare}
				<button type="button" class="ds-button ds-button-blue" onclick={shareLink}>Share</button>
			{/if}
		</section>

		{#if messages.length === 0}
			<div class="picto-frame empty">
				<p class="empty-title">No Pictos yet</p>
			</div>
		{:else}
			<ul class="messages">
				{#each messages as message (message.id)}
					<li>
						<div class="meta">
							<span class="when">
								<time datetime={message.createdAt} title={new Date(message.createdAt).toLocaleString()}>
									{timeAgo(message.createdAt)}
								</time>
								{#if isNew(message)}<span class="new-badge">New</span>{/if}
							</span>
							<span class="actions">
								<button
									type="button"
									class="ds-button icon-button"
									aria-label="Share"
									title="Share"
									onclick={() => share(message)}
								>
									<PixelShare />
								</button>
								<button
									type="button"
									class="ds-button ds-button-red icon-button"
									aria-label="Delete"
									title="Delete"
									onclick={() => (pendingDelete = message)}
								>
									<PixelTrash />
								</button>
							</span>
						</div>
						<PictoImage src={message.url} alt="A drawing left in your inbox" />
					</li>
				{/each}
			</ul>
		{/if}
	{/if}

	{#if error}
		<p class="error">{error}</p>
	{/if}

	<ConfirmDialog
		open={pendingDelete !== null}
		title="Delete this Picto?"
		confirmLabel="Delete"
		onconfirm={confirmDelete}
		oncancel={() => (pendingDelete = null)}
	>
		<p>This can't be undone.</p>
	</ConfirmDialog>

	{#if profile?.handle}
		<SharePicto picto={sharing} handle={profile.handle} onclose={() => (sharing = null)} />
	{/if}
</main>

<style>
	main {
		max-width: 48rem;
		margin: 0 auto;
		padding: 1.5rem 1rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
	}

	form {
		display: flex;
		gap: 0.5rem;
	}

	input {
		box-sizing: border-box;
		min-height: 2.25rem;
		padding: 0.25rem 0.6rem;
		border: 2px solid #7b7b7b;
		border-radius: 4px;
		background: #ffffff;
		color: #1a1a1a;
	}

	input:focus-visible {
		outline: 2px solid #3a8ee6;
		outline-offset: 2px;
	}

	.link-preview {
		margin-top: 0;
		padding: 0.35rem 0.75rem;
		border: 2px solid #7b7b7b;
		border-radius: 6px;
		background: #f6f6f6;
		overflow-wrap: anywhere;
	}

	.handle-preview {
		color: #a24bd6;
	}

	/* One message per row. */
	.messages {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.5rem;
		width: 100%;
	}

	.messages li {
		width: 100%;
		max-width: 36rem;
	}

	.new-count {
		color: #a24bd6;
	}

	.share {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		box-sizing: border-box;
		width: 100%;
		max-width: 36rem;
		padding: 0.5rem;
		border: 2px solid #7b7b7b;
		border-radius: 6px;
		background: #f6f6f6;
	}

	.share-link {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-align: left;
		color: #1a1a1a;
		text-decoration: none;
	}

	.share-link:hover {
		text-decoration: underline;
	}

	/* Fits "Copied!" so the button doesn't resize when it flips. */
	.copy {
		min-width: 7.5em;
	}

	.empty {
		display: flex;
		flex-direction: column;
		justify-content: center;
		max-width: 36rem;
		margin-top: 1.5rem;
		aspect-ratio: 230 / 130;
		color: #555;
	}

	.empty p {
		margin: 0.25rem 0;
	}

	.empty-title {
		font-size: 1.875rem;
		color: #1a1a1a;
	}

	.meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 0.35rem;
		padding: 0 0.25rem;
	}

	.when {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		color: #555;
	}

	.new-badge {
		padding: 0.1rem 0.4rem;
		border-radius: 4px;
		background: #a24bd6;
		color: #ffffff;
		font-size: 0.95rem;
		text-transform: uppercase;
	}

	.actions {
		display: flex;
		gap: 0.4rem;
	}

	.icon-button {
		min-height: 1.75rem;
		padding: 0.2rem 0.45rem;
	}

	.error {
		color: #b00020;
	}
</style>
