<script lang="ts">
	import Modal from '#lib/components/Modal.svelte';
	import PageLoading from '#lib/components/PageLoading.svelte';
	import PictomeCanvas from '#lib/components/PictomeCanvas.svelte';
	import Check from '#lib/icons/Check.svelte';
	import Spinner from '#lib/icons/Spinner.svelte';
	import SharePicto from '#lib/components/SharePicto.svelte';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();

	const SENT_DISMISS_MS = 2000;
	const TITLES = {
		confirm: 'Send this Picto?',
		sending: 'Sending…',
		sent: 'Sent!',
		error: "Couldn't send"
	};

	// null = still checking, then true/false.
	let exists = $state<boolean | null>(null);
	let error = $state<string | null>(null);
	let phase = $state<'closed' | keyof typeof TITLES>('closed');
	let sentTimer: ReturnType<typeof setTimeout>;
	let pictome = $state<ReturnType<typeof PictomeCanvas>>();
	let sharing = $state<{ name: string; load: () => Promise<Blob> } | null>(null);

	$effect(() => {
		const handle = params.handle;
		exists = null;
		fetch(`/api/inbox/${encodeURIComponent(handle)}`).then((res) => (exists = res.ok));
		return () => {
			clearTimeout(sentTimer);
			phase = 'closed';
		};
	});

	// Can't be dismissed mid-send; once sent, closing early is fine.
	function closeModal() {
		if (phase === 'sending') return;
		clearTimeout(sentTimer);
		phase = 'closed';
	}

	function fail(message: string) {
		error = message;
		phase = 'error';
	}

	async function send() {
		if (!pictome || phase !== 'confirm') return;
		const canvas = pictome;
		const handle = params.handle;
		// The page moved on to another inbox mid-send; leave the new page alone.
		const stale = () => params.handle !== handle;
		phase = 'sending';

		try {
			const png = await canvas.toBlob();

			// 1. Ask the API for an upload URL. No sign-in needed to send.
			const res = await fetch(`/api/inbox/${encodeURIComponent(handle)}/messages`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ size: png.size })
			});
			const body = await res.json();
			if (stale()) return;
			if (!res.ok) return fail(body.error ?? 'Could not send.');

			// 2. Upload the PNG straight to S3. The URL is signed for this exact size and type.
			const upload = await fetch(body.uploadUrl, { method: 'PUT', headers: body.headers, body: png });
			if (stale()) return;
			if (!upload.ok) return fail('Upload failed.');

			phase = 'sent';
			canvas.clearCanvas();
			sentTimer = setTimeout(closeModal, SENT_DISMISS_MS);
		} catch {
			if (!stale()) fail('Could not send.');
		}
	}
</script>

<main>
	{#if exists === null}
		<PageLoading />
	{:else if !exists}
		<h1>No inbox here</h1>
		<p>Nobody has the handle <strong>{params.handle}</strong>.</p>
	{:else}
		<PictomeCanvas
			bind:this={pictome}
			onshare={() => (sharing = { name: params.handle, load: () => pictome!.toBlob() })}
		>
			{#snippet heading()}
				<h1>Leave a Picto for {params.handle}</h1>
			{/snippet}
			{#snippet actions()}
				<button type="button" class="ds-button ds-button-blue" onclick={() => (phase = 'confirm')}>
					Send
				</button>
			{/snippet}
		</PictomeCanvas>
	{/if}

	<Modal
		open={phase !== 'closed'}
		title={phase === 'closed' ? '' : TITLES[phase]}
		onclose={closeModal}
		actions={phase === 'confirm' ? confirmActions : phase === 'error' ? errorActions : undefined}
	>
		{#if phase === 'error'}
			<p role="alert">{error}</p>
		{:else if phase === 'sending' || phase === 'sent'}
			<!-- One live region across both steps, so the switch to "Sent" gets announced. -->
			<div class="progress" role="status">
				{#if phase === 'sending'}
					<Spinner size={44} label="Sending" />
				{:else}
					<Check label="Sent" />
				{/if}
			</div>
		{/if}
	</Modal>

	<SharePicto picto={sharing} onclose={() => (sharing = null)} />
</main>

{#snippet confirmActions()}
	<button type="button" class="ds-button" onclick={closeModal}>Cancel</button>
	<button type="button" class="ds-button ds-button-blue" onclick={send}>Send</button>
{/snippet}

{#snippet errorActions()}
	<button type="button" class="ds-button" onclick={closeModal}>OK</button>
{/snippet}

<style>
	/* Wide enough for the editor's canvas plus a side column on each side. */
	main {
		max-width: 53rem;
		margin: 0 auto;
		padding: 1.5rem 1rem;
	}

	main > h1,
	main > p {
		text-align: center;
	}

	/* Same height in both phases so the modal doesn't jump between spinner and check. */
	.progress {
		display: grid;
		place-items: center;
		min-height: 3.5rem;
	}
</style>
