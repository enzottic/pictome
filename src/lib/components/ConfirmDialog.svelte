<script lang="ts">
	import type { Snippet } from 'svelte';
	import Modal from './Modal.svelte';

	let {
		open,
		title,
		confirmLabel = 'OK',
		cancelLabel = 'Cancel',
		tone = 'red',
		onconfirm,
		oncancel,
		children
	}: {
		open: boolean;
		title: string;
		confirmLabel?: string;
		cancelLabel?: string;
		tone?: 'red' | 'blue';
		onconfirm: () => void;
		oncancel: () => void;
		children?: Snippet;
	} = $props();
</script>

<Modal {open} {title} onclose={oncancel} {children}>
	{#snippet actions()}
		<button type="button" class="ds-button" onclick={oncancel}>{cancelLabel}</button>
		<button type="button" class="ds-button ds-button-{tone}" onclick={onconfirm}>{confirmLabel}</button>
	{/snippet}
</Modal>
