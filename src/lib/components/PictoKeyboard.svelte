<script lang="ts">
  // On-screen keyboard for typing onto the canvas, laid out like PictoChat's.
  // Phones need it for any text; on desktop it's mainly for the symbols.
  let {
    page = $bindable('abc'),
    ontype,
    onbackspace
  }: {
    page?: 'abc' | 'symbols';
    ontype: (text: string) => void;
    onbackspace: () => void;
  } = $props();

  let caps = $state(false); // stays on, letters only
  let shift = $state(false); // one key, then turns itself off

  // The keyboard is a 24-column grid; each key spans `span` half-key columns.
  type Key =
    | { kind: 'char'; lower: string; upper?: string; span?: number }
    | { kind: 'gap'; span: number }
    | { kind: 'back' | 'caps' | 'shift' | 'enter' | 'space'; span: number };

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

  // All of these exist in the NDS12 font. U+2629–263B include DS-specific glyphs the
  // font author placed there (A/B/X/Y/L/R buttons, D-pad, !/? boxes, faces).
  const symbolRow = (s: string) => Array.from(s).map((c) => char(c));
  const SYMBOLS: Key[][] = [
    symbolRow('☰☱☲☳☴☵☩☶☷☸☹☺'),
    symbolRow('☻☀☁☂☃☄★☆☎✉☉♪'),
    symbolRow('♠♣♥♦♤♧♡♢♩♭♯∞'),
    symbolRow('←↑→↓↖↗↘↙↔↕♀♂'),
    [...symbolRow('■□▲△●○'), { kind: 'space', span: 6 }, { kind: 'back', span: 3 }, { kind: 'enter', span: 3 }]
  ];

  const LABELS = { back: '←', caps: 'CAPS', shift: 'SHIFT', enter: 'ENTER', space: 'SPACE' };

  function charFor(key: { lower: string; upper?: string }) {
    if (shift && key.upper) return key.upper;
    if (caps && /[a-z]/.test(key.lower)) return key.lower.toUpperCase();
    return key.lower;
  }

  function press(key: Key) {
    if (key.kind === 'char') ontype(charFor(key));
    else if (key.kind === 'space') ontype(' ');
    else if (key.kind === 'enter') ontype('\n');
    else if (key.kind === 'back') onbackspace();
    else if (key.kind === 'caps') caps = !caps;
    else if (key.kind === 'shift') {
      shift = !shift;
      return;
    }
    shift = false;
  }
</script>

<div class="keyboard">
  {#each page === 'abc' ? ABC : SYMBOLS as row, i (`${page}-${i}`)}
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
          class:big={key.kind === 'back'}
          style:grid-column="span {key.span}"
          aria-pressed={key.kind === 'caps' ? caps : key.kind === 'shift' ? shift : undefined}
          aria-label={key.kind === 'back' ? 'Backspace' : undefined}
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
