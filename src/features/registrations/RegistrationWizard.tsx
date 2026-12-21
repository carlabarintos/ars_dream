import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2Icon, ChevronLeftIcon, ChevronRightIcon, DownloadIcon, X } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getFriendlyErrorMessage } from '@/lib/friendly-error'
import { cn, formatPackagePrice } from '@/lib/utils'
import { formatTransferParty, type Marathon, type QuestionAnswer, type Registration } from '@/types'

import { useAuthStore } from '@/features/auth/auth-store'
import { formatUserName, useAllUsers } from '@/features/auth/use-user-profiles'

import {
  acceptTransferTerms,
  addProofOfPayment,
  submitFinalPayment,
  submitPassportPhoto,
  submitProofOfPayment,
  uploadPassportPhoto,
  type UploadedPassport,
  submitQuestionnaireAnswers,
  submitTermsAndConditions,
} from './api'
import { BookingDocumentFrame, UploadedFileButton } from './BookingDocumentDialog'
import { ExtraPassports } from './ExtraPassports'
import { ConfirmPassportDialog } from './PassportDetails'
import { focusQuestion, QuestionField } from './QuestionField'
import { getBookingDocuments, downloadBookingDocument } from './booking-documents'
import {
  getFinalInvoiceBalance,
  getOfferedPackages,
  describePartOf,
  getBannerUrl,
  getNextQuestionnaire,
  getNextRunner,
  getPendingActionStep,
  getQuestionnaires,
  getRunners,
  hasRepeatedEmail,
  isLeadEmail,
  runnerPrefix,
  isOnFinalInvoice,
  isContentOnly,
  isQuestionAnswered,
  splitIntoPages,
  isValidEmail,
} from './registration-flow'
import { getStepDueDate, packageDepositLabel, runnerShare } from '../../../functions/src/email-template'

