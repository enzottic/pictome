<script lang="ts">
	import { apiFetch } from '#lib/clerk.svelte.ts';
	import Modal from '#lib/components/Modal.svelte';
	import PixelCheck from '#lib/components/PixelCheck.svelte';
	import PixelSpinner from '#lib/components/PixelSpinner.svelte';
	import { renderShareImage } from '#lib/pictome/export.ts';

	let {
		picto,
		handle,
		onclose
	}: { picto: { id: string; url: string } | null; handle: string; onclose: () => void } = $props();

	let blob = $state<Blob | null>(null);
	let previewUrl = $state<string | null>(null);
	let error = $state<string | null>(null);
	let copied = $state(false);
	let copiedTimer: ReturnType<typeof setTimeout> | undefined;

	const file = $derived(blob && picto ? new File([blob], `pictome-${picto.id}.png`, { type: 'image/png' }) : null);
	const canCopy = typeof ClipboardItem === 'function' && typeof navigator.clipboard?.write === 'function';
	const canShare = $derived(file !== null && navigator.canShare?.({ files: [file] }) === true);

	async function freshUrl(id: string) {
		const res = await apiFetch(`/api/me/messages/${id}`);
		if (!res.ok) throw new Error(`Message fetch failed: ${res.status}`);
		return (await res.json()).url as string;
	}

	async function render({ id, url }: { id: string; url: string }) {
  	    // try once with normal url, get fresh if expired already
		return renderShareImage(url, handle).catch(async () => renderShareImage(await freshUrl(id), handle));
	}

	$effect(() => {
		blob = null;
		previewUrl = null;
		error = null;
		copied = false;
		if (!picto) return;

		let cancelled = false;
		let url: string | undefined;
		render(picto)
			.then((result) => {
				if (cancelled) return;
				blob = result;
				previewUrl = url = URL.createObjectURL(result);
			})
			.catch(() => {
				if (!cancelled) error = 'Could not prepare this Picto.';
			});

		return () => {
			cancelled = true;
			if (url) URL.revokeObjectURL(url);
		};
	});

	async function copy() {
		error = null;
		try {
			await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob! })]);
		} catch {
			error = 'Could not copy the image.';
			return;
		}
		copied = true;
		clearTimeout(copiedTimer);
		copiedTimer = setTimeout(() => (copied = false), 1500);
	}

	function share() {
		// Rejects when the user closes the share sheet; nothing to do then.
		navigator.share({ files: [file!] }).catch(() => {});
	}

	function download() {
		const a = document.createElement('a');
		a.href = previewUrl!;
		a.download = file!.name;
		a.click();
	}
</script>

<Modal open={picto !== null} title="Share this Picto" {onclose}>
	<div class="preview">
		{#if previewUrl}
			<img src={previewUrl} alt="The Picto as it will be shared" />
		{:else if !error}
			<PixelSpinner size={44} label="Preparing picto" />
		{/if}
	</div>

	{#if error}
		<p class="error">{error}</p>
	{/if}

	<div class="buttons">
		{#if canCopy}
			<button type="button" class="ds-button copy" disabled={!blob} onclick={copy}>
				{#if copied}Copied!{:else}Copy{/if}
			</button>
		{/if}
		{#if canShare}
			<button type="button" class="ds-button" onclick={share}>Share</button>
		{/if}
		<button type="button" class="ds-button ds-button-blue" disabled={!blob} onclick={download}>Download</button>
	</div>
</Modal>

<style>
	.preview {
		display: grid;
		place-items: center;
		width: 100%;
		aspect-ratio: 232 / 142;
		color: #9a9a9a;
	}

	/* Smooth on purpose: the preview is shrunk, and nearest-neighbour would drop the icon's thin lines. */
	img {
		display: block;
		width: 100%;
		height: auto;
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.75rem;
	}

	.buttons .ds-button {
		min-height: 2.75rem;
		padding: 0.4rem 1.25rem;
		font-size: 1.25rem;
	}

	/* Fits "Copied!" so the button doesn't resize when it flips. */
	.copy {
		min-width: 7.5em;
	}

	.error {
		color: #b00020;
	}
</style>
