import { Link, useNavigate } from 'react-router'
import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { SiteHeader } from '@/components/SiteHeader'
import { CVEditor } from '@/components/CVEditor'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { useCVDocument } from '@/hooks/use-cv-document'
import { getTemplate } from '@/components/templates/registry'
import { exportElementToPdf } from '@/lib/pdf'
import { projectsService } from '@/lib/projectsService'
import { getApiErrorMessage } from '@/lib/apiClient'
import { editTokens } from '@/lib/editTokens'
import type { CVDocument } from '@/types/cv'
import { Download, Globe, Loader2, RefreshCw, Eye, Pencil, ExternalLink } from 'lucide-react'
import axios from 'axios'

/** Contact details the published page will show, for the consent dialog. */
function visibleContactDetails(doc: CVDocument): string[] {
  const p = doc.data.personal
  return (
    [
      ['Email', p.email],
      ['Phone', p.phone],
      ['City', p.city],
      ['LinkedIn', p.linkedinUrl],
      ['GitHub', p.githubUrl],
      ['Photo', p.profilePhoto],
    ] as const
  )
    .filter(([, value]) => value.trim())
    .map(([label]) => label)
}

export function EditorPage() {
  const { doc, update, reset, publishedId, setPublishedId } = useCVDocument()
  const previewRef = useRef<HTMLDivElement>(null)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [updateBusy, setUpdateBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mobileTab, setMobileTab] = useState<'edit' | 'preview'>('edit')
  const [publishOpen, setPublishOpen] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const Template = getTemplate(doc.template).Component
  const fileSafeTitle = (doc.title || 'cv').replace(/[^a-z0-9-_ ]/gi, '').trim() || 'cv'
  const editToken = publishedId ? editTokens.get(publishedId) : null
  const isUpdate = Boolean(publishedId && editToken)
  const payload = () => ({
    title: doc.title.trim() || 'Untitled CV',
    content: { template: doc.template, data: doc.data },
  })

  const handleExportPdf = async () => {
    if (!previewRef.current) return
    setError(null)
    setPdfBusy(true)
    try {
      await exportElementToPdf(previewRef.current, fileSafeTitle)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'PDF export failed. Try again.')
    } finally {
      setPdfBusy(false)
    }
  }

  const handlePublish = async () => {
    setPublishError(null)
    try {
      const res = await projectsService.createProject(payload())
      const { project, editToken: token } = res.result
      editTokens.set(project.id, token)
      setPublishedId(project.id)
      queryClient.setQueryData(['project', project.id], { status: true, result: { project } })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      setPublishOpen(false)
      navigate(`/cv/${project.id}`)
    } catch (e: unknown) {
      setPublishError(getApiErrorMessage(e, "Couldn't publish your CV. Try again."))
    }
  }

  const handleUpdate = async () => {
    if (!publishedId || !editToken) return
    setError(null)
    setUpdateBusy(true)
    try {
      const res = await projectsService.updateProject(publishedId, editToken, payload())
      queryClient.setQueryData(['project', publishedId], res)
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      navigate(`/cv/${publishedId}`)
    } catch (e: unknown) {
      const status = axios.isAxiosError(e) ? e.response?.status : undefined
      if (status === 403 || status === 404) {
        // The CV was deleted or this browser lost the right to edit it.
        editTokens.remove(publishedId)
        setPublishedId(null)
        setError('This CV can no longer be updated from here. Publish it as a new CV instead.')
      } else {
        setError(getApiErrorMessage(e, "Couldn't save your changes. Try again."))
      }
    } finally {
      setUpdateBusy(false)
    }
  }

  const contactDetails = visibleContactDetails(doc)
  const busy = pdfBusy || updateBusy

  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />

      {/* Toolbar */}
      <div className="border-b border-border bg-surface">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setResetOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card hover:bg-accent text-xs font-medium px-3 py-1.5 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" /> {isUpdate ? 'New CV' : 'Reset'}
            </button>

            {isUpdate && (
              <Link
                to={`/cv/${publishedId}`}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground transition"
              >
                Editing your published CV
                <ExternalLink className="h-3 w-3" aria-hidden />
              </Link>
            )}

            {/* Mobile tabs */}
            <div className="md:hidden flex rounded-md border border-border overflow-hidden">
              <button
                onClick={() => setMobileTab('edit')}
                aria-pressed={mobileTab === 'edit'}
                className={`px-3 py-1.5 text-xs flex items-center gap-1.5 ${
                  mobileTab === 'edit' ? 'bg-accent text-foreground' : 'text-muted-foreground'
                }`}
              >
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
              <button
                onClick={() => setMobileTab('preview')}
                aria-pressed={mobileTab === 'preview'}
                className={`px-3 py-1.5 text-xs flex items-center gap-1.5 ${
                  mobileTab === 'preview' ? 'bg-accent text-foreground' : 'text-muted-foreground'
                }`}
              >
                <Eye className="h-3.5 w-3.5" /> Preview
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportPdf}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card hover:bg-accent text-xs font-medium px-3 py-2 transition disabled:opacity-50"
            >
              {pdfBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Export PDF
            </button>
            <button
              onClick={() => {
                if (isUpdate) {
                  handleUpdate()
                } else {
                  setPublishError(null)
                  setPublishOpen(true)
                }
              }}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-md bg-[image:var(--gradient-primary)] text-primary-foreground text-xs font-semibold px-3 py-2 shadow-[var(--shadow-glow)] hover:opacity-90 transition disabled:opacity-60"
            >
              {updateBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Globe className="h-3.5 w-3.5" />
              )}
              {isUpdate ? 'Save changes' : 'Publish'}
            </button>
          </div>
        </div>
        {error && (
          <div className="max-w-[1600px] mx-auto px-4 sm:px-6 pb-3">
            <p role="alert" className="text-xs text-destructive">{error}</p>
          </div>
        )}
      </div>

      {/* Workspace */}
      <div className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 md:grid-cols-[minmax(0,460px)_minmax(0,1fr)] gap-5">
        {/* Editor */}
        <aside
          className={`md:block ${mobileTab === 'edit' ? 'block' : 'hidden'} md:max-h-[calc(100vh-9rem)] md:overflow-y-auto md:pr-2 scrollbar-thin`}
        >
          <CVEditor doc={doc} onChange={update} />
        </aside>

        {/* Preview */}
        <section
          className={`md:block ${mobileTab === 'preview' ? 'block' : 'hidden'}`}
        >
          <div className="md:sticky md:top-[4.5rem]">
            <div className="rounded-xl border border-border bg-surface p-2 sm:p-4 md:max-h-[calc(100vh-9rem)] md:overflow-y-auto scrollbar-thin">
              <div
                ref={previewRef}
                className="rounded-md overflow-hidden mx-auto shadow-[var(--shadow-card)]"
                style={{ maxWidth: '820px' }}
              >
                <Template data={doc.data} />
              </div>
            </div>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        title="Publish to the public gallery?"
        description="Anyone can find this CV on the Published page, open it, and download it as a PDF. You can edit or delete it later from this browser."
        confirmLabel="Publish"
        onConfirm={handlePublish}
        error={publishError}
      >
        {contactDetails.length > 0 ? (
          <div className="rounded-lg bg-surface-2 px-4 py-3">
            <p className="text-xs font-medium text-foreground">Visible on your public page</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {contactDetails.map((label) => (
                <li key={label} className="rounded-md bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                  {label}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">Remove any you'd rather keep private before publishing.</p>
          </div>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title={isUpdate ? 'Start a new CV?' : 'Clear this CV?'}
        description={
          isUpdate
            ? 'The editor will be emptied. Your published CV stays online and you can still open it from its page.'
            : "Everything in the editor will be cleared. This can't be undone."
        }
        confirmLabel={isUpdate ? 'Start new CV' : 'Clear CV'}
        tone={isUpdate ? 'primary' : 'danger'}
        onConfirm={() => {
          reset()
          setError(null)
          setResetOpen(false)
        }}
      />
    </div>
  )
}
