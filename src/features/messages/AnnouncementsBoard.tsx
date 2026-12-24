import { useState } from 'react'
import { MegaphoneIcon } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import type { Announcement } from '@/types'

function formatShortDate(timestamp: Announcement['createdAt']) {
  if (!timestamp) return 'Now'
  return timestamp.toDate().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function formatFullDate(timestamp?: Announcement['createdAt']) {
  if (!timestamp) return 'Just now'
  return timestamp.toDate().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

const SHOWN = 3

/** The latest announcements on Home, each opening its full text in a popup. The rest are on the Messages page. */
export function AnnouncementsBoard({ announcements }: { announcements: Announcement[] }) {
  const [selected, setSelected] = useState<Announcement | null>(null)

  if (announcements.length === 0) return null

  return (
    <section className="border-border bg-card rounded-2xl border px-5 pt-5 pb-2 shadow-sm">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl tracking-wide">Announcements</h2>
        {announcements.length > SHOWN && (
          <Link to="/messages" state={{ tab: 'announcements' }} className="text-primary text-sm font-medium hover:underline">
            View all {announcements.length}
          </Link>
        )}
      </div>
      <ul className="divide-border mt-2 divide-y">
        {announcements.slice(0, SHOWN).map((announcement) => (
          <li key={announcement.id}>
            <button
              type="button"
              onClick={() => setSelected(announcement)}
              className="group flex w-full flex-col gap-0.5 py-3 text-left"
            >
              <span className="text-sm font-semibold group-hover:underline">{announcement.title}</span>
              <span className="text-muted-foreground line-clamp-2 text-sm">{announcement.body}</span>
              <span className="text-muted-foreground text-xs">{formatShortDate(announcement.createdAt)}</span>
            </button>
          </li>
        ))}
      </ul>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-md gap-0 overflow-hidden p-0">
          {selected?.bannerImageUrl && (
            <div
              className="relative h-40 w-full bg-cover bg-center"
              style={{ backgroundImage: `url(${selected.bannerImageUrl})` }}
            >
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
            </div>
          )}
          <div className="flex flex-col gap-2 p-5">
            <div className="flex items-start justify-between gap-3">
              <DialogTitle className="text-xl leading-tight">{selected?.title}</DialogTitle>
              <Badge variant="secondary" className="shrink-0 gap-1">
                <MegaphoneIcon className="size-3" />
                Announcement
              </Badge>
            </div>
            <DialogDescription className="sr-only">Announcement details</DialogDescription>
            <p className="text-muted-foreground text-sm whitespace-pre-wrap">{selected?.body}</p>
            <span className="text-muted-foreground text-xs">{formatFullDate(selected?.createdAt)}</span>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
