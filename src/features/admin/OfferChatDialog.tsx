import { useEffect, useState, type ChangeEvent } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAuthStore } from '@/features/auth/auth-store'
import { uploadMarathonPackageOffer } from '@/features/marathons/api'
import { sendPersonalMessage } from '@/features/messages/api'
import { decideQueueRegistration } from '@/features/registrations/api'
import { areRunnerRowsValid, filledRunnerRows, toRunnerRows } from '@/features/registrations/registration-flow'
import { cn, formatPackagePrice } from '@/lib/utils'
import type { Marathon, Registration, UserProfile } from '@/types'

import { OptionalRunnerFields } from './OptionalRunnerFields'

// Same template the onRegistrationStatusChange function sends, so the preview can't drift from the real email.
import { buildAcceptanceEmail, getOfferAcceptanceDeadline } from '../../../functions/src/email-template'

function buildDefaultOfferMessage(marathonTitle: string) {
  return `Congratulations! A slot has opened up for ${marathonTitle}. Choose your package and accept your offer in the app.`
}

/**
 * Opened from the Accept action in Queue Review. First the admin picks which packages to offer
 * (the registrant chooses one when accepting), previews (and optionally swaps, just for this send) the
 * first offered package's standard offer image and edits a pre-filled chat message;
 * then they can optionally review the exact acceptance email the registrant will receive. Sending,
 * from either step, sends the email (via onRegistrationStatusChange) and the chat message.
 */
