import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/features/auth/auth-store'
import { formatUserName } from '@/features/auth/use-user-profiles'
import { BookingChatDialog } from '@/features/messages/BookingChatDialog'
import { EditRunnersDialog } from '@/features/registrations/EditRunnersDialog'
import {
  applySharedDeposit,
  cancelRegistration,
  decideQueueRegistration,
  recordPaymentByAdmin,
  restoreRegistration,
  sendReminder,
  setBookingCredit,
  submitTermsAndConditions,
  termsOwedBeforePayment,
  updateApprovedDeposit,
} from '@/features/registrations/api'
import {
  getPendingActionReminder,
  getPendingActionStep,
  type PendingActionStep,
  getDepositDue,
  getRunnerCount,
  getCompanions,
  isOnSharedPackage,
  sharedDepositMessage,
  hasChosenPackage,
  canCancelRegistration,
  isOverdue,
} from '@/features/registrations/registration-flow'
import type { Marathon, Registration, UserProfile } from '@/types'

import { BookingDetailDialog } from './BookingDetailDialog'
import { ChangePackageDialog } from './ChangePackageDialog'
import { EXTENDABLE_STATUSES, ExtendDueDateDialog } from './ExtendDueDateDialog'
import { FileUploadButton } from './FileUploadButton'
import { FinalInvoiceDialog } from './FinalInvoiceDialog'
import { OfferChatDialog } from './OfferChatDialog'
import { PaymentProofsDialog } from './PaymentProofsDialog'
import { RemoveRunnerDialog } from './RemoveRunnerDialog'
import { TRANSFERABLE_STATUSES, TransferSlotDialog } from './TransferSlotDialog'

function runnersButtonLabel(registration: Registration, marathon: Marathon | undefined) {
  const missing = getCompanions(registration, marathon).findIndex((runner) => !runner.email)
  return missing === -1 ? 'Edit Runner Details' : `Link Runner ${missing + 2}`
}

/**
 * The admin actions a booking's status allows (offer, reject, invoice, chat…) and the dialogs they open,
 * shared by Queue Review and Manage user so both offer the same controls.
 */
