<!--
  Brings in problems written somewhere else: drop a file, choose one or paste. The
  instructions to copy tell an AI assistant how to write problems this activity can use.
-->
<script lang="ts">
  import { aiInstructions, IMPORT_EXAMPLES } from '../lib/importProblems'
  import type { Activity } from '../lib/activity'
  import Modal from './Modal.svelte'

  let {
    kind,
    compare,
    onimport,
    onclose,
  }: {
    kind: Activity['kind']
    /** Whether a Comparing numbers activity has its numbers compared. */
    compare: boolean
    /** Adds the problems in some text. Says what's wrong when there are none to add. */
    onimport: (text: string, from: string) => string
    onclose: () => void
  } = $props()

  let picker: HTMLInputElement
  let dragging = $state(false)
  let problem = $state('')
  let copied: 'yes' | 'failed' | null = $state(null)
  let copyTimer: ReturnType<typeof setTimeout> | undefined

  const instructions = $derived(aiInstructions(kind, compare))

  function take(text: string, from: string) {
    problem = onimport(text, from)
    if (!problem) onclose()
  }

  async function takeFile(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('text/') && !/\.(txt|csv|tsv|md)$/i.test(file.name)) {
      problem = `${file.name} isn’t a text or CSV file.`
    } else if (file.size > 1_000_000) problem = `${file.name} is too big.`
    else take(await file.text(), file.name)
  }

  function onpaste(event: ClipboardEvent) {
    const file = event.clipboardData?.files[0]
    const text = event.clipboardData?.getData('text/plain') ?? ''
    if (!file && !text.trim()) return
    event.preventDefault()
    if (text.trim()) take(text, 'what you pasted')
    else takeFile(file)
  }

  // Caught all over the window, so a file let go beside the pop-up isn't opened by the browser.
  function ondragover(event: DragEvent) {
    event.preventDefault()
    dragging = true
  }

  function ondragleave(event: DragEvent) {
    if (!event.relatedTarget) dragging = false
  }

  function ondrop(event: DragEvent) {
    event.preventDefault()
    dragging = false
    const file = event.dataTransfer?.files[0]
    const text = event.dataTransfer?.getData('text/plain') ?? ''
    if (file) takeFile(file)
    else if (text.trim()) take(text, 'what you dropped')
  }

  async function copy() {
    clearTimeout(copyTimer)
    try {
      await navigator.clipboard.writeText(instructions)
      copied = 'yes'
      copyTimer = setTimeout(() => (copied = null), 2500)
    } catch {
      copied = 'failed'
    }
  }
</script>

<svelte:window {onpaste} {ondragover} {ondragleave} {ondrop} />

<Modal title="Import problems" wide {onclose}>
  <div class="drop" class:dragging>
    <span class="icon">
      <svg viewBox="0 0 24 24" aria-hidden="true"
        ><path d="M12 13v8M8 17l4-4 4 4M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2" /></svg
      >
    </span>
    <strong>{dragging ? 'Drop it to import' : 'Drag a file here'}</strong>
    <span>A text or CSV file with one problem per line, like {IMPORT_EXAMPLES[kind]}. You can also paste them here.</span>
    <button type="button" class="btn-primary" onclick={() => picker.click()}>Choose a file</button>
    <input
      class="picker"
      type="file"
      accept=".txt,.csv,.tsv,.md,text/plain,text/csv"
      tabindex="-1"
      aria-hidden="true"
      bind:this={picker}
      onchange={(event) => {
        const file = event.currentTarget.files?.[0]
        // So that picking the same file again still counts as a change.
        takeFile(file)
        event.currentTarget.value = ''
      }}
    />
  </div>
  <p class="problem" role="alert">{problem}</p>

  <section class="ai">
    <div>
      <h3>Want an AI assistant to write the problems?</h3>
      <p>Give it these instructions, then paste its answer here.</p>
    </div>
    <button type="button" class="btn-ghost" onclick={copy}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {#if copied === 'yes'}<path d="M5 12.5l4.5 4.5L19 7.5" />{:else}<path d="M9 9h11v11H9zM5 15H4V4h11v1" />{/if}
      </svg>
      <span aria-live="polite">{copied === 'yes' ? 'Copied' : 'Copy instructions'}</span>
    </button>
    {#if copied === 'failed'}
      <!-- The browser wouldn't copy: they can still select it. -->
      <pre>{instructions}</pre>
    {/if}
  </section>
</Modal>

<style>
  .drop {
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 34px 24px 30px;
    border-radius: 16px;
    background: #f3f8fe;
    font-size: 15px;
    line-height: 1.4;
    text-align: center;
  }

  .drop.dragging {
    background: #d6e7fc;
  }

  .icon {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin-bottom: 8px;
    border-radius: 50%;
    background: #fff;
    color: var(--go);
  }

  .icon svg {
    width: 26px;
    height: 26px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .drop strong {
    color: var(--ink);
    font: 700 20px/1.2 var(--font);
  }

  .drop > span:not(.icon) {
    max-width: 25em;
  }

  .drop button {
    margin-top: 12px;
  }

  .picker {
    display: none;
  }

  .problem:not(:empty) {
    margin: 12px 0 0;
    color: #c62d35;
    font-size: 15px;
  }

  .problem:empty {
    margin: 0;
  }

  .ai {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 20px;
    margin-top: 20px;
    padding-top: 20px;
    border-top: 1px solid #2b2b3a1f;
  }

  .ai > div {
    flex: 1 1 260px;
  }

  h3 {
    margin: 0 0 3px;
    color: var(--ink);
    font: 700 16px/1.3 var(--font);
  }

  .ai p {
    margin: 0;
    font-size: 15px;
    line-height: 1.4;
  }

  pre {
    flex: 1 1 100%;
    max-height: 200px;
    margin: 0;
    padding: 12px 14px;
    overflow: auto;
    border-radius: 10px;
    background: var(--bg);
    color: var(--ink);
    font: 13px/1.5 ui-monospace, monospace;
    white-space: pre-wrap;
  }
</style>