export function OfferChatDialog({
  registration,
  marathon,
  profile,
  onClose,
}: {
  /** The registration being accepted; the dialog is open whenever this is non-null. */
  registration: Registration | null
  marathon: Marathon | null
  /** The registrant's profile, so the email preview greets them by name. */
  profile?: UserProfile
  onClose: () => void
}) {
  const adminUid = useAuthStore((state) => state.firebaseUser?.uid)
  const open = registration != null
  const allPackages = marathon?.packages ?? []
  const [offeredIds, setOfferedIds] = useState<string[]>([])
  const offeredPackages = allPackages.filter((p) => offeredIds.includes(p.id))
  const defaultImageUrl = offeredPackages.find((p) => p.offerImageUrl)?.offerImageUrl

  const [runners, setRunners] = useState<{ name: string; email: string }[]>([])
  const runnersNeeded = Math.max(1, ...offeredPackages.map((p) => p.runnerCount ?? 1)) - 1
  const offeredRunners = Array.from({ length: runnersNeeded }, (_, i) => runners[i] ?? { name: '', email: '' })

  const [text, setText] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | undefined>(undefined)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [step, setStep] = useState<'compose' | 'preview'>('compose')
  const canSend = text.trim() !== '' && offeredIds.length > 0 && areRunnerRowsValid(offeredRunners, profile?.email)

  // Re-derive defaults each time the dialog opens for a (possibly different) registration —
  // depends only on primitive ids so it doesn't re-fire (and wipe in-progress edits) on every
  // unrelated onSnapshot re-render of `registration`/`marathon`.
  useEffect(() => {
    if (!open || !registration || !marathon) return
    const ids = (marathon.packages ?? []).filter((p) => !p.adminOnly).map((p) => p.id)
    setOfferedIds(ids)
    setRunners(toRunnerRows(registration.suggestedCompanions))
    setText(buildDefaultOfferMessage(marathon.title))
    setImageFile(null)
    setImagePreviewUrl(marathon.packages?.find((p) => p.offerImageUrl)?.offerImageUrl)
    setStep('compose')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registration?.id, marathon?.id])

  function handleImageFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (imageFile) URL.revokeObjectURL(imagePreviewUrl!)
    setImageFile(file)
    setImagePreviewUrl(URL.createObjectURL(file))
  }

  function handleResetImage() {
    if (imageFile) URL.revokeObjectURL(imagePreviewUrl!)
    setImageFile(null)
    setImagePreviewUrl(defaultImageUrl)
  }

  function toggleOffered(id: string) {
    const next = offeredIds.includes(id) ? offeredIds.filter((x) => x !== id) : [...offeredIds, id]
    setOfferedIds(next)
    // Follow the default image of the new selection unless the admin uploaded their own.
    if (!imageFile) setImagePreviewUrl(allPackages.find((p) => next.includes(p.id) && p.offerImageUrl)?.offerImageUrl)
  }

  async function handleProceed() {
    if (!registration || !marathon || !adminUid) return
    setIsSubmitting(true)
    try {
      const finalImageUrl = imageFile ? await uploadMarathonPackageOffer(imageFile) : defaultImageUrl
      await decideQueueRegistration(registration.id, 'accepted', offeredIds, finalImageUrl, filledRunnerRows(offeredRunners))
      try {
        await sendPersonalMessage(registration.userId, adminUid, 'admin', text.trim(), finalImageUrl, {
          registrationId: registration.id,
          registrationLabel: marathon.title,
        })
        toast.success('Offer sent.')
      } catch {
        toast.error('Offer sent, but the chat message failed to send.')
      }
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && !isSubmitting && onClose()}>
      <DialogContent className={cn('max-h-[90vh] overflow-y-auto', step === 'preview' && 'sm:max-w-3xl')}>
        <DialogHeader>
          <DialogTitle>{step === 'compose' ? 'Send Standard Offer' : 'Review Offer & Invoice Email'}</DialogTitle>
        </DialogHeader>

        {step === 'compose' ? (
          <>
            <div className="flex flex-col gap-1.5">
              <Label className="text-muted-foreground text-xs">Packages to offer</Label>
              {allPackages.length === 0 ? (
                <p className="text-muted-foreground text-sm">This marathon has no packages yet — add some before sending offers.</p>
              ) : (
                allPackages.map((p) => (
                  <div key={p.id} className="flex items-center gap-2">
                    <Checkbox
                      id={`offer-pkg-${p.id}`}
                      checked={offeredIds.includes(p.id)}
                      onCheckedChange={() => toggleOffered(p.id)}
                    />
                    <Label htmlFor={`offer-pkg-${p.id}`} className="flex-1 text-sm font-normal">
                      {p.name}
                    </Label>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {formatPackagePrice(p.priceCurrency, p.priceAmount)}
                    </span>
                  </div>
                ))
              )}
            </div>

            <OptionalRunnerFields count={runnersNeeded} rows={runners} leadEmail={profile?.email} onChange={setRunners} />

            <div className="flex flex-col gap-1.5">
              <Label className="text-muted-foreground text-xs">Offer image</Label>
              {imagePreviewUrl ? (
                <img
                  src={imagePreviewUrl}
                  alt=""
                  className="max-h-56 w-full rounded-md border border-border object-contain"
                />
              ) : (
                <p className="text-muted-foreground rounded-md border border-dashed border-border p-3 text-center text-xs">
                  No offer image set for the offered packages — upload one below to include it.
                </p>
              )}
              <div className="flex items-center gap-2">
                <Input type="file" accept="image/*" onChange={handleImageFileChange} className="flex-1" />
                {imageFile && (
                  <Button type="button" variant="ghost" size="sm" onClick={handleResetImage}>
                    Use default
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="offer-message" className="text-muted-foreground text-xs">
                Message
              </Label>
              <Textarea id="offer-message" value={text} onChange={(e) => setText(e.target.value)} rows={4} />
            </div>
          </>
        ) : (
          registration && (
            <div className="flex flex-col gap-1.5">
              <p className="text-muted-foreground text-sm">
                This is the email {profile?.email ?? 'the registrant'} will receive once you send the offer.
              </p>
              <iframe
                title="Offer email preview"
                className="h-[65vh] w-full rounded-md border border-border bg-white"
                srcDoc={
                  buildAcceptanceEmail({
                    marathon: marathon
                      ? {
                          ...marathon,
                          eventDate: marathon.eventDate?.toDate(),
                          // The offer goes out when "Send offer" is clicked, so preview the deadline from now.
                          offerAcceptanceDeadline: getOfferAcceptanceDeadline(new Date(), marathon.offerAcceptanceDays),
                        }
                      : undefined,
                    packages: offeredPackages,
                    offerImageUrl: imagePreviewUrl,
                    recipient: profile,
                  }).html
                }
              />
            </div>
          )
        )}

        <DialogFooter>
          {step === 'compose' ? (
            <>
              <Button type="button" variant="outline" className="sm:mr-auto" onClick={() => setStep('preview')} disabled={!canSend || isSubmitting}>
                Preview email
              </Button>
              <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="button" onClick={handleProceed} disabled={!canSend} loading={isSubmitting}>
                {isSubmitting ? 'Sending offer…' : 'Send offer'}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => setStep('compose')} disabled={isSubmitting}>
                Back
              </Button>
              <Button type="button" onClick={handleProceed} loading={isSubmitting}>
                {isSubmitting ? 'Sending offer…' : 'Send offer'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
