<script lang="ts">
	import PictomeCanvas from '#lib/PictomeCanvas.svelte';
import type { PageProps } from './$types';

	let { params }: PageProps = $props();

	// null = still checking, then true/false.
	let exists = $state<boolean | null>(null);
	let status = $state<string | null>(null);
	let sending = $state(false);
	let pictome = $state<ReturnType<typeof PictomeCanvas>>();

	$effect(() => {
		const handle = params.handle;
		exists = null;
		fetch(`/api/inbox/${encodeURIComponent(handle)}`).then((res) => (exists = res.ok));
	});

	async function send(event: SubmitEvent) {
		event.preventDefault();
		if (!pictome || sending) return;
		sending = true;
		status = 'Sending…';

		try {
			const png = await pictome.toBlob();

			// 1. Ask the API for an upload URL. No sign-in needed to send.
			const res = await fetch(`/api/inbox/${encodeURIComponent(params.handle)}/messages`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ size: png.size })
			});
			const body = await res.json();
			if (!res.ok) {
				status = body.error ?? 'Could not send.';
				return;
			}

			// 2. Upload the PNG straight to S3. The URL is signed for this exact size and type.
			const upload = await fetch(body.uploadUrl, { method: 'PUT', headers: body.headers, body: png });
			status = upload.ok ? 'Sent!' : 'Upload failed.';
		} catch {
			status = 'Could not send.';
		} finally {
			sending = false;
		}
	}
</script>

<main>
	{#if exists === null}
		<p>Loading…</p>
	{:else if !exists}
		<h1>No inbox here</h1>
		<p>Nobody has the handle <strong>{params.handle}</strong>.</p>
	{:else}
		<h1>Leave a doodle for {params.handle}</h1>

		<PictomeCanvas bind:this={pictome} />

		<form onsubmit={send}>
			<button type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send'}</button>
		</form>

		{#if status}<p>{status}</p>{/if}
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
		align-items: center;
	}

	button {
		font: inherit;
		padding: 0.35rem 0.6rem;
	}
</style>
