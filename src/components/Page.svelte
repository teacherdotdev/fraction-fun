<!--
  The frame for a teacher page (Home, the editor, Settings, About, Privacy): it scrolls,
  unlike the student page, with the Fraction Fun box linking home and the teacher.dev
  corners scrolling with it. The editor gives a bar of its own instead of the brand.
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import BrandBox from './BrandBox.svelte'
  import HelpButton from './HelpButton.svelte'
  import SiteChrome from './SiteChrome.svelte'

  let {
    title,
    wide = false,
    bar,
    children,
  }: {
    title: string
    wide?: boolean
    /** Goes across the top in place of the brand, and the page fills the window under it. */
    bar?: Snippet
    children: Snippet
  } = $props()
</script>

<svelte:head>
  <title>{title}</title>
</svelte:head>

<div class="scroller">
  <div class="page">
    {#if bar}
      {@render bar()}
      <main class="under-bar">
        {@render children()}
      </main>
      <HelpButton scrolls />
    {:else}
      <BrandBox href="/" scrolls />
      <main class:wide>
        {@render children()}
      </main>
      <SiteChrome scrolls />
    {/if}
  </div>
</div>

<style>
  /* Teacher pages read in a plain sans: the playful Fredoka stays with students. */
  .scroller {
    --font: var(--sans);
    --font-text: var(--sans);
    font-family: var(--sans);
    height: 100dvh;
    overflow-y: auto;
    user-select: text;
    -webkit-user-select: text;
  }

  /* The corner buttons sit on this, so they scroll with the page. */
  .page {
    position: relative;
    min-height: 100%;
  }

  main {
    max-width: 820px;
    margin: 0 auto;
    padding: 96px 20px 88px;
    display: grid;
    gap: 20px;
    align-content: start;
  }

  main.wide {
    max-width: 1120px;
  }

  @media (max-width: 520px) {
    main {
      padding-inline: 16px;
    }
  }

  main.under-bar {
    display: block;
    max-width: none;
    padding: 0;
  }
</style>
