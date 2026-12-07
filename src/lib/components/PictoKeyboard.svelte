<script module lang="ts">
	export type KeyboardPage = 'abc' | 'accents' | 'kana' | 'symbols' | 'emoticons';
</script>

<script lang="ts">
	let {
		page = $bindable('abc'),
		ontype,
		onbackspace
	}: {
		page?: KeyboardPage;
		ontype: (text: string) => void;
		onbackspace: () => void;
	} = $props();

	let caps = $state(false); // stays on, letters only
	let shift = $state(false); // one key, then turns itself off
	let katakana = $state(false); // stays on, like caps
	let mark = $state<'dakuten' | 'handakuten' | 'small' | null>(null); // one key, like shift

	// The keyboard is a 24-column grid; each key spans `span` half-key columns.
	type Key =
		| { kind: 'char'; lower: string; upper?: string; span?: number }
		| { kind: 'gap'; span: number }
		| { kind: 'back' | 'caps' | 'shift' | 'enter' | 'space'; span: number }
		| { kind: 'katakana' | 'dakuten' | 'handakuten' | 'small'; span: number };

	const char = (lower: string, upper?: string): Key => ({ kind: 'char', lower, upper });
	const chars = (lower: string, upper: string) => Array.from(lower).map((c, i) => char(c, Array.from(upper)[i]));

	const ABC: Key[][] = [
		chars('1234567890-=', '!@#$%^&*()_+'),
		[{ kind: 'gap', span: 1 }, ...chars('qwertyuiop', 'QWERTYUIOP'), { kind: 'back', span: 3 }],
		[{ kind: 'caps', span: 2 }, ...chars('asdfghjkl', 'ASDFGHJKL'), { kind: 'enter', span: 4 }],
		[{ kind: 'shift', span: 3 }, ...chars('zxcvbnm,./', 'ZXCVBNM<>?'), { kind: 'gap', span: 1 }],
		[
			{ kind: 'gap', span: 4 },
			char(';', ':'),
			char("'", '"'),
			{ kind: 'space', span: 10 },
			char('[', '{'),
			char(']', '}'),
			{ kind: 'gap', span: 2 }
		]
	];

	const symbolRow = (s: string) => Array.from(s).map((c) => char(c));
	const SYMBOLS: Key[][] = [
		symbolRow('!?&#%@*+-=/\\'),
		symbolRow('()[]{}<>~^_|'),
		symbolRow('"\'`“”‘’,.:;…'),
		symbolRow('$€£¥¢°±×÷∞∴¶'),
		[...symbolRow('—•‰‽⇒⇔'), { kind: 'space', span: 6 }, { kind: 'back', span: 3 }, { kind: 'enter', span: 3 }]
	];

	// All of these exist in the NDS12 font. U+2629–263B include DS-specific glyphs the
	// font author placed there (A/B/X/Y/L/R buttons, D-pad, !/? boxes, faces).
	const EMOTICONS: Key[][] = [
		symbolRow('☰☱☲☳☴☵☩☶☷☸☹☺'),
		symbolRow('☻☀☁☂☃☄★☆☎✉☉♪'),
		symbolRow('♠♣♥♦♤♧♡♢♩♭♯∞'),
		symbolRow('←↑→↓↖↗↘↙↔↕♀♂'),
		[...symbolRow('■□▲△●○'), { kind: 'space', span: 6 }, { kind: 'back', span: 3 }, { kind: 'enter', span: 3 }]
	];

	const ACCENTS: Key[][] = [
		chars('àáâäèéêëìíîï', 'ÀÁÂÄÈÉÊËÌÍÎÏ'),
		[{ kind: 'gap', span: 1 }, ...chars('òóôöœùúûüç', 'ÒÓÔÖŒÙÚÛÜÇ'), { kind: 'back', span: 3 }],
		[{ kind: 'caps', span: 2 }, ...chars('ñ', 'Ñ'), char('ß'), ...chars('ãõåæøýÿ', 'ÃÕÅÆØÝŸ'), { kind: 'enter', span: 4 }],
		[{ kind: 'shift', span: 3 }, ...chars('ðþ¡¿«»°£¥¢', 'ÐÞ¡¿«»°£¥¢'), { kind: 'gap', span: 1 }],
		[
			{ kind: 'gap', span: 4 },
			char('§'),
			char('©'),
			{ kind: 'space', span: 10 },
			char('®'),
			char('±'),
			{ kind: 'gap', span: 2 }
		]
	];

	// Gojūon order, one vowel per row. Voiced, semi-voiced and small kana come from the
	// ゛ ゜ SMALL keys, and katakana from the カナ toggle.
	const kanaRow = (s: string) => Array.from(s).map((c): Key => (c === '_' ? { kind: 'gap', span: 2 } : char(c)));
	const KANA: Key[][] = [
		kanaRow('あかさたなはまやらわー・'),
		kanaRow('いきしちにひみ_りを、。'),
		kanaRow('うくすつぬふむゆるん！？'),
		kanaRow('えけせてねへめ_れ_「」'),
		kanaRow('おこそとのほもよろ_〜_'),
		[
			{ kind: 'katakana', span: 3 },
			{ kind: 'dakuten', span: 2 },
			{ kind: 'handakuten', span: 2 },
			{ kind: 'small', span: 3 },
			{ kind: 'space', span: 6 },
			{ kind: 'back', span: 3 },
			{ kind: 'enter', span: 5 }
		]
	];

	const PAGES = { abc: ABC, accents: ACCENTS, kana: KANA, symbols: SYMBOLS, emoticons: EMOTICONS };

	const LABELS = {
		back: '←',
		caps: 'CAPS',
		shift: 'SHIFT',
		enter: 'ENTER',
		space: 'SPACE',
		katakana: 'カナ',
		dakuten: '゛',
		handakuten: '゜',
		small: 'SMALL'
	};

	const ARIA_LABELS: Partial<Record<string, string>> = {
		back: 'Backspace',
		katakana: 'Katakana',
		dakuten: 'Dakuten',
		handakuten: 'Handakuten',
		small: 'Small kana'
	};

	const SMALL_KANA = new Map(Array.from('あいうえおつやゆよわ').map((c, i) => [c, Array.from('ぁぃぅぇぉっゃゅょゎ')[i]]));

	function kanaFor(base: string) {
		let c = mark === 'small' ? (SMALL_KANA.get(base) ?? base) : base;
		if (katakana && c >= 'ぁ' && c <= 'ゖ') c = String.fromCharCode(c.charCodeAt(0) + 0x60);
		if (mark === 'dakuten' || mark === 'handakuten') {
			const voiced = (c + (mark === 'dakuten' ? '\u3099' : '\u309a')).normalize('NFC');
			if (voiced.length === 1) c = voiced;
		}
		return c;
	}

	function charFor(key: { lower: string; upper?: string }) {
		if (page === 'kana') return kanaFor(key.lower);
		if (shift && key.upper) return key.upper;
		if (caps && key.upper && /\p{L}/u.test(key.lower)) return key.upper;
		return key.lower;
	}

	function press(key: Key) {
		if (key.kind === 'char') ontype(charFor(key));
		else if (key.kind === 'space') ontype(' ');
		else if (key.kind === 'enter') ontype('\n');
		else if (key.kind === 'back') onbackspace();
		else if (key.kind === 'caps') caps = !caps;
		else if (key.kind === 'katakana') katakana = !katakana;
		else if (key.kind === 'shift') {
			shift = !shift;
			return;
		} else if (key.kind === 'dakuten' || key.kind === 'handakuten' || key.kind === 'small') {
			mark = mark === key.kind ? null : key.kind;
			return;
		}
		shift = false;
		mark = null;
	}
