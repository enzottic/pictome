import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// Static SPA build: every route falls back to index.html, served from S3 via CloudFront.
			adapter: adapter({ fallback: 'index.html' })
		})
	],
	server: {
		// In dev, forward API calls to the local Go server (cd api && go run .), so
		// the browser sees one origin just like it does behind CloudFront.
		proxy: { '/api': 'http://localhost:8080' }
	}
});
