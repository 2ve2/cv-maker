import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { CVContentSchema } from '@cv-maker/shared'
import { getTemplate } from '@/components/templates/registry'
import { renderElementToPdfBlob } from '@/lib/pdf'
import './renderer.css'

/**
 * Page loaded by scripts/render-pdf.mjs in a headless browser. The script
 * sets `window.__CV_CONTENT__` before this module runs, then calls
 * `window.cvMakerExportPdf()` and gets the PDF back as base64.
 */
declare global {
  interface Window {
    __CV_CONTENT__?: unknown
    cvMakerExportPdf?: () => Promise<string>
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

const content = CVContentSchema.parse(window.__CV_CONTENT__)
const Template = getTemplate(content.template).Component

const container = document.getElementById('root')!
const root = createRoot(container)
let preview: HTMLDivElement | null = null

flushSync(() => {
  root.render(
    <div ref={(el) => { preview = el }} style={{ width: '794px' }}>
      <Template data={content.data} />
    </div>,
  )
})

window.cvMakerExportPdf = async () => {
  if (!preview) throw new Error('The CV did not render.')
  return blobToBase64(await renderElementToPdfBlob(preview))
}
