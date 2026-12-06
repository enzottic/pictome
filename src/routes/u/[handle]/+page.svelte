<script lang="ts">
	import PageLoading from '#lib/components/PageLoading.svelte';
	import PictomeCanvas from '#lib/components/PictomeCanvas.svelte';
	import PixelCheck from '#lib/components/PixelCheck.svelte';
	import PixelSpinner from '#lib/components/PixelSpinner.svelte';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();

	// null = still checking, then true/false.
	let exists = $state<boolean | null>(null);
	let status = $state<string | null>(null);
	let sending = $state(false);
	let sent = $state(false);
	let sentTimer: ReturnType<typeof setTimeout>;
	let pictome = $state<ReturnType<typeof PictomeCanvas>>();

	$effect(() => {
		const handle = params.handle;
		exists = null;
		fetch(`/api/inbox/${encodeURIComponent(handle)}`).then((res) => (exists = res.ok));
	});

	async function send() {
		if (!pictome || sending) return;
		sending = true;
		clearTimeout(sentTimer);
		sent = false;
		status = null;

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
			if (upload.ok) {
				sent = true;
				pictome.clearCanvas();
				clearTimeout(sentTimer);
				sentTimer = setTimeout(() => (sent = false), 2500);
			} else {
				status = 'Upload failed.';
			}
		} catch {
			status = 'Could not send.';
		} finally {
			sending = false;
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
		<h1>Leave a Picto for {params.handle}</h1>

		<PictomeCanvas bind:this={pictome}>
			{#snippet actions()}
				<button
					type="button"
					class="ds-button ds-button-blue"
					class:sending
					aria-busy={sending}
					onclick={send}
				>
					<span class="stack">
						<span class="label">Send</span>
						{#if sending}
							<span class="spinner-slot"><PixelSpinner label="Sending" /></span>
						{/if}
					</span>
				</button>
			{/snippet}
			{#snippet overlay()}
				{#if sent}
					<div class="sent" role="status"><PixelCheck label="" /> Sent!</div>
				{/if}
			{/snippet}
		</PictomeCanvas>

		{#if status}<p>{status}</p>{/if}
	{/if}
</main>

<style>
	main {
		max-width: 48rem;
		margin: 0 auto;
		padding: 1.5rem 1rem;
	}

	main > h1,
	main > p {
		text-align: center;
	}

	/* Label and spinner share one grid cell, so the button keeps the width of "Send". */
	.stack {
		display: grid;
		place-items: center;
	}

	.stack > * {
		grid-area: 1 / 1;
	}

	.sending .label {
		visibility: hidden;
	}

	/* Stays vivid blue (no disabled styling) and ignores clicks while sending. */
	.sending {
		pointer-events: none;
	}

	.sent {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
		color: #1b6b2f;
		font-size: 2rem;
	}

	.spinner-slot {
		display: flex;
		color: #ffffff;
	}
</style>
