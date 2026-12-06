// `frame` is the border and the name tag's outline; `tag`, `name` and `rule` tint
// the name tag, the name text and the ruled lines to match. `name` stays dark enough to read.
export type FrameColor = { id: string; label: string; frame: string; tag: string; name: string; rule: string };

export const FRAME_COLORS: FrameColor[] = [
	{ id: 'purple', label: 'Purple', frame: '#a24bd6', tag: '#e3c2f7', name: '#7a1fb0', rule: '#e6c3ee' },
	{ id: 'pink', label: 'Pink', frame: '#f2a7c3', tag: '#fbdde9', name: '#b8336a', rule: '#f7d6e3' },
	{ id: 'peach', label: 'Peach', frame: '#f6b98a', tag: '#fde3cf', name: '#b4581c', rule: '#f9dcc6' },
	{ id: 'lemon', label: 'Lemon', frame: '#ecd56a', tag: '#faf0bd', name: '#8a6d00', rule: '#f3e9b5' },
	{ id: 'mint', label: 'Mint', frame: '#8fd4ad', tag: '#d4f2e1', name: '#227a4b', rule: '#cdebdb' },
	{ id: 'sky', label: 'Sky', frame: '#8ec3ef', tag: '#d6eafb', name: '#1f63a3', rule: '#d0e4f5' },
	{ id: 'lavender', label: 'Lavender', frame: '#b9a6ee', tag: '#e6defb', name: '#5b3fb5', rule: '#e0d8f6' }
];

// A missing or unknown saved choice falls back to purple.
export function frameColor(id: string | null | undefined): FrameColor {
	return FRAME_COLORS.find((c) => c.id === id) ?? FRAME_COLORS[0];
}
