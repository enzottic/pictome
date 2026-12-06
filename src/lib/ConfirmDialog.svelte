<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		open,
		title,
		confirmLabel = 'OK',
		cancelLabel = 'Cancel',
		onconfirm,
		oncancel,
		children
	}: {
		open: boolean;
		title: string;
		confirmLabel?: string;
		cancelLabel?: string;
		onconfirm: () => void;
		oncancel: () => void;
		children?: Snippet;
	} = $props();

	let dialog: HTMLDialogElement;

	$effect(() => {
		if (open && !dialog.open) dialog.showModal();
		else if (!open && dialog.open) dialog.close();
	});
</script>

<!-- Clicks outside the panel land on the dialog itself (the backdrop) and count as cancel. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	bind:this={dialog}
	aria-labelledby="confirm-title"
	oncancel={(e) => {
		e.preventDefault();
		oncancel();
	}}
	onclick={(e) => {
		if (e.target === dialog) oncancel();
	}}
>
	<div class="panel">
		<h2 id="confirm-title">{title}</h2>
		{@render children?.()}
		<div class="actions">
			<button type="button" class="ds-button" onclick={oncancel}>
				{cancelLabel}
			</button>
			<button type="button" class="ds-button ds-button-red" onclick={onconfirm}>
				{confirmLabel}
			</button>
		</div>
	</div>
</dialog>

<style>
	dialog {
		box-sizing: border-box;
		width: min(30rem, calc(100vw - 2rem));
		padding: 0;
		border: 2px solid #7b7b7b;
		border-radius: 6px;
		background: linear-gradient(to bottom, #ffffff 0%, #f6f6f6 60%, #e4e4e4 100%);
		box-shadow:
			inset 0 0 0 1px #ffffff,
			0 3px 0 rgba(0, 0, 0, 0.25);
		color: #1a1a1a;
	}

	dialog::backdrop {
		background: rgba(0, 0, 0, 0.45);
	}

	.panel {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.5rem;
		padding: 2rem 1.5rem;
		font-size: 1.25rem;
		text-align: center;
	}

	h2 {
		margin: 0;
		font-size: 2rem;
		font-weight: normal;
	}

	.panel :global(p) {
		margin: 0;
	}

	.actions {
		display: flex;
		gap: 1rem;
	}

	.actions .ds-button {
		min-height: 2.75rem;
		padding: 0.4rem 1.5rem;
		font-size: 1.25rem;
	}
</style>
