import { useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { db } from '@/firebase/config'
import type { Marathon, PassportScan, Registration } from '@/types'

import type { UploadedPassport } from './api'
import { UploadedFileThumb } from './BookingDocumentDialog'

const FIELDS: {
  key: keyof PassportScan
  label: string
  type?: string
  required?: boolean
}[] = [
  { key: 'number', label: 'Passport no.', required: true },
  { key: 'surname', label: 'Surname', required: true },
  { key: 'givenNames', label: 'Given names', required: true },
  { key: 'nationality', label: 'Nationality' },
  { key: 'birthDate', label: 'Date of birth', type: 'date' },
  { key: 'expiryDate', label: 'Expiry date', type: 'date', required: true },
]

const isComplete = (scan: Partial<PassportScan>) =>
  FIELDS.every(({ key, required }) => !required || String(scan[key] ?? '').trim())

/** Many countries refuse entry on a passport that expires within 6 months of arrival. */
function expiresTooSoon(expiryDate: string | undefined, marathon: Marathon | undefined) {
  const race = marathon?.eventDate?.toDate()
  if (!expiryDate || !race) return false
  const limit = new Date(race)
  limit.setMonth(limit.getMonth() + 6)
  return new Date(expiryDate) < limit
}

function ExpiryWarning({ scan, marathon }: { scan: Partial<PassportScan> | undefined; marathon: Marathon | undefined }) {
  if (!expiresTooSoon(scan?.expiryDate, marathon)) return null
  return (
    <p className="text-destructive text-sm font-medium">
      This passport expires less than 6 months after race day, so entry may be refused.
    </p>
  )
}

function PassportDetailsForm({
  value,
  onChange,
}: {
  value: Partial<PassportScan>
  onChange: (value: Partial<PassportScan>) => void
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {FIELDS.map(({ key, label, type, required }) => (
        <div key={key} className="flex flex-col gap-1">
          <Label htmlFor={`passport-${key}`}>
            {label}
            {required && ' *'}
          </Label>
          <Input
            id={`passport-${key}`}
            type={type}
            value={(value[key] as string | undefined) ?? ''}
            onChange={(e) => onChange({ ...value, [key]: e.target.value })}
          />
        </div>
      ))}
    </div>
  )
}

/** The details on a saved passport, read-only. */
export function PassportDetailsView({ scan, marathon }: { scan: PassportScan | undefined; marathon: Marathon | undefined }) {
  if (!scan || scan.failed) return null
  return (
    <div className="flex flex-col gap-0.5 text-sm">
      {FIELDS.map(({ key, label }) => (
        <p key={key}>
          <span className="font-semibold">{label}</span> · {scan[key] || '—'}
        </p>
      ))}
      <ExpiryWarning scan={scan} marathon={marathon} />
    </div>
  )
}

/** Shown after a passport photo is uploaded: the uploader checks what was read from it (or types it in) before it's saved. */
export function ConfirmPassportDialog({
  photo,
  marathon,
  onConfirm,
  onClose,
}: {
  photo: UploadedPassport | null
  marathon: Marathon | undefined
  onConfirm: (photo: UploadedPassport) => Promise<void>
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Partial<PassportScan>>({})
  const [draftFor, setDraftFor] = useState<string>()
  const [isSaving, setIsSaving] = useState(false)
  // Reset the form for each new photo.
  if (photo && draftFor !== photo.url) {
    setDraftFor(photo.url)
    setDraft(photo.scan.failed ? {} : photo.scan)
  }

  async function save() {
    if (!photo) return
    setIsSaving(true)
    try {
      const manual =
        !!photo.scan.failed || !!photo.scan.manual || FIELDS.some(({ key }) => (draft[key] ?? '') !== (photo.scan[key] ?? ''))
      await onConfirm({
        url: photo.url,
        scan: { ...draft, photoUrl: photo.url, failed: false, manual },
      })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={!!photo} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Check Passport Details</DialogTitle>
          <DialogDescription>
            {photo?.scan.manual
              ? 'These are the passport details you entered before. Please check they match this photo.'
              : photo?.scan.failed
                ? "We couldn't read the details from this photo. Please type them in exactly as shown, or cancel and upload a clearer photo."
                : 'We read these details from the photo. Please check them against the passport and fix anything that’s wrong.'}
          </DialogDescription>
        </DialogHeader>
        {photo && <UploadedFileThumb url={photo.url} label="Passport bio page" className="h-48" />}
        <PassportDetailsForm value={draft} onChange={setDraft} />
        <ExpiryWarning scan={draft} marathon={marathon} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!isComplete(draft)} loading={isSaving} onClick={save}>
            Save Passport
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The saved passport details, correctable in place by the runner or an admin. */
export function PassportDetailsEditor({
  registration,
  marathon,
  editable = true,
}: {
  registration: Registration
  marathon: Marathon | undefined
  editable?: boolean
}) {
  const scan = registration.passportScan
  const [draft, setDraft] = useState<Partial<PassportScan> | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  if (!registration.passportPhotoUrl) return null
  if (!editable) return <PassportDetailsView scan={scan} marathon={marathon} />

  async function save() {
    setIsSaving(true)
    try {
      await updateDoc(doc(db, 'registrations', registration.id), {
        passportScan: {
          ...scan,
          ...draft,
          photoUrl: registration.passportPhotoUrl,
          failed: false,
          manual: true,
        },
      })
      setDraft(null)
      toast.success('Passport details saved.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setIsSaving(false)
    }
  }

  if (draft)
    return (
      <div className="flex flex-col gap-2">
        <PassportDetailsForm value={draft} onChange={setDraft} />
        <div className="flex gap-2">
          <Button size="sm" disabled={!isComplete(draft)} loading={isSaving} onClick={save}>
            Save
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
            Cancel
          </Button>
        </div>
      </div>
    )

  return (
    <div className="flex flex-col gap-1">
      {scan && !scan.failed ? (
        <PassportDetailsView scan={scan} marathon={marathon} />
      ) : (
        <p className="text-muted-foreground text-sm">No passport details saved yet.</p>
      )}
      <Button size="sm" variant="outline" className="self-start" onClick={() => setDraft({ ...scan })}>
        {scan && !scan.failed ? 'Edit Details' : 'Enter Details'}
      </Button>
    </div>
  )
}
