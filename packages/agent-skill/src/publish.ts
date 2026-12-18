// Publishes a CV file to cv.lord2ve.tech: node publish.mjs publish|update|delete <cv.json>
// The work is done in publish-main; see there.
import { runScript } from './cli'

runScript(() => import('./publish-main'), { forPdf: false })
