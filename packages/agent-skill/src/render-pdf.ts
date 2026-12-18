// Renders a CV file to an A4 PDF: node render-pdf.mjs <cv.json> [--out <file.pdf>] [--template <id>]
// The work is done in render-pdf-main; see there.
import { runScript } from './cli'

runScript(() => import('./render-pdf-main'), { forPdf: true })
