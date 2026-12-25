import { ChevronDownIcon, EllipsisIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuthStore } from '@/features/auth/auth-store'
import {
  compareManualOrder,
  reopenMarathon,
  reorderMarathons,
  setMarathonStatus,
  unpublishMarathon,
} from '@/features/marathons/api'
import { formatEventDate } from '@/features/marathons/marathon-status'
import { useAllMarathons } from '@/features/marathons/use-marathons'
import type { Marathon, MarathonStatus } from '@/types'

import { AdminToolsDialog } from './AdminToolsDialog'
import { logAdminAction } from './audit-log/api'
import { MarathonFormDialog } from './MarathonFormDialog'
import { hasUnseenActivity } from './use-acknowledge-marathon'

export function AdminDashboard() {
  const { marathons, isLoading } = useAllMarathons()
  const actorId = useAuthStore((state) => state.firebaseUser?.uid)
  const actorProfile = useAuthStore((state) => state.profile)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [reopening, setReopening] = useState<Marathon | null>(null)
  const [isReopening, setIsReopening] = useState(false)
  const [isReordering, setIsReordering] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [toolsOpen, setToolsOpen] = useState(false)

  // Open = draft or published. Date-TBA marathons can't be ordered by date, so the admin orders them by hand
  const open = marathons.filter((m) => m.status !== 'closed')
  const tbaMarathons = open.filter((m) => !m.eventDate).sort(compareManualOrder)
  const groups = [
    { label: 'Open', rows: open.filter((m) => m.eventDate) },
    { label: 'Open, date TBA', rows: tbaMarathons },
    { label: 'Closed', rows: marathons.filter((m) => m.status === 'closed') },
  ].filter((group) => group.rows.length > 0)

  async function handleMove(index: number, delta: -1 | 1) {
    const ids = tbaMarathons.map((m) => m.id)
    ;[ids[index], ids[index + delta]] = [ids[index + delta], ids[index]]
    setIsReordering(true)
    try {
      await reorderMarathons(ids)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setIsReordering(false)
    }
  }

  async function handleStatusChange(marathon: Marathon, status: MarathonStatus) {
    setUpdatingId(marathon.id)
    try {
      await (status === 'draft' ? unpublishMarathon(marathon.id) : setMarathonStatus(marathon.id, status))
      if (actorId) {
        await logAdminAction({
          actorId,
          actorName: actorProfile?.displayName ?? null,
          actorEmail: actorProfile?.email ?? null,
          action:
            status === 'published' ? 'marathon_published' : status === 'draft' ? 'marathon_unpublished' : 'marathon_closed',
          targetType: 'marathon',
          targetId: marathon.id,
          targetLabel: marathon.title,
        })
      }
      toast.success(`Marathon marked as ${status}.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setUpdatingId(null)
    }
  }

  async function handleReopen() {
    if (!reopening) return
    setIsReopening(true)
    try {
      const { carriedForward } = await reopenMarathon(reopening.id)
      toast.success(
        carriedForward > 0
          ? `Reopened — ${carriedForward} ${carriedForward === 1 ? 'person' : 'people'} moved into the new queue.`
          : 'Reopened for a new round.',
      )
      setReopening(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setIsReopening(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-4xl tracking-wide">Marathons</h1>
        <div className="flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button id="admin-more" variant="outline">
                More <ChevronDownIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link to="/admin/revenue">Revenue</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/admin/funnel-analytics">Funnel Analytics</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/admin/reviews">Reviews</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/admin/legal-content">Legal Pages</Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setToolsOpen(true)}>Data & Settings…</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <MarathonFormDialog />
        </div>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground">Loading…</p>
      ) : groups.length === 0 ? (
        <p className="text-muted-foreground">No marathons yet.</p>
      ) : (
        groups.map((group) => (
          <section key={group.label} className="flex flex-col gap-2">
            <h2 className="text-muted-foreground text-sm font-semibold">
              {group.label} ({group.rows.length})
            </h2>
            <ul className="bg-card divide-border border-border divide-y rounded-xl border">
              {group.rows.map((marathon, index) => (
                <li key={marathon.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3">
                  <div className="min-w-0 basis-full lg:flex-1 lg:basis-0">
                    <div className="flex items-center gap-2">
                      <Link to={`/admin/marathons/${marathon.id}/queue`} className="font-semibold hover:underline">
                        {marathon.title}
                      </Link>
                      {hasUnseenActivity(marathon, actorProfile) && (
                        <span
                          role="img"
                          className="bg-destructive size-2 shrink-0 rounded-full"
                          title="New activity since you last opened this marathon"
                          aria-label="New activity"
                        />
                      )}
                      {marathon.status === 'draft' && <Badge variant="secondary">Draft</Badge>}
                    </div>
                    {marathon.code && <p className="text-muted-foreground font-mono text-xs">{marathon.code}</p>}
                  </div>
                  <span className="text-muted-foreground text-sm lg:w-28">
                    {formatEventDate(marathon.eventDate?.toDate())}
                  </span>
                  <span className="text-sm tabular-nums lg:w-32 lg:text-right">
                    {marathon.confirmedCount} / {marathon.capacity || 'TBA'}{' '}
                    <span className="text-muted-foreground">spots</span>
                  </span>
                  <div className="ml-auto flex items-center gap-1">
                    <Button variant="outline" size="sm" asChild>
                      <Link to={`/admin/marathons/${marathon.id}/queue`}>Queue</Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link to={`/admin/marathons/${marathon.id}/payments`}>Payments</Link>
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          id={`actions-${marathon.id}`}
                          variant="ghost"
                          size="icon"
                          aria-label={`More actions for ${marathon.title}`}
                          disabled={updatingId === marathon.id}
                        >
                          <EllipsisIcon />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditingId(marathon.id)}>Edit</DropdownMenuItem>
                        {(marathon.questions ?? []).length > 0 && (
                          <DropdownMenuItem asChild>
                            <Link to={`/admin/marathons/${marathon.id}/responses`}>Responses</Link>
                          </DropdownMenuItem>
                        )}
                        {group.rows === tbaMarathons && tbaMarathons.length > 1 && (
                          <>
                            <DropdownMenuSeparator />
                            {/* preventDefault keeps the menu open, so moving several places is several clicks in one spot. */}
                            <DropdownMenuItem
                              disabled={isReordering || index === 0}
                              onSelect={(e) => {
                                e.preventDefault()
                                void handleMove(index, -1)
                              }}
                            >
                              Move up
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={isReordering || index === tbaMarathons.length - 1}
                              onSelect={(e) => {
                                e.preventDefault()
                                void handleMove(index, 1)
                              }}
                            >
                              Move down
                            </DropdownMenuItem>
                          </>
                        )}
                        <DropdownMenuSeparator />
                        {marathon.status === 'draft' && (
                          <DropdownMenuItem onSelect={() => handleStatusChange(marathon, 'published')}>
                            Publish
                          </DropdownMenuItem>
                        )}
                        {marathon.status === 'published' && (
                          <>
                            <DropdownMenuItem onSelect={() => handleStatusChange(marathon, 'draft')}>
                              Back to draft
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() => handleStatusChange(marathon, 'closed')}
                            >
                              Close
                            </DropdownMenuItem>
                          </>
                        )}
                        {marathon.status === 'closed' && (
                          <DropdownMenuItem onSelect={() => setReopening(marathon)}>Reopen</DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <MarathonFormDialog
                      marathon={marathon}
                      open={editingId === marathon.id}
                      onOpenChange={(open) => setEditingId(open ? marathon.id : null)}
                      returnFocusId={`actions-${marathon.id}`}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      <AdminToolsDialog marathons={marathons} open={toolsOpen} onOpenChange={setToolsOpen} returnFocusId="admin-more" />

      <Dialog open={!!reopening} onOpenChange={(open) => !open && setReopening(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reopen "{reopening?.title}"?</DialogTitle>
            <DialogDescription>
              This starts a fresh registration round with full capacity available again. Everyone still
              waiting in the queue, or mid-review (accepted, terms accepted, or payment submitted), moves
              into a new queue in their original order. Registrants who already completed their trip, or
              were previously rejected, are left untouched as history.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReopening(null)}>
              Cancel
            </Button>
            <Button onClick={handleReopen} loading={isReopening}>
              Reopen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
