import { Clerk } from '@clerk/clerk-js';

declare global {
	interface Window {
		// Set by Clerk's UI bundle (@clerk/ui), loaded from the instance's Frontend API.
		__internal_ClerkUICtor?: unknown;
	}
}

type User = Clerk['user'];

// Reactive auth state for components. `user` is raw because Clerk resources are
// class instances that Clerk replaces (not mutates) when they change.
class AuthState {
	loaded = $state(false);
	error = $state<string | null>(null);
	user = $state.raw<User>(null);
}

export const auth = new AuthState();

let clerk: Clerk | undefined;
let ready: Promise<Clerk | undefined> | undefined;

/** Load Clerk once. Safe to call repeatedly; later calls reuse the first load. */
export function initClerk(): Promise<Clerk | undefined> {
	ready ??= load().catch((err) => {
		console.error('Clerk failed to load', err);
		auth.error = err instanceof Error ? err.message : String(err);
		return undefined;
	});
	return ready;
}

async function load(): Promise<Clerk> {
	const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
	if (!publishableKey) {
		throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY. Add it to .env.local.');
	}

	// The publishable key encodes the Frontend API host, which serves the UI bundle.
	const clerkDomain = atob(publishableKey.split('_')[2]).slice(0, -1);
	await loadScript(`https://${clerkDomain}/npm/@clerk/ui@1/dist/ui.browser.js`);

	const instance = new Clerk(publishableKey);
	await instance.load({
		// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped global from the UI bundle
		ui: { ClerkUI: window.__internal_ClerkUICtor as any },
		// Applies to the sign-in/sign-up modals and the user button menu (default is 0.8125rem).
		appearance: {
			variables: { fontSize: '1.25rem' },
			// Clerk's styles go in a CSS layer, so the unlayered .ds-button rules in app.css win.
			cssLayerName: 'clerk',
			elements: {
				formButtonPrimary: 'ds-button ds-button-blue',
				socialButtonsBlockButton: 'ds-button',
				socialButtonsIconButton: 'ds-button',
				alternativeMethodsBlockButton: 'ds-button',
				formFieldLabelRow__identifier: { display: 'none' }
			}
		},
		localization: {
			signIn: { start: { subtitle: '' } },
			signUp: { start: { subtitle: '' } }
		}
	});

	instance.addListener(({ user }) => {
		auth.user = user ?? null;
	});
	clerk = instance;
	auth.user = instance.user ?? null;
	auth.loaded = true;
	return instance;
}

function loadScript(src: string): Promise<void> {
	return new Promise((resolve, reject) => {
		const script = document.createElement('script');
		script.src = src;
		script.async = true;
		script.crossOrigin = 'anonymous';
		script.onload = () => resolve();
		script.onerror = () => reject(new Error('Failed to load Clerk UI bundle'));
		document.head.appendChild(script);
	});
}

export function openSignIn() {
	clerk?.openSignIn();
}

export function openSignUp() {
	clerk?.openSignUp();
}

/** Refetch the user from Clerk, e.g. after the API changed their username. */
export async function reloadUser() {
	await clerk?.user?.reload();
}

/** Svelte attachment: renders Clerk's user button (avatar + account menu) in the element. */
export function userButton(node: HTMLDivElement) {
	clerk?.mountUserButton(node);
	return () => clerk?.unmountUserButton(node);
}

/**
 * fetch() for the Go API: adds the signed-in user's session token as a
 * Bearer header. Tokens are short-lived; Clerk caches and refreshes them.
 */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
	const instance = await initClerk();
	const token = await instance?.session?.getToken();
	const headers = new Headers(init.headers);
	if (token) headers.set('Authorization', `Bearer ${token}`);
	return fetch(input, { ...init, headers });
}
