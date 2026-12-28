<!--
  An ⓘ button that explains a setting: hovering it, focusing it with the keyboard or
  tapping it shows a small card with a picture and a few words. The card is a popover, in
  the browser's top layer, so the scrolling settings around it never cut it off.
-->
<script lang="ts">
  import { tick, type Snippet } from 'svelte'

  let { name, picture, children }: { name: string; picture?: Snippet; children: Snippet } = $props()

  const id = $props.id()
  let button: HTMLButtonElement
  let card: HTMLDivElement
  let open = $state(false)
  let closing = 0

  async function show() {
    clearTimeout(closing)
    if (open) return
    open = true
    await tick()
    card.showPopover()
    place()
  }

  function hide() {
    clearTimeout(closing)
    if (!open) return
    open = false
    card.hidePopover()
  }

  /** Under the button, or over it when there's no room; never off the window's sides. */
  function place() {
    const b = button.getBoundingClientRect()
    const { offsetWidth: w, offsetHeight: h } = card
    const left = Math.min(window.innerWidth - w - 8, Math.max(8, b.left + b.width / 2 - w / 2))
    const below = b.bottom + 6
    const top = below + h > window.innerHeight - 8 ? Math.max(8, b.top - 6 - h) : below
    card.style.left = `${left}px`
    card.style.top = `${top}px`
  }

  function enter(event: PointerEvent) {
    if (event.pointerType === 'mouse') show()
  }

  // A moment's grace, so the pointer can cross the gap onto the card.
  function leave(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return
    clearTimeout(closing)
    closing = window.setTimeout(hide, 120)
  }

  /** A mouse has already opened it by hovering; a tap or a key press opens and closes it. */
  function press(event: MouseEvent) {
    const mouse = event instanceof PointerEvent && event.pointerType === 'mouse'
    if (open && !mouse) hide()
    else show()
  }

  $effect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      const at = event.target as Node
      if (!button.contains(at) && !card.contains(at)) hide()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide()
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', key)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', key)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  })

  $effect(() => () => clearTimeout(closing))
</script>

<button
  type="button"
  class="info"
  aria-label={`About ${name}`}
  aria-describedby={id}
  bind:this={button}
  onpointerenter={enter}
  onpointerleave={leave}
  onblur={hide}
  onclick={press}
>
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11.2v5M12 7.6v.1" /></svg>
</button>
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  {id}
  class="tip"
  role="tooltip"
  popover="manual"
  bind:this={card}
  onpointerenter={enter}
  onpointerleave={leave}
>
  {#if open && picture}<div class="picture" aria-hidden="true">{@render picture()}</div>{/if}
  <p>{@render children()}</p>
</div>

<style>
  .info {
    flex: none;
    display: inline-grid;
    place-items: center;
    width: 24px;
    height: 24px;
    margin: -4px 0 -4px 2px;
    padding: 0;
    vertical-align: middle;
    border: none;
    border-radius: 50%;
    background: none;
    color: var(--ink-soft);
    cursor: help;
  }

  .info:hover {
    color: var(--go);
  }

  .info:focus-visible {
    outline: 3px solid #ffd23f;
    outline-offset: 0;
  }

  .info svg {
    width: 17px;
    height: 17px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }

  .tip {
    position: fixed;
    inset: auto;
    box-sizing: border-box;
    width: 264px;
    margin: 0;
    padding: 12px;
    border: 1px solid #2b2b3a1f;
    border-radius: 12px;
    background: #fff;
    color: var(--ink);
    box-shadow: 0 8px 28px #2b2b3a2e;
    text-align: left;
    white-space: normal;
  }

  .picture {
    display: grid;
    justify-items: center;
    gap: 10px;
    margin-bottom: 10px;
    padding: 14px 12px;
    border-radius: 8px;
    background: var(--bg);
  }

  p {
    margin: 0;
    font: 400 13.5px/1.45 var(--font-text);
  }
</style>