</script>

<div class="keyboard">
	{#each PAGES[page] as row, i (`${page}-${i}`)}
		{#each row as key, j (j)}
			{#if key.kind === 'gap'}
				<span style:grid-column="span {key.span}"></span>
			{:else if key.kind === 'char'}
				<button type="button" class="key" style:grid-column="span {key.span ?? 2}" onclick={() => press(key)}>
					{charFor(key)}
				</button>
			{:else}
				<button
					type="button"
					class="key special"
					class:big={['back', 'katakana', 'dakuten', 'handakuten'].includes(key.kind)}
					style:grid-column="span {key.span}"
					aria-pressed={key.kind === 'caps'
						? caps
						: key.kind === 'shift'
							? shift
							: key.kind === 'katakana'
								? katakana
								: key.kind === 'dakuten' || key.kind === 'handakuten' || key.kind === 'small'
									? mark === key.kind
									: undefined}
					aria-label={ARIA_LABELS[key.kind]}
					onclick={() => press(key)}
				>
					{LABELS[key.kind]}
				</button>
			{/if}
		{/each}
	{/each}
</div>

<style>
	.keyboard {
		display: grid;
		grid-template-columns: repeat(24, minmax(0, 1fr));
		gap: 3px;
		padding: 6px;
		border: 2px solid #8c8c8c;
		border-radius: 6px;
		background: #e4e4e4;
	}

	/* Flat keys like the DS keyboard. NDS12 at multiples of 10px stays on its pixel grid. */
	.key {
		min-width: 0;
		height: 2.25rem;
		padding: 0;
		border: 1px solid #c4c4c4;
		border-radius: 3px;
		background: #f7f7f7;
		color: #333;
		font-family: 'NDS12', monospace;
		font-size: 20px;
		line-height: 1;
		cursor: pointer;
		touch-action: manipulation;
		-webkit-tap-highlight-color: transparent;
	}

	.key.special {
		background: #c9c9c9;
		border-color: #b0b0b0;
		color: #444;
		font-size: 10px;
	}

	.key.special.big {
		font-size: 20px;
	}

	.key:active,
	.key[aria-pressed='true'] {
		background: #9fa7b0;
		border-color: #8a929b;
		color: #fff;
	}

	.key:focus-visible {
		outline: 2px solid #3a8ee6;
		outline-offset: 1px;
	}

	@media (max-width: 640px) {
		.keyboard {
			gap: 2px;
			padding: 4px;
		}

		.key {
			height: 2.5rem;
		}
	}
</style>
