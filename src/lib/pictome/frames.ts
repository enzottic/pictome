export type FrameColor = { id: string; label: string; frame: string; tag: string; name: string; line: string };

export const FRAME_COLORS: FrameColor[] = [
  { id: 'black', label: 'Black', frame: '#a4a4a4', tag: '#b5b5b5', name: '#010101', line: '#d1d1d1' },
	{ id: 'pink', label: 'Pink', frame: '#f2a7c3', tag: '#fbdde9', name: '#b8336a', line: '#f7d6e3' },
	{ id: 'peach', label: 'Peach', frame: '#f6b98a', tag: '#fde3cf', name: '#b4581c', line: '#f9dcc6' },
	{ id: 'lemon', label: 'Lemon', frame: '#ecd56a', tag: '#faf0bd', name: '#8a6d00', line: '#f3e9b5' },
	{ id: 'mint', label: 'Mint', frame: '#8fd4ad', tag: '#d4f2e1', name: '#227a4b', line: '#cdebdb' },
	{ id: 'sky', label: 'Sky', frame: '#8ec3ef', tag: '#d6eafb', name: '#1f63a3', line: '#d0e4f5' },
	{ id: 'lavender', label: 'Lavender', frame: '#b9a6ee', tag: '#e6defb', name: '#5b3fb5', line: '#e0d8f6' }
];

// No longer offered in the editor, but older pictos still carry them in their pixels.
export const RETIRED_FRAME_COLORS: FrameColor[] = [
	{ id: 'purple', label: 'Purple', frame: '#a24bd6', tag: '#e3c2f7', name: '#ffffff', line: '#e6c3ee' }
];
