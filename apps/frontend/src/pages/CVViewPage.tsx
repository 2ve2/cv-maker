import { Link, useNavigate, useParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { SiteHeader } from '@/components/SiteHeader'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { projectsService } from '@/lib/projectsService'
import { getApiErrorMessage } from '@/lib/apiClient'
import { editTokens } from '@/lib/editTokens'
import { draftHasContent, peekDraft, saveDraft } from '@/hooks/use-cv-document'
import { getTemplate } from '@/components/templates/registry'
import { emptyCV } from '@/types/cv'
import { exportElementToPdf } from '@/lib/pdf'
import { Download, Loader2, ArrowLeft, Pencil, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'

export function CVViewPage() {
  const { id } = useParams<{ id: string }>()
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [replaceOpen, setReplaceOpen] = useState(false)
  const previewRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const { data, isLoading, error } = useQuery({
    queryKey: ['project', id],
    queryFn: () => projectsService.getProjectById(id!),
    enabled: !!id,
  })

  const project = data?.result.project
  const editToken = id ? editTokens.get(id) : null

  const template = project?.content.template ?? 'dark'
  const cvData = project?.content.data ?? emptyCV().data
  const Template = getTemplate(template).Component

  const handleExport = async () => {
    if (!previewRef.current || !project) return
    setPdfBusy(true)
    setPdfError(null)
    try {
      await exportElementToPdf(previewRef.current, project.title || 'cv')
    } catch (e: unknown) {
      setPdfError(e instanceof Error ? e.message : 'PDF export failed. Try again.')
    } finally {
      setPdfBusy(false)
    }
  }

  const openInEditor = () => {
    if (!project) return
    saveDraft({ title: project.title, template: project.content.template, data: project.content.data }, project.id)
    navigate('/editor')
  }

  const handleEdit = () => {
    const draft = peekDraft()
    // Don't silently overwrite unrelated work in the editor.
    if (draft.publishedId !== project?.id && draftHasContent(draft.doc)) {
      setReplaceOpen(true)
    } else {
      openInEditor()
    }
  }

  const handleDelete = async () => {
    if (!id || !editToken) return
    setDeleteError(null)
    try {
      await projectsService.deleteProject(id, editToken)
      editTokens.remove(id)
      if (peekDraft().publishedId === id) {
        // Keep the draft's content, but it no longer points at a live CV.
        saveDraft(peekDraft().doc, null)
      }
      queryClient.removeQueries({ queryKey: ['project', id] })
      await queryClient.invalidateQueries({ queryKey: ['projects'] })
      setDeleteOpen(false)
      navigate('/cvs')
    } catch (e: unknown) {
      setDeleteError(getApiErrorMessage(e, "Couldn't delete this CV. Try again."))
    }
  }

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <Link
            to="/cvs"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition"
          >
            <ArrowLeft className="h-4 w-4" /> All CVs
          </Link>
          {project && (
            <div className="flex items-center gap-2">
              {editToken && (
                <>
                  <button
                    onClick={() => {
                      setDeleteError(null)
                      setDeleteOpen(true)
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                  <button
                    onClick={handleEdit}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card hover:bg-accent text-xs font-medium px-3 py-2 transition"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </button>
                </>
              )}
              <button
                onClick={handleExport}
                disabled={pdfBusy}
                className="inline-flex items-center gap-1.5 rounded-md bg-[image:var(--gradient-primary)] text-primary-foreground text-xs font-semibold px-3 py-2 shadow-[var(--shadow-glow)] hover:opacity-90 transition disabled:opacity-60"
              >
                {pdfBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Download PDF
              </button>
            </div>
          )}
        </div>

        {pdfError && (
          <p role="alert" className="mb-4 text-xs text-destructive">
            {pdfError}
          </p>
        )}

        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            {getApiErrorMessage(error, "Couldn't load this CV.")}
          </div>
        )}

        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading CV...
          </div>
        )}

        {project && (
          <>
            <h1 className="text-2xl font-bold mb-1 text-balance">{project.title}</h1>
            <p className="text-xs text-muted-foreground mb-5">
              Published {new Date(project.createdAt).toLocaleString()}
              {editToken && ' · You published this CV'}
            </p>
            <div className="rounded-xl border border-border bg-surface p-2 sm:p-4">
              <div
                ref={previewRef}
                className="rounded-md overflow-hidden mx-auto shadow-[var(--shadow-card)]"
                style={{ maxWidth: '820px' }}
              >
                <Template data={cvData} />
              </div>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete this CV?"
        description="It will be removed from the gallery and its link will stop working. This can't be undone."
        confirmLabel="Delete CV"
        tone="danger"
        onConfirm={handleDelete}
        error={deleteError}
      />

      <ConfirmDialog
        open={replaceOpen}
        onOpenChange={setReplaceOpen}
        title="Replace your current draft?"
        description="The editor has unpublished work. Opening this CV for editing will replace it."
        confirmLabel="Replace draft"
        tone="danger"
        onConfirm={() => {
          setReplaceOpen(false)
          openInEditor()
        }}
      />
    </div>
  )
}
