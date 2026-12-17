import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

const kit = await sveltekit({
	adapter: adapter({ out: 'build', precompress: true })
});

export default {
	plugins: [...kit],
	build: {
		// The bird dataset is a large shared chunk, but it is only loaded by
		// the two /birds routes. Allow it without warning about the app shell.
		chunkSizeWarningLimit: 700
	}
};
