<script lang="ts">
  // A small still picture of Comparing numbers for the teacher's pages: one whole cut into
  // thirds with two shaded, over a number line from 0 to 1 with a dot at 2/3.
  import { BAR_COLOR } from '../lib/product'

  const range = (n: number) => Array.from({ length: n }, (_, i) => i)
</script>

<svg viewBox="0 0 72 40" aria-hidden="true">
  {#each range(3) as s (s)}
    <rect x={6 + s * 20} y="3" width="20" height="14" fill={s < 2 ? BAR_COLOR : '#fff'} />
  {/each}
  <rect x="6" y="3" width="60" height="14" rx="2" fill="none" stroke="var(--ink)" stroke-width="1.6" />
  <line x1="26" y1="3" x2="26" y2="17" stroke="var(--ink)" stroke-opacity="0.4" stroke-width="0.8" />
  <line x1="46" y1="3" x2="46" y2="17" stroke="var(--ink)" stroke-opacity="0.4" stroke-width="0.8" />
  <line x1="2" y1="26" x2="70" y2="26" stroke="var(--ink)" stroke-width="1.6" stroke-linecap="round" />
  {#each [6, 26, 46, 66] as x (x)}
    <line x1={x} y1={x === 6 || x === 66 ? 22 : 23.5} x2={x} y2={x === 6 || x === 66 ? 30 : 28.5} stroke="var(--ink)" stroke-width="1.4" />
  {/each}
  <circle cx="46" cy="26" r="3.6" fill="var(--accent)" stroke="#fff" stroke-width="1.2" />
  <text x="6" y="38" font-size="7" text-anchor="middle" fill="var(--ink)" font-family="var(--font)" font-weight="700">0</text>
  <text x="66" y="38" font-size="7" text-anchor="middle" fill="var(--ink)" font-family="var(--font)" font-weight="700">1</text>
</svg>

<style>
  svg {
    width: 100%;
    height: 100%;
  }
</style>