export function RegistrationWizard({
  registration,
  marathon,
  onClose,
  initialQuestionnaire,
}: {
  registration: Registration
  marathon: Marathon | undefined
  onClose: () => void
  /** Opens straight onto this named questionnaire (e.g. from its link on the booking timeline). */
  initialQuestionnaire?: string
}) {
  const profile = useAuthStore((state) => state.profile)
  const [files, setFiles] = useState<File[]>([])
  const [passportFile, setPassportFile] = useState<File | null>(null)
  const [uploadedPassport, setUploadedPassport] = useState<UploadedPassport | null>(null)
  const runners = getRunners(registration, marathon)
  // Which runner the passport/questionnaire step is for — the lead fills in every runner on a multi-runner package.
  const [runner, setRunner] = useState(() =>
    getPendingActionStep(registration, marathon, { deferTerms: true }) === 'passport'
      ? getNextRunner(registration, marathon, 'passport')
      : getNextRunner(registration, marathon, 'questionnaire', initialQuestionnaire),
  )
  const prefix = runnerPrefix(runner, runners.length, runners[runner]?.name)
  const answersToValues = (answers: QuestionAnswer[] | undefined) =>
    Object.fromEntries((answers ?? []).map((answer) => [answer.questionId, answer.value]))
  const [answerValues, setAnswerValues] = useState<Record<string, string>>(() => answersToValues(runners[runner]?.answers))
  // Submitted answers are read-only.
  const lockedAnswers = runners[runner]?.answers ?? []
  const isLocked = (questionId: string) => lockedAnswers.some((answer) => answer.questionId === questionId)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [finalTermsAccepted, setFinalTermsAccepted] = useState(false)
  const offeredPackages = getOfferedPackages(registration, marathon)
  const [chosenPackageId, setChosenPackageId] = useState(() =>
    offeredPackages.length === 1 ? offeredPackages[0].id : registration.packageId,
  )
  const [chosenAddOnIds, setChosenAddOnIds] = useState<string[]>(() =>
    (registration.selectedAddOns ?? []).map((addOn) => addOn.addOnId),
  )
  const chosenPackage = offeredPackages.find((pkg) => pkg.id === chosenPackageId)
  // Runners 2+ on a multi-runner package: the lead enters their email, which gets CC'd on the booking's emails.
  const [companionInfo, setCompanionInfo] = useState<{ name: string; email: string }[]>(() =>
    (registration.companions ?? registration.suggestedCompanions ?? []).map((c) => ({ name: c.name ?? '', email: c.email ?? '' })),
  )
  const companionsNeeded = registration.partOf ? 0 : Math.max((chosenPackage?.runnerCount ?? 1) - 1, 0)
  const companionRows = Array.from({ length: companionsNeeded }, (_, i) => companionInfo[i])
  const companionsValid =
    companionRows.every((c) => c && isValidEmail(c.email) && !isLeadEmail(c.email, profile?.email)) &&
    !hasRepeatedEmail(companionRows.filter(Boolean))
  const setCompanionEmail = (index: number, email: string) =>
    setCompanionInfo((rows) => {
      const next = [...rows]
      for (let i = 0; i <= index; i++) next[i] ??= { name: '', email: '' }
      // A different email is a different person, so a name kept from an earlier entry no longer applies.
      next[index] = { name: '', email }
      return next
    })
  // Mandatory add-ons are always included, whatever was toggled.
  const chosenAddOns = (chosenPackage?.addOns ?? []).filter(
    (addOn) => addOn.mandatory || chosenAddOnIds.includes(addOn.id),
  )
  const chosenTotal =
    (chosenPackage ? runnerShare(chosenPackage) : 0) + chosenAddOns.reduce((sum, addOn) => sum + addOn.priceAmount, 0)
  const chosenDeposit = Math.min(chosenPackage?.depositAmount ?? 0, chosenTotal)

  const items = marathon?.questions ?? []
  const questionnaires = getQuestionnaires(marathon)
  const [openQuestionnaire, setOpenQuestionnaire] = useState<string | null>(
    () =>
      initialQuestionnaire ??
      getNextQuestionnaire(registration, marathon) ??
      (questionnaires.length === 1 ? questionnaires[0].name : null),
  )
  const activeItems = questionnaires.find((q) => q.name === openQuestionnaire)?.questions ?? []
  const pages = splitIntoPages(activeItems)
  const [page, setPage] = useState(0)
  const pageItems = pages[page] ?? []
  const questionnaireTop = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<string | null>(null)

  // A new page starts at the top, unless it was opened to show a required item left blank.
  useEffect(() => {
    if (pendingFocus.current) focusQuestion(pendingFocus.current)
    else questionnaireTop.current?.closest('[role="dialog"]')?.scrollTo({ top: 0 })
    pendingFocus.current = null
  }, [page])

  function showMissing(id: string) {
    const target = pages.findIndex((items) => items.some((item) => item.id === id))
    toast.error('Please complete all required items.')
    if (target === page || target < 0) return focusQuestion(id)
    pendingFocus.current = id
    setPage(target)
  }
  const [deferTerms, setDeferTerms] = useState(false)
  const pendingStep = getPendingActionStep(registration, marathon, { deferTerms })
  const canDeferTerms = getPendingActionStep(registration, marathon, { deferTerms: true }) !== 'transfer_terms'
  const step = initialQuestionnaire
    ? 'questionnaire'
    : pendingStep ??
    (registration.status === 'payment_submitted'
      ? isOnFinalInvoice(registration)
        ? 'final_payment'
        : 'payment'
      : 'done')
  const isFinal = step === 'final_payment'
  // T&C are accepted with the first balance submission; a resubmit after rejection doesn't re-ask.
  const needsFinalTerms = registration.status === 'final_invoiced'
  // On a fresh final invoice, proofOfPaymentUrls still holds the already-approved payment's proof (kept in depositProofUrls) — not a submission to replace.
  const currentProofs = needsFinalTerms ? [] : registration.proofOfPaymentUrls
  const [paymentReference, setPaymentReference] = useState(() =>
    needsFinalTerms ? '' : (registration.paymentReference ?? ''),
  )
  const finalBalance = getFinalInvoiceBalance(registration)
  // The office-template invoice the registrant was emailed; shown in full on wider screens, the compact summary below on phones.
  const invoiceDocument = getBookingDocuments(registration, marathon, profile).find(
    (document) => document.label === (isFinal ? 'Final Invoice' : 'Invoice'),
  )
  const canSubmitPayment =
    ((files.length > 0 && paymentReference.trim() !== '') || (isFinal && finalBalance <= 0)) &&
    (!needsFinalTerms || finalTermsAccepted)

  const total =
    registration.packagePriceAmount +
    (registration.selectedAddOns ?? []).reduce((sum, addOn) => sum + addOn.priceAmount, 0)
  // Before acceptance the package isn't on the registration yet — use the one being picked.
  const deposit =
    step === 'terms'
      ? chosenDeposit
      : Math.min(marathon?.packages?.find((p) => p.id === registration.packageId)?.depositAmount ?? 0, total)
  // An admin-set credit comes off the deposit first, then the balance (same as buildInvoiceEmail).
  const credit = Math.min(registration.credit?.amount ?? 0, total)
  const depositDue = deposit > 0 ? Math.max(deposit - credit, 0) : 0
  const money = (amount: number) => `${registration.packagePriceCurrency} ${amount.toLocaleString()}`
  const formatDue = (date: Date) =>
    date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  const dueDate = (date: Date | undefined) => (date ? ` · due ${formatDue(date)}` : '')
  const offerAcceptanceDeadline = getStepDueDate(registration, marathon, 'accepted')
  // Only relevant when the package has a deposit; defaults to 1 day.
  const depositDueDays = deposit > 0 ? (marathon?.depositDueDays ?? 1) : undefined
  const depositDeadline = depositDueDays ? getStepDueDate(registration, marathon, 'terms_accepted') : undefined

  async function handleSubmitTerms() {
    if (!chosenPackage) {
      toast.error('Please choose a package.')
      return
    }
    setIsSubmitting(true)
    try {
      await submitTermsAndConditions(
        registration.id,
        chosenPackage,
        chosenAddOns,
        companionInfo.slice(0, companionsNeeded).map((c) => ({ name: c.name.trim(), email: c.email.trim() })),
      )
      toast.success(
        registration.partOf?.awaitingLead
          ? `Thanks! Your invoice follows once ${registration.partOf.leadName} accepts too.`
          : 'Thanks! Next: submit your proof of payment.',
      )
      onClose()
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'terms'))
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleAcceptTransferTerms() {
    setIsSubmitting(true)
    try {
      await acceptTransferTerms(registration.id)
      toast.success(registration.partOf ? 'Thanks! Next: pay your deposit.' : 'Thanks! The slot is now yours.')
      onClose()
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'terms'))
    } finally {
      setIsSubmitting(false)
    }
  }

  function goToPage(next: number) {
    const missing = next > page && pageItems.find((item) => item.required && !isLocked(item.id) && !isQuestionAnswered(item, answerValues[item.id]))
    if (missing) return showMissing(missing.id)
    setPage(next)
  }

  async function handleSubmitAnswers() {
    const missingRequired = activeItems.find(
      (item) => item.required && !isQuestionAnswered(item, answerValues[item.id]),
    )
    if (missingRequired) return showMissing(missingRequired.id)
    const answers: QuestionAnswer[] = [
      ...lockedAnswers,
      ...activeItems
        .filter((item) => !isLocked(item.id) && isQuestionAnswered(item, answerValues[item.id]))
        .map((item) => ({
          questionId: item.id,
          label: item.label,
          value: item.type === 'bool' ? (answerValues[item.id] === 'Yes' ? 'Yes' : 'No') : answerValues[item.id],
        })),
    ]
    setIsSubmitting(true)
    try {
      await submitQuestionnaireAnswers(registration, runner, answers)
      setPage(0)
      const answered = new Set(answers.map((answer) => answer.questionId))
      const remaining = questionnaires.filter((q) => !q.questions.some((item) => answered.has(item.id)))
      const nextRunner = runners.findIndex(
        (r, i) => i > runner && questionnaires.some((q) => !q.questions.some((item) => (r.answers ?? []).some((a) => a.questionId === item.id))),
      )
      if (remaining.length > 0) {
        toast.success(`Thanks! Next: ${prefix}${remaining[0].name}.`)
        setOpenQuestionnaire(null)
      } else if (nextRunner !== -1) {
        toast.success(`Thanks! Next: Runner ${nextRunner + 1}.`)
        setRunner(nextRunner)
        setAnswerValues(answersToValues(runners[nextRunner].answers))
        setOpenQuestionnaire(questionnaires.length === 1 ? questionnaires[0].name : null)
      } else {
        toast.success(registration.status === 'confirmed' ? 'Thanks! Your booking is complete.' : 'Thanks! Your answers are in.')
        onClose()
      }
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'terms'))
    } finally {
      setIsSubmitting(false)
    }
  }

  // Missing if the booking moved to a multi-runner package after the offer was accepted.
  const needsRunnerContact = runner > 0 && !(runners[runner]?.name && runners[runner]?.email)
  const runnerContact = companionInfo[runner - 1]
  const runnerContactValid =
    !needsRunnerContact ||
    (!!runnerContact?.name.trim() && isValidEmail(runnerContact.email) && !isLeadEmail(runnerContact.email, profile?.email))

  async function handleUploadPassport() {
    if (!passportFile || !runnerContactValid) return
    setIsSubmitting(true)
    try {
      setUploadedPassport(await uploadPassportPhoto(registration, passportFile))
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'payment'))
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleSavePassport(photo: UploadedPassport) {
    try {
      await submitPassportPhoto(
        registration,
        runner,
        photo,
        needsRunnerContact ? { name: runnerContact!.name.trim(), email: runnerContact!.email.trim() } : {},
      )
      setUploadedPassport(null)
      const nextRunner = runners.findIndex((r, i) => i > runner && !r.passportPhotoUrl)
      if (nextRunner !== -1) {
        toast.success(`Passport uploaded. Next: Runner ${nextRunner + 1}.`)
        setRunner(nextRunner)
        setPassportFile(null)
        return
      }
      toast.success(
        items.length
          ? 'Passport uploaded. Next: the questionnaire.'
          : registration.status === 'confirmed'
            ? 'Thanks! Your booking is complete.'
            : 'Thanks! Your passport is in.',
      )
      onClose()
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'payment'))
    }
  }

  async function handleSubmitPayment() {
    if (!canSubmitPayment) return
    setIsSubmitting(true)
    try {
      await (registration.status === 'payment_submitted'
        ? addProofOfPayment(registration, files, paymentReference.trim())
        : isFinal
          ? submitFinalPayment(registration, files, paymentReference.trim())
          : submitProofOfPayment(registration.id, files, paymentReference.trim()))
      toast.success('Proof of payment submitted. An admin will review it shortly.')
      onClose()
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'payment'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl sm:max-w-3xl grid-cols-[minmax(0,1fr)] overflow-x-hidden overflow-y-auto p-5 sm:p-8">
        <DialogHeader>
          <DialogTitle className="px-6 sm:px-0 sm:pr-6">{marathon?.title ?? 'Complete Your Registration'}</DialogTitle>
          <DialogDescription>
            {step === 'transfer_terms'
              ? registration.partOf
                ? `You're Runner ${registration.partOf.runner} on ${registration.partOf.leadName}'s ${registration.partOf.packageName} package. Accept the terms & conditions before your final payment.`
                : `${registration.transferredFrom ? formatTransferParty(registration.transferredFrom) : 'Another registrant'}'s slot has been transferred to you, together with the payments made so far.`
              : step === 'terms'
              ? registration.partOf
                ? `${describePartOf(registration.partOf)}. Choose any add-ons, then review and accept the terms & conditions.`
                : "You've received an offer! Choose your package, then review and accept the terms & conditions."
              : step === 'payment'
                ? 'Your invoice is below. Send payment using the instructions, then upload your proof of payment.'
                : isFinal
                  ? 'Your final invoice is below. Pay the balance using the instructions, then upload your proof of payment.'
                  : step === 'passport'
                    ? runners.length > 1
                      ? `Your slots are locked in. Upload a clear photo of Runner ${runner + 1}'s passport bio page (the page with their photo and details).`
                      : 'Your slot is locked in. Upload a clear photo of your passport bio page (the page with your photo and details).'
                    : step === 'questionnaire'
                      ? openQuestionnaire
                        ? `${prefix}${openQuestionnaire}`
                        : `${prefix}Your slot is locked in. Please answer each questionnaire below.`
                      : ''}
          </DialogDescription>
        </DialogHeader>

        {step === 'transfer_terms' && (
          <div className="flex flex-col gap-4">
            <p className="text-sm">
              {registration.packageName} package
              {registration.selectedAddOns?.length ? ` + ${registration.selectedAddOns.map((a) => a.name).join(', ')}` : ''}. Your
              invoices and receipts are on your booking timeline.
            </p>
            <div className="flex items-start gap-2">
              <Checkbox
                id="transfer-terms"
                checked={finalTermsAccepted}
                onCheckedChange={(v) => setFinalTermsAccepted(v === true)}
              />
              <Label htmlFor="transfer-terms" className="block leading-snug font-normal">
                I agree to the{' '}
                <Link to="/terms" target="_blank" className="text-primary underline underline-offset-2">
                  Terms & Conditions
                </Link>{' '}
                for this booking{runners.length > 1 ? `, on behalf of all ${runners.length} runners in it` : ''}.
              </Label>
            </div>
            <DialogFooter>
              {canDeferTerms ? (
                <Button variant="outline" onClick={() => setDeferTerms(true)}>
                  Do This Later
                </Button>
              ) : (
                <Button variant="outline" onClick={onClose}>
                  Cancel
                </Button>
              )}
              <Button disabled={!finalTermsAccepted} loading={isSubmitting} onClick={handleAcceptTransferTerms}>
                {registration.partOf ? 'Accept & Continue' : 'Accept & Take Over Slot'}
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 'terms' && (
          <div className="flex flex-col gap-4">
            {(offerAcceptanceDeadline || depositDueDays) && (
              <div className="bg-muted/50 flex flex-col gap-1 rounded-md border border-border p-3 text-sm">
                {offerAcceptanceDeadline && (
                  <p>
                    Accept this offer by{' '}
                    <span className="font-semibold">
                      {offerAcceptanceDeadline.toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                    {' '}— after that it's cancelled automatically.
                  </p>
                )}
                {depositDueDays && (
                  <p>
                    Deposit due within{' '}
                    <span className="font-semibold">
                      {depositDueDays} day{depositDueDays === 1 ? '' : 's'}
                    </span>{' '}
                    of accepting this offer
                  </p>
                )}
              </div>
            )}
            <div className="flex flex-col gap-2">
              <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">Choose your package</p>
              {offeredPackages.length === 0 && (
                <p className="text-muted-foreground text-sm">
                  The packages in this offer are no longer available — please message us so we can update it.
                </p>
              )}
              {offeredPackages.map((pkg) => {
                const isChosen = pkg.id === chosenPackageId
                return (
                  <div
                    key={pkg.id}
                    className={cn(
                      'rounded-md border border-border p-3 text-sm',
                      isChosen && 'border-primary ring-primary/25 ring-2',
                    )}
                  >
                    <button
                      type="button"
                      aria-pressed={isChosen}
                      onClick={() => setChosenPackageId(pkg.id)}
                      className="flex w-full items-start justify-between gap-3 text-left"
                    >
                      <span className="font-semibold">
                        {pkg.name}
                        {(pkg.runnerCount ?? 1) > 1 && (
                          <span className="text-muted-foreground block text-xs font-normal">
                            For {pkg.runnerCount} runners — each pays {pkg.priceCurrency} {runnerShare(pkg).toLocaleString()} and has their own invoices, T&amp;C and passport
                          </span>
                        )}
                      </span>
                      <span className="text-right tabular-nums">
                        <span className="font-semibold">{formatPackagePrice(pkg.priceCurrency, pkg.priceAmount)}</span>
                        {pkg.depositAmount ? (
                          <span className="text-muted-foreground block text-xs">
                            {packageDepositLabel(pkg)}
                          </span>
                        ) : null}
                      </span>
                    </button>
                    {isChosen && (pkg.addOns ?? []).length > 0 && (
                      <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
                        {pkg.addOns!.map((addOn) => (
                          <div key={addOn.id} className="flex items-center gap-2">
                            <Checkbox
                              id={`wizard-addon-${addOn.id}`}
                              checked={addOn.mandatory || chosenAddOnIds.includes(addOn.id)}
                              disabled={addOn.mandatory}
                              onCheckedChange={(v) =>
                                setChosenAddOnIds((ids) =>
                                  v === true ? [...ids, addOn.id] : ids.filter((id) => id !== addOn.id),
                                )
                              }
                            />
                            <Label htmlFor={`wizard-addon-${addOn.id}`} className="flex-1 text-sm font-normal">
                              {addOn.name}
                              {addOn.mandatory && <span className="text-muted-foreground text-xs">(required)</span>}
                            </Label>
                            <span className="text-muted-foreground text-xs">
                              +{pkg.priceCurrency} {addOn.priceAmount.toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
              {chosenPackage && (
                <div className="bg-muted/50 flex flex-col gap-1 rounded-md border border-border p-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total</span>
                    <span className="font-semibold">
                      {chosenPackage.priceCurrency} {chosenTotal.toLocaleString()}
                    </span>
                  </div>
                  {chosenDeposit > 0 && (
                    <div className="flex justify-between">
                      <span>Down payment due after accepting</span>
                      <span className="font-semibold">
                        {chosenPackage.priceCurrency} {chosenDeposit.toLocaleString()}
                      </span>
                    </div>
                  )}
                </div>
              )}
              {Array.from({ length: companionsNeeded }, (_, i) => (
                <CompanionFields
                  key={i}
                  runner={i + 1}
                  value={companionInfo[i]}
                  leadEmail={profile?.email}
                  onChange={(email) => setCompanionEmail(i, email)}
                />
              ))}
              {hasRepeatedEmail(companionRows.filter(Boolean)) && (
                <p className="text-destructive text-xs" role="alert">
                  Each runner needs their own email.
                </p>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button loading={isSubmitting} disabled={!chosenPackage || !companionsValid} onClick={handleSubmitTerms}>
                Accept Offer
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 'passport' && (
          <div className="flex flex-col gap-4">
            {needsRunnerContact && (
              <CompanionFields
                runner={runner}
                value={runnerContact}
                leadEmail={profile?.email}
                onChange={(email) => setCompanionEmail(runner - 1, email)}
              />
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="passport">{prefix}Passport bio page photo</Label>
              <Input
                key={runner}
                id="passport"
                type="file"
                accept="image/*"
                onChange={(e) => setPassportFile(e.target.files?.[0] ?? null)}
              />
              <p className="text-muted-foreground text-xs">
                Make sure all four corners are visible and the text is readable, with no glare. Your passport should be
                valid for at least 6 months after the event.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Other ID (optional)</Label>
              <p className="text-muted-foreground text-xs">
                Not Filipino, or hold more than one passport? Add your residency card, second passport or certificates here.
              </p>
              <ExtraPassports registration={registration} editable />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button disabled={!passportFile || !runnerContactValid} loading={isSubmitting} onClick={handleUploadPassport}>
                Upload Passport
              </Button>
            </DialogFooter>
            <ConfirmPassportDialog
              photo={uploadedPassport}
              marathon={marathon}
              onClose={() => setUploadedPassport(null)}
              onConfirm={handleSavePassport}
            />
          </div>
        )}

        {step === 'questionnaire' && openQuestionnaire == null && (
          <div className="flex flex-col gap-2">
            {questionnaires.map((questionnaire) => {
              const isDone = questionnaire.questions.some((item) => isLocked(item.id))
              return (
                <Button
                  key={questionnaire.name}
                  variant="outline"
                  className="h-auto justify-between py-3"
                  onClick={() => {
                    setOpenQuestionnaire(questionnaire.name)
                    setPage(0)
                  }}
                >
                  <span className="flex items-center gap-2 text-left whitespace-normal">
                    {isDone && <CheckCircle2Icon className="text-primary size-4 shrink-0" />}
                    {questionnaire.name}
                  </span>
                  <span className="text-muted-foreground flex items-center gap-1 text-xs">
                    {isDone ? 'Answered' : 'Answer'}
                    <ChevronRightIcon className="size-4" />
                  </span>
                </Button>
              )
            })}
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 'questionnaire' && openQuestionnaire != null && (
          <div ref={questionnaireTop} className="flex flex-col gap-4">
            {questionnaires.length > 1 && (
              <Button
                variant="link"
                size="sm"
                className="h-auto self-start p-0"
                onClick={() => {
                  setOpenQuestionnaire(null)
                  setPage(0)
                }}
              >
                <ChevronLeftIcon />
                All questionnaires
              </Button>
            )}
            {getBannerUrl(activeItems) && (
              <img src={getBannerUrl(activeItems)} alt="" className="w-full rounded-lg border border-border" />
            )}
            {pages.length > 1 && (
              <p className="text-muted-foreground text-xs">
                Page {page + 1} of {pages.length}
              </p>
            )}
            {pageItems.map((item) => (
              <QuestionField
                key={item.id}
                question={item}
                disabled={isLocked(item.id)}
                value={answerValues[item.id]}
                onChange={(value) => setAnswerValues((values) => ({ ...values, [item.id]: value }))}
              />
            ))}
            <DialogFooter>
              {page > 0 ? (
                <Button variant="outline" onClick={() => setPage(page - 1)}>
                  <ChevronLeftIcon />
                  Back
                </Button>
              ) : (
                <Button variant="outline" onClick={onClose}>
                  Cancel
                </Button>
              )}
              {page < pages.length - 1 ? (
                <Button onClick={() => goToPage(page + 1)}>
                  Next
                  <ChevronRightIcon />
                </Button>
              ) : (
                activeItems.some((item) => !isContentOnly(item.type) && !isLocked(item.id)) && (
                  <Button loading={isSubmitting} onClick={handleSubmitAnswers}>
                    Submit Answers
                  </Button>
                )
              )}
            </DialogFooter>
          </div>
        )}

        {(step === 'payment' || isFinal) && (
          <div className="flex flex-col gap-4">
            {registration.status === 'payment_rejected' && registration.adminNote && (
              <div className="border-destructive/40 bg-destructive/10 rounded-md border p-3 text-sm">
                Your previous submission was rejected: {registration.adminNote}
              </div>
            )}
            {registration.status === 'payment_submitted' && (
              <div className="bg-muted/50 rounded-md border border-border p-3 text-sm">
                Your proof of payment is under review. You can still add more slips below, e.g. if you paid in several transfers.
              </div>
            )}
            {invoiceDocument && (
              <div className="hidden flex-col gap-2 sm:flex">
                <BookingDocumentFrame document={invoiceDocument} />
                <Button
                  variant="outline"
                  className="w-fit"
                  onClick={() => downloadBookingDocument(invoiceDocument, marathon?.title)}
                >
                  <DownloadIcon />
                  Download {invoiceDocument.label}
                </Button>
              </div>
            )}
            {isFinal ? (
              <div
                className={cn(
                  'flex flex-col gap-1 rounded-md border border-border p-3 text-sm',
                  invoiceDocument && 'sm:hidden',
                )}
              >
                <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">Final Invoice</p>
                {registration.finalInvoice?.items.map((item, index) => (
                  <div key={index} className="flex justify-between gap-3">
                    <span className="text-muted-foreground">{item.label}</span>
                    <span className="tabular-nums">
                      {item.amount < 0 ? '−' : ''}
                      {money(Math.abs(item.amount))}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between border-t border-border pt-1">
                  <span>
                    Balance due
                    {dueDate(getStepDueDate(registration, marathon, 'final_invoiced'))}
                  </span>
                  <span className="font-semibold">{money(finalBalance)}</span>
                </div>
              </div>
            ) : (
              <div
                className={cn(
                  'flex flex-col gap-1 rounded-md border border-border p-3 text-sm',
                  invoiceDocument && 'sm:hidden',
                )}
              >
                <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">Invoice</p>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total</span>
                  <span className="font-semibold">{money(total)}</span>
                </div>
                {credit > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{registration.credit!.label}</span>
                    <span className="font-semibold">−{money(credit)}</span>
                  </div>
                )}
                {deposit > 0 && (
                  <div className="flex justify-between">
                    <span>Deposit{dueDate(depositDeadline)}</span>
                    <span className="font-semibold">{money(depositDue)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>
                    {deposit > 0 ? 'Remaining balance' : 'Amount due'}
                    {dueDate(marathon?.balanceDeadline?.toDate())}
                  </span>
                  <span className="font-semibold">{money(total - credit - depositDue)}</span>
                </div>
              </div>
            )}
            {marathon?.paymentInstructions?.trim() && (
              <div className="text-muted-foreground rounded-md border border-border p-3 text-sm whitespace-pre-line">
                {marathon.paymentInstructions}
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="proof">Upload proof of payment (receipts/screenshots)</Label>
              {currentProofs.length > 0 && (
                <div className="flex flex-col gap-1">
                  {currentProofs.map((url, index) => (
                    <UploadedFileButton
                      key={url}
                      url={url}
                      label="Your proof of payment"
                      className="text-primary w-fit text-sm underline underline-offset-2"
                    >
                      View current submission {currentProofs.length > 1 ? index + 1 : ''}
                    </UploadedFileButton>
                  ))}
                </div>
              )}
              {files.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {files.map((file, index) => (
                    <li
                      key={`${file.name}-${file.lastModified}-${index}`}
                      className="bg-muted/50 flex items-center justify-between gap-2 rounded-md border border-border px-3 py-1.5 text-sm"
                    >
                      <span className="truncate">{file.name}</span>
                      <button
                        type="button"
                        onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                        className="text-muted-foreground hover:text-foreground shrink-0"
                        aria-label={`Remove ${file.name}`}
                      >
                        <X className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <label
                htmlFor="proof"
                className="border-input hover:bg-accent flex h-10 w-fit cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors"
              >
                {files.length > 0
                  ? 'Add more files'
                  : currentProofs.length > 0
                    ? 'Add more slips'
                    : 'Choose files'}
              </label>
              <input
                id="proof"
                type="file"
                accept="image/*,application/pdf"
                multiple
                onChange={(e) => {
                  // Copy before clearing: resetting value empties the live FileList the updater would read.
                  const picked = Array.from(e.target.files ?? [])
                  e.target.value = ''
                  setFiles((prev) => [...prev, ...picked])
                }}
                className="sr-only"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="payment-reference">Branch visited or online reference number (required)</Label>
              <Input
                id="payment-reference"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="e.g. BDO Makati Ayala branch, or ref. no. 123456789"
                maxLength={200}
              />
            </div>
            {needsFinalTerms && (
              <div className="flex items-start gap-2">
                <Checkbox
                  id="final-terms"
                  checked={finalTermsAccepted}
                  onCheckedChange={(v) => setFinalTermsAccepted(v === true)}
                />
                <Label htmlFor="final-terms" className="block leading-snug font-normal">
                  I've reviewed this final invoice and agree to the{' '}
                  <Link to="/terms" target="_blank" className="text-primary underline underline-offset-2">
                    Terms & Conditions
                  </Link>
                  {runners.length > 1 ? ` on behalf of all ${runners.length} runners in this booking` : ''}.
                </Label>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button disabled={!canSubmitPayment} loading={isSubmitting} onClick={handleSubmitPayment}>
                {registration.status === 'payment_submitted' ? 'Add Payment Proof' : 'Submit Payment Proof'}
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 'done' && (
          <div className="flex flex-col gap-4">
            <p className="text-muted-foreground text-sm">This registration doesn't require further action right now.</p>
            <DialogFooter>
              <Button onClick={onClose}>Close</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** Email for runner 2+ (0-based `runner`) — entered by the lead, or corrected by an admin (EditRunnersDialog). Their name comes from their own sign-up. */
export function CompanionFields({
  runner,
  value,
  leadEmail,
  onChange,
  hint = "We'll email them about their place, with a sign-up invite if they're new. They'll have their own invoices, T&C and passport steps.",
  searchUsers = false,
}: {
  runner: number
  value: { email: string } | undefined
  /** The account holder's email, which can't also be another runner's. */
  leadEmail?: string | null
  onChange: (email: string) => void
  hint?: string | null
  /** Admin only (reads every user profile): suggest accounts matching the typed name or email. */
  searchUsers?: boolean
}) {
  const query = value?.email.trim() ?? ''
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border p-3">
      <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">Runner {runner + 1}</p>
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      <Input
        aria-label={`Runner ${runner + 1} email`}
        type={searchUsers ? 'text' : 'email'}
        placeholder={searchUsers ? 'Search name or email' : 'Email'}
        value={value?.email ?? ''}
        onChange={(e) => onChange(e.target.value)}
        maxLength={200}
      />
      {isLeadEmail(value?.email, leadEmail) && (
        <p className="text-destructive text-xs" role="alert">
          That's the account holder's email. Enter Runner {runner + 1}'s own email.
        </p>
      )}
      {searchUsers && query.length >= 2 && <UserSuggestions query={query} onPick={onChange} />}
    </div>
  )
}

function UserSuggestions({ query, onPick }: { query: string; onPick: (email: string) => void }) {
  const { profiles } = useAllUsers()
  const q = query.toLowerCase()
  if (profiles.some((p) => p.email?.toLowerCase() === q)) return null
  const matches = profiles
    .filter((p) => p.email && (p.email.toLowerCase().includes(q) || formatUserName(p).toLowerCase().includes(q)))
    .slice(0, 5)
  if (!matches.length) return null
  return (
    <ul className="flex flex-col rounded-md border border-border text-sm">
      {matches.map((p) => (
        <li key={p.email}>
          <button type="button" className="hover:bg-muted w-full px-3 py-1.5 text-left" onClick={() => onPick(p.email!)}>
            {formatUserName(p)} <span className="text-muted-foreground">{p.email}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
