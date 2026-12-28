<!-- The student link as a QR code, big enough to put up on a board, to scan or download. -->
<script lang="ts">
  import { makeQr, qrPng } from '../lib/qr'
  import Modal from './Modal.svelte'

  let { link, title, onclose }: { link: string; title: string; onclose: () => void } = $props()

  const qr = $derived(makeQr(link))

  async function download() {
    const image = qr && (await qrPng(qr))
    if (!image) return
    const url = URL.createObjectURL(image)
    const a = document.createElement('a')
    a.href = url
    a.download = `${title.replace(/[^\p{L}\p{N} -]+/gu, '').trim() || 'Activity'} QR code.png`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
</script>

<Modal title="Student QR code" wide {onclose}>
  {#if qr}
    <svg class="qr" viewBox={`0 0 ${qr.size} ${qr.size}`} shape-rendering="crispEdges" role="img" aria-label={`QR code for ${title}`}>
      <rect width="100%" height="100%" fill="#fff" />
      <path d={qr.path} fill="#000" />
    </svg>
    <div class="foot">
      <p>Students scan it to open the activity. If you change the activity, share the new code.</p>
      <button type="button" class="btn-ghost" onclick={download}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" /></svg>
        Download
      </button>
    </div>
  {:else}
    <p>This activity is too long for a QR code. Copy the student link instead, or remove some problems.</p>
  {/if}
</Modal>

<style>
  .qr {
    display: block;
    width: min(100%, 100dvh - 230px);
    min-width: 200px;
    margin: 0 auto;
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 20px;
    margin-top: 12px;
  }

  .foot p {
    flex: 1 1 240px;
    margin: 0;
    font-size: 15px;
  }
</style>
