<script lang="ts">
	import PixelSpinner from '#lib/components/PixelSpinner.svelte';
</script>

<div class="loading" role="status">
	<PixelSpinner size={44} label="" />
	<span>Loading</span>
</div>

<style>
	.loading {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
		padding: 3rem 0;
	}
</style>