export function useBookingActions(
  registrations: Registration[],
  getMarathon: (registration: Registration) => Marathon | undefined,
  getProfile: (registration: Registration) => UserProfile | undefined,
  queueNumbers?: Map<string, number>,
) {
  const adminUid = useAuthStore((state) => state.firebaseUser?.uid)
  const [decidingKey, setDecidingKey] = useState<string | null>(null)
  // Ids, re-derived live from the subscription, so an open dialog never acts on a stale snapshot.
  const [offerRegistrationId, setOfferRegistrationId] = useState<string | null>(null)
  const [chatRegistrationId, setChatRegistrationId] = useState<string | null>(null)
  const [invoiceRegistrationId, setInvoiceRegistrationId] = useState<string | null>(null)
  const [packageRegistrationId, setPackageRegistrationId] = useState<string | null>(null)
  const [paymentsRegistrationId, setPaymentsRegistrationId] = useState<string | null>(null)
  const [detailRegistrationId, setDetailRegistrationId] = useState<string | null>(null)
  const [extendRegistrationId, setExtendRegistrationId] = useState<string | null>(null)
  const [transferRegistrationId, setTransferRegistrationId] = useState<string | null>(null)
  const [runnersRegistrationId, setRunnersRegistrationId] = useState<string | null>(null)
  const [removeRunnerRegistrationId, setRemoveRunnerRegistrationId] = useState<string | null>(null)
  const find = (id: string | null) => registrations.find((r) => r.id === id)
  const offerRegistration = registrations.find((r) => r.id === offerRegistrationId && r.status === 'queued') ?? null
  const chatRegistration = find(chatRegistrationId)
  const invoiceRegistration = find(invoiceRegistrationId)
  const packageRegistration = find(packageRegistrationId)
  const paymentsRegistration = find(paymentsRegistrationId)
  const detailRegistration = find(detailRegistrationId)
  // Only the bookings this page has loaded: Queue Review has everyone on the tour, Manage user just that person.
  const detailLeadId = detailRegistration?.partOf?.registrationId ?? detailRegistration?.id
  // By the lead's list, not just partOf: a runner swapped out once paying keeps partOf until staff sort them out.
  const isNamedByLead = (r: Registration) =>
    find(detailLeadId ?? null)?.companions?.some((c) => c.email?.trim().toLowerCase() === getProfile(r)?.email?.toLowerCase())
  const packageBookings = registrations
    .filter((r) => r.id === detailLeadId || (r.partOf?.registrationId === detailLeadId && isNamedByLead(r)))
    .sort((a, b) => (a.partOf?.runner ?? 1) - (b.partOf?.runner ?? 1))
  const runnersRegistration = find(runnersRegistrationId)
  const removeRunnerRegistration = find(removeRunnerRegistrationId)
  // Closes itself once transferred (the booking turns 'cancelled').
  const transferRegistration = registrations.find(
    (r) => r.id === transferRegistrationId && TRANSFERABLE_STATUSES.includes(r.status),
  )
  // Closes itself if the registration moves past the step being extended.
  const extendRegistration = registrations.find(
    (r) => r.id === extendRegistrationId && (EXTENDABLE_STATUSES as string[]).includes(r.status),
  )

  async function handleReject(id: string) {
    setDecidingKey(`${id}-rejected`)
    try {
      await decideQueueRegistration(id, 'rejected')
      toast.success('Registration rejected.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setDecidingKey(null)
    }
  }

  async function handleCancel(registration: Registration) {
    const name = formatUserName(getProfile(registration))
    const runners = registration.companions?.some((runner) => runner.email)
      ? " This also cancels the other runners on their package, even if they've already paid."
      : ''
    let reason: string | undefined
    const paid = registration.depositPaidAt || registration.status === 'confirmed'
    if (paid) {
      reason = prompt(
        `Cancel ${name}'s booking? They've paid, so give a reason (e.g. refunded) — it's kept in the booking history and their slot is freed up.${runners}`,
      )?.trim()
      if (reason === undefined) return
      if (!reason) return toast.error('A reason is required.')
    } else if (!confirm(`Cancel ${name}'s registration? They'll be notified and their slot freed up.${runners}`)) return
    setDecidingKey(`${registration.id}-cancelled`)
    try {
      await cancelRegistration(registration.id, reason)
      toast.success('Registration cancelled.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setDecidingKey(null)
    }
  }

  async function handleRestore(registration: Registration) {
    const name = formatUserName(getProfile(registration))
    let status: string | undefined
    if (registration.statusBeforeCancel) {
      if (!confirm(`Restore ${name}'s booking to "${registration.statusBeforeCancel}"? They'll be notified.`)) return
    } else {
      // Cancelled before the step was recorded: the booking's chat history shows the step before "Booking cancelled".
      const guess = registration.finalInvoice
        ? 'final_invoiced'
        : registration.depositPaidAt
          ? 'deposit_paid'
          : registration.termsAcceptedAt
            ? 'terms_accepted'
            : registration.offeredAt
              ? 'accepted'
              : 'queued'
      status = prompt(
        `Restore ${name}'s booking to which step? Check its chat history for the step before it was cancelled.\n` +
          'queued · accepted · terms_accepted · payment_submitted · payment_rejected · deposit_paid · final_invoiced · confirmed',
        guess,
      )?.trim()
      if (!status) return
    }
    let packageId: string | undefined
    if (status === 'terms_accepted' && !registration.packageId) {
      // No package was ever chosen: invoice one straight away, skipping the offer. They accept the T&C before paying.
      const packages = (getMarathon(registration)?.packages ?? []).filter((p) => (p.runnerCount ?? 1) === 1)
      const offered = packages.find((p) => registration.offeredPackageIds?.includes(p.id)) ?? packages[0]
      const choice = prompt(
        `Which package should the deposit invoice be for?\n${packages.map((p) => p.name).join(' · ')}`,
        offered?.name,
      )?.trim()
      if (!choice) return
      packageId = packages.find((p) => p.name === choice)?.id
      if (!packageId) return toast.error(`No single-runner package named "${choice}".`)
    }
    setDecidingKey(`${registration.id}-restore`)
    try {
      await restoreRegistration(registration.id, status, packageId)
      toast.success('Booking restored.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setDecidingKey(null)
    }
  }

  // For registrants who can't use the app: the admin accepts the offer for them, which sends the deposit invoice as usual.
  async function handleAcceptOfferForThem(registration: Registration) {
    const name = formatUserName(getProfile(registration))
    const all = getMarathon(registration)?.packages ?? []
    const offered = all.filter((p) => (registration.offeredPackageIds ?? [registration.packageId]).includes(p.id))
    const packages = offered.length ? offered : all
    let selected = packages[0]
    if (packages.length > 1) {
      const choice = prompt(`Which package did ${name} choose?\n${packages.map((p) => p.name).join(' · ')}`, selected?.name)?.trim()
      if (!choice) return
      selected = packages.find((p) => p.name === choice)!
      if (!selected) return toast.error(`No offered package named "${choice}".`)
    }
    if (!selected) return toast.error('This tour has no packages.')
    if (!confirm(`Accept the offer for ${name} on "${selected.name}"? Only do this if they agreed to the Terms & Conditions outside the app. Add-ons can be set afterwards with Change Package.`)) return
    setDecidingKey(`${registration.id}-accept-offer`)
    try {
      await submitTermsAndConditions(registration.id, selected, (selected.addOns ?? []).filter((addOn) => addOn.mandatory))
      toast.success(`Offer accepted for ${name} — deposit invoice sent.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setDecidingKey(null)
    }
  }

  async function handleSharedDeposit(registration: Registration) {
    if (!confirm('Mark every other runner on this package as deposit paid, using the payment already approved?')) return
    setDecidingKey(`${registration.id}-shared-deposit`)
    try {
      toast.success(sharedDepositMessage(await applySharedDeposit(registration.id)))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setDecidingKey(null)
    }
  }

  async function handleSlipUpload(registration: Registration, files: File[]) {
    const name = formatUserName(getProfile(registration))
    const kind = registration.finalInvoice ? 'balance' : 'deposit'
    const owed = termsOwedBeforePayment(registration)
    if (
      (owed.transfer || owed.final) &&
      !confirm(
        `${name} hasn't accepted the Terms & Conditions in the app yet. Have they agreed to them another way (e.g. by email)? ` +
          "OK records their acceptance now. Cancel stops here, so you can send a reminder instead.",
      )
    )
      return
    const reference = prompt(`Approve this ${kind} payment for ${name}? Branch / Ref. no. (optional):`, '')
    if (reference === null) return
    await recordPaymentByAdmin(registration, files, reference.trim())
    toast.success(`${kind === 'deposit' ? 'Deposit' : 'Balance'} slip uploaded and approved.`)
    if (
      isOnSharedPackage(registration) &&
      confirm(
        kind === 'deposit'
          ? 'Does this payment cover the other runners on this package too?'
          : "Does this payment cover the other runners' balances too? OK also records their T&C as agreed if they haven't accepted in the app.",
      )
    ) {
      await applySharedDeposit(registration.id, kind === 'balance')
        .then((result) => toast.success(sharedDepositMessage(result, kind === 'balance')))
        .catch((error) => toast.error(`${kind === 'deposit' ? 'Deposit' : 'Balance'} approved, but not applied to the other runner: ${error.message}`))
    }
  }

  async function handleSetCredit(registration: Registration) {
    const name = formatUserName(getProfile(registration))
    const currency = registration.packagePriceCurrency || 'USD'
    const input = prompt(
      `${name}'s credit in ${currency} (comes off the deposit first, then the final invoice). Leave empty to remove it:`,
      registration.credit?.amount.toString() ?? '',
    )
    if (input === null) return
    const amount = Number(input.trim())
    if (input.trim() !== '' && !(amount > 0)) return toast.error('Enter an amount above 0.')
    let credit: Registration['credit'] | null = null
    if (input.trim() !== '') {
      const label = prompt('Label shown on the invoices:', registration.credit?.label ?? 'Credit')?.trim()
      if (!label) return
      const reason = prompt('Reason for this credit (required, kept in the booking history):', registration.credit?.reason ?? '')?.trim()
      if (!reason) return toast.error('A reason is required.')
      credit = { label, amount, reason }
    }
    setDecidingKey(`${registration.id}-credit`)
    try {
      await setBookingCredit(registration.id, credit)
      toast.success(
        credit
          ? registration.depositPaidAt
            ? 'Credit saved. It will be on the final invoice.'
            : 'Credit saved.'
          : 'Credit removed.',
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setDecidingKey(null)
    }
  }

  // Corrects the approved deposit's amount, optionally adding slips (a top-up or a re-sent proof).
  async function handleEditDeposit(registration: Registration, files: File[] = []) {
    const current = getDepositDue(registration, getMarathon(registration))
    const input = prompt(
      `Total deposit received from ${formatUserName(getProfile(registration))}, in ${registration.packagePriceCurrency}:`,
      current.toString(),
    )
    if (input === null) return
    const amount = Number(input.trim())
    if (input.trim() === '' || !(amount >= 0)) {
      toast.error('Enter the amount received.')
      return
    }
    if (amount === current && files.length === 0) return
    setDecidingKey(`${registration.id}-deposit`)
    try {
      await updateApprovedDeposit(registration, amount, files)
      toast.success(registration.finalInvoice ? 'Deposit updated. Edit the final invoice to bill the change.' : 'Deposit updated.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setDecidingKey(null)
    }
  }

  async function handleRemind(registration: Registration, only?: PendingActionStep) {
    const marathon = getMarathon(registration)
    const step = only ?? getPendingActionStep(registration, marathon, { deferTerms: true })
    if (!step) return
    const name = formatUserName(getProfile(registration))
    const text = prompt(`Remind ${name} by email and push:`, getPendingActionReminder(step, registration, marathon))?.trim()
    if (!text) return
    setDecidingKey(`${registration.id}-remind`)
    try {
      await sendReminder(registration.id, text)
      toast.success(`Reminder sent to ${name}.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setDecidingKey(null)
    }
  }

  // The actions this registration's status allows, shown in its BookingDetailDialog.
  function renderActions(registration: Registration) {
    return (
      <>
        {registration.status === 'queued' && (
          <>
            <Button onClick={() => setOfferRegistrationId(registration.id)}>Offer</Button>
            <Button
              variant="destructive"
              loading={decidingKey === `${registration.id}-rejected`}
              onClick={() => handleReject(registration.id)}
            >
              Reject
            </Button>
          </>
        )}
        {registration.status === 'accepted' && (
          <Button
            variant="outline"
            loading={decidingKey === `${registration.id}-accept-offer`}
            onClick={() => handleAcceptOfferForThem(registration)}
          >
            Accept Offer for Them
          </Button>
        )}
        {['deposit_paid', 'final_invoiced', 'confirmed'].includes(registration.status) && (
          <Button onClick={() => setInvoiceRegistrationId(registration.id)}>
            {registration.status === 'confirmed'
              ? 'Additional Invoice'
              : registration.finalInvoice
                ? 'Edit Final Invoice'
                : 'Final Invoice'}
          </Button>
        )}
        {(registration.status === 'accepted' ||
          (hasChosenPackage(registration) && !['rejected', 'cancelled'].includes(registration.status))) && (
          <Button
            variant="outline"
            title={registration.packageName}
            onClick={() => setPackageRegistrationId(registration.id)}
          >
            Change Package
          </Button>
        )}
        {registration.status === 'cancelled' && !registration.transferredTo && (
          <Button
            loading={decidingKey === `${registration.id}-restore`}
            onClick={() => handleRestore(registration)}
          >
            Restore Booking
          </Button>
        )}
        {getRunnerCount(registration, getMarathon(registration)) > 1 &&
          !['rejected', 'cancelled'].includes(registration.status) && (
            <Button variant="outline" onClick={() => setRunnersRegistrationId(registration.id)}>
              {runnersButtonLabel(registration, getMarathon(registration))}
            </Button>
          )}
        {isOnSharedPackage(registration) && !['rejected', 'cancelled'].includes(registration.status) && (
          <Button variant="outline" onClick={() => setRemoveRunnerRegistrationId(registration.id)}>
            Remove Runner
          </Button>
        )}
        {isOnSharedPackage(registration) &&
          !registration.finalInvoice &&
          ['terms_accepted', 'payment_rejected', 'deposit_paid'].includes(registration.status) && (
            <Button
              variant="outline"
              loading={decidingKey === `${registration.id}-shared-deposit`}
              onClick={() => handleSharedDeposit(registration)}
            >
              Apply Shared Deposit
            </Button>
          )}
        {['terms_accepted', 'payment_rejected', 'final_invoiced'].includes(registration.status) && (
          <FileUploadButton
            variant="outline"
            accept="image/*,application/pdf"
            multiple
            onFiles={(files) => handleSlipUpload(registration, files)}
          >
            {registration.finalInvoice ? 'Upload Balance Slip' : 'Upload Deposit Slip'}
          </FileUploadButton>
        )}
        {!['rejected', 'cancelled'].includes(registration.status) && (
          <Button
            variant="outline"
            loading={decidingKey === `${registration.id}-credit`}
            title={registration.credit?.reason}
            onClick={() => handleSetCredit(registration)}
          >
            {registration.credit
              ? `Credit: ${registration.packagePriceCurrency} ${registration.credit.amount.toLocaleString()}`
              : 'Set Credit'}
          </Button>
        )}
        {registration.depositPaidAt && !['rejected', 'cancelled'].includes(registration.status) && (
          <>
            <Button
              variant="outline"
              loading={decidingKey === `${registration.id}-deposit`}
              onClick={() => handleEditDeposit(registration)}
            >
              Edit Deposit
            </Button>
            <FileUploadButton
              variant="outline"
              accept="image/*,application/pdf"
              multiple
              onFiles={(files) => handleEditDeposit(registration, files)}
            >
              Add Deposit Slip
            </FileUploadButton>
          </>
        )}
        {registration.status === 'payment_submitted' && (
          <Button variant="outline" onClick={() => setPaymentsRegistrationId(registration.id)}>
            Review Payment
          </Button>
        )}
        {getPendingActionStep(registration, getMarathon(registration), { deferTerms: true }) && (
          <Button
            variant="outline"
            loading={decidingKey === `${registration.id}-remind`}
            onClick={() => handleRemind(registration)}
          >
            Send Reminder
          </Button>
        )}
        {registration.transferTermsAcceptedAt === null &&
          !['rejected', 'cancelled'].includes(registration.status) &&
          getPendingActionStep(registration, getMarathon(registration), { deferTerms: true }) !== 'transfer_terms' && (
            <Button
              variant="outline"
              loading={decidingKey === `${registration.id}-remind`}
              onClick={() => handleRemind(registration, 'transfer_terms')}
            >
              Remind T&C
            </Button>
          )}
        {(EXTENDABLE_STATUSES as string[]).includes(registration.status) && !registration.partOf?.awaitingLead && (
          <Button variant="outline" onClick={() => setExtendRegistrationId(registration.id)}>
            Extend Due Date
          </Button>
        )}
        {TRANSFERABLE_STATUSES.includes(registration.status) && (
          <Button variant="outline" onClick={() => setTransferRegistrationId(registration.id)}>
            Transfer Slot
          </Button>
        )}
        {/* Blocked server-side too (transferRegistration) so it can't race confirmPayment. */}
        {registration.status === 'payment_submitted' && (
          <div className="flex flex-col gap-1">
            <Button variant="outline" disabled aria-describedby={`transfer-note-${registration.id}`}>
              Transfer Slot
            </Button>
            <p id={`transfer-note-${registration.id}`} className="text-muted-foreground text-xs">
              A payment is pending review — approve or reject it before transferring this slot.
            </p>
          </div>
        )}
        <Button variant="outline" onClick={() => setChatRegistrationId(registration.id)}>
          Chat
        </Button>
        {(isOverdue(registration) || ((registration.depositPaidAt || registration.status === 'confirmed') && canCancelRegistration(registration))) && (
          <Button
            variant="destructive"
            loading={decidingKey === `${registration.id}-cancelled`}
            onClick={() => handleCancel(registration)}
          >
            Cancel Booking
          </Button>
        )}
      </>
    )
  }

  const dialogs = (
    <>
      {detailRegistration && (
        <BookingDetailDialog
          registration={detailRegistration}
          marathon={getMarathon(detailRegistration)}
          profile={getProfile(detailRegistration)}
          queueNumber={queueNumbers?.get(detailRegistration.id)}
          runnerTabs={packageBookings.map((r) => ({
            id: r.id,
            label: `Runner ${r.partOf?.runner ?? 1} · ${formatUserName(getProfile(r))}`,
          }))}
          onOpenRunner={setDetailRegistrationId}
          onClose={() => setDetailRegistrationId(null)}
          actions={renderActions(detailRegistration)}
        />
      )}
      <OfferChatDialog
        registration={offerRegistration}
        marathon={(offerRegistration && getMarathon(offerRegistration)) ?? null}
        profile={offerRegistration ? getProfile(offerRegistration) : undefined}
        onClose={() => setOfferRegistrationId(null)}
      />
      {chatRegistration && adminUid && (
        <BookingChatDialog
          registration={chatRegistration}
          marathonTitle={getMarathon(chatRegistration)?.title ?? 'Booking'}
          viewerId={adminUid}
          viewerRole="admin"
          otherPartyLabel={formatUserName(getProfile(chatRegistration))}
          onClose={() => setChatRegistrationId(null)}
        />
      )}
      {packageRegistration && (
        <ChangePackageDialog
          registration={packageRegistration}
          marathon={getMarathon(packageRegistration) ?? null}
          leadEmail={getProfile(packageRegistration)?.email}
          onClose={() => setPackageRegistrationId(null)}
        />
      )}
      {removeRunnerRegistration && (
        <RemoveRunnerDialog
          registration={removeRunnerRegistration}
          marathon={getMarathon(removeRunnerRegistration) ?? null}
          onClose={() => setRemoveRunnerRegistrationId(null)}
        />
      )}
      {runnersRegistration && (
        <EditRunnersDialog
          registration={runnersRegistration}
          marathon={getMarathon(runnersRegistration)}
          leadEmail={getProfile(runnersRegistration)?.email}
          editedBy="admin"
          onClose={() => setRunnersRegistrationId(null)}
        />
      )}
      {paymentsRegistration && (
        <PaymentProofsDialog
          registration={paymentsRegistration}
          registrantName={formatUserName(getProfile(paymentsRegistration))}
          marathon={getMarathon(paymentsRegistration)}
          review
          onClose={() => setPaymentsRegistrationId(null)}
        />
      )}
      {extendRegistration && (
        <ExtendDueDateDialog
          registration={extendRegistration}
          marathon={getMarathon(extendRegistration)}
          onClose={() => setExtendRegistrationId(null)}
        />
      )}
      {transferRegistration && (
        <TransferSlotDialog
          registration={transferRegistration}
          registrantName={formatUserName(getProfile(transferRegistration))}
          onClose={() => setTransferRegistrationId(null)}
        />
      )}
      {invoiceRegistration && (
        <FinalInvoiceDialog
          registration={invoiceRegistration}
          marathon={getMarathon(invoiceRegistration) ?? null}
          onClose={() => setInvoiceRegistrationId(null)}
        />
      )}
    </>
  )

  return { openDetail: setDetailRegistrationId, dialogs }
}
