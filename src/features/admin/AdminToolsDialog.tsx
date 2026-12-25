import type { ReactNode } from 'react'

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { Marathon } from '@/types'

import { CsvWaitlistImportDialog } from './CsvWaitlistImportDialog'
import { ClearDataDialog } from './danger-zone/ClearDataDialog'
import { ExportImportControls } from './export-import/ExportImportControls'
import { NotificationSettingsDialog } from './NotificationSettingsDialog'
import { ShrinkImagesButton } from './ShrinkImagesButton'

function Tool({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      <div className="flex shrink-0">{children}</div>
    </li>
  )
}

/** The occasional jobs, kept off the Marathons page so it only shows what's used every day. */
export function AdminToolsDialog({
  marathons,
  open,
  onOpenChange,
  returnFocusId,
}: {
  marathons: Marathon[]
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Element to focus on close, since a menu item that opened this is gone by then. */
  returnFocusId: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
        onCloseAutoFocus={() => document.getElementById(returnFocusId)?.focus()}
      >
        <DialogHeader>
          <DialogTitle>Data & Settings</DialogTitle>
          <DialogDescription>These apply to every marathon.</DialogDescription>
        </DialogHeader>
        <ul className="divide-border divide-y">
          <Tool title="Waitlist import" description="Add people to waitlists from a CSV file.">
            <CsvWaitlistImportDialog marathons={marathons} />
          </Tool>
          <Tool title="Email copies" description="Choose who is CC'd on registration emails.">
            <NotificationSettingsDialog />
          </Tool>
          <Tool title="Marathon images" description="Shrink older images so pages load faster.">
            <ShrinkImagesButton />
          </Tool>
          <Tool title="Backup" description="Download all data, or restore it from a backup.">
            <ExportImportControls />
          </Tool>
          <Tool title="Clear data" description="Delete all marathons, bookings and non-staff accounts.">
            <ClearDataDialog />
          </Tool>
        </ul>
      </DialogContent>
    </Dialog>
  )
}
