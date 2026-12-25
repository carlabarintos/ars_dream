import { toDateInputValue } from '@/lib/utils'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { ChevronRightIcon, PlusIcon, Trash2Icon, XIcon } from 'lucide-react'
import { toast } from 'sonner'

import { MarathonBanner } from '@/components/MarathonBanner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useAuthStore } from '@/features/auth/auth-store'
import type { Marathon, MarathonPackage, MarathonQuestion } from '@/types'

import {
  createMarathon,
  getPackageDescription,
  updateMarathon,
  uploadMarathonBanner,
  uploadMarathonPackageOffer,
  uploadMarathonPackagePhoto,
} from '@/features/marathons/api'
import { useQuestionnaireTemplates } from '@/features/questionnaire-templates/use-questionnaire-templates'
import { DEFAULT_QUESTIONNAIRE_NAME, getQuestionnaires, isContentOnly } from '@/features/registrations/registration-flow'

import { MarathonPreviewDialog, type MarathonPreviewData } from './MarathonPreviewDialog'
import { cleanQuestions, newQuestion, QuestionCardsEditor, questionsError } from './QuestionCardsEditor'

const LOAD_TEMPLATE_PLACEHOLDER = ''
const MAX_PACKAGE_PHOTOS = 6

let nextRowId = 0

interface PackagePhotoRow {
  id: number
  /** Real download URL if already uploaded, object-URL preview if pending. */
  url: string
  /** Set for a pending local selection not yet uploaded; null for an already-uploaded photo. */
  file: File | null
}

/** A package's single standard offer image — same url/file shape as PackagePhotoRow, but only one is kept. */
interface PackageOfferRow {
  url: string
  file: File | null
}

interface AddOnRow {
  id: number
  /** The add-on's persisted id — kept stable across edits so existing registrants' `selectedAddOns` stay matched to the right add-on. */
  addOnId: string
  name: string
  priceAmount: string
  mandatory: boolean
}

interface PackageRow {
  id: number
  /** The package's persisted id — kept stable across edits so existing registrants' `packageId` stays matched to the right package (e.g. for the offer image lookup in OfferChatDialog). */
  packageId: string
  name: string
  priceAmount: string
  priceCurrency: string
  depositAmount: string
  runnerCount: string
  adminOnly: boolean
  description: string
  photos: PackagePhotoRow[]
  offer: PackageOfferRow | null
  addOns: AddOnRow[]
  /** New packages start expanded; saved ones start collapsed to their summary line. */
  startOpen: boolean
}

interface QuestionnaireRow {
  key: number
  name: string
  /** Question ids are kept stable across edits so existing registrants' answers stay matched to them. */
  questions: MarathonQuestion[]
}

function toPackageRows(packages: MarathonPackage[] | undefined): PackageRow[] {
  return (packages ?? []).map((pkg) => ({
    id: nextRowId++,
    packageId: pkg.id,
    name: pkg.name,
    priceAmount: pkg.priceAmount.toString(),
    priceCurrency: pkg.priceCurrency,
    depositAmount: pkg.depositAmount?.toString() ?? '',
    runnerCount: pkg.runnerCount?.toString() ?? '',
    adminOnly: pkg.adminOnly ?? false,
    description: getPackageDescription(pkg),
    photos: (pkg.photoUrls ?? []).map((url) => ({ id: nextRowId++, url, file: null })),
    offer: pkg.offerImageUrl ? { url: pkg.offerImageUrl, file: null } : null,
    addOns: (pkg.addOns ?? []).map((addOn) => ({
      id: nextRowId++,
      addOnId: addOn.id,
      name: addOn.name,
      priceAmount: addOn.priceAmount.toString(),
      mandatory: addOn.mandatory ?? false,
    })),
    startOpen: false,
  }))
}

function toQuestionnaireRows(marathon: Marathon | undefined): QuestionnaireRow[] {
  return getQuestionnaires(marathon).map((questionnaire) => ({
    key: nextRowId++,
    name: questionnaire.name,
    questions: questionnaire.questions,
  }))
}

function toQuestions(questionnaires: QuestionnaireRow[]): MarathonQuestion[] {
  return questionnaires.flatMap((questionnaire) =>
    cleanQuestions(questionnaire.questions).map((question) => ({
      ...question,
      questionnaire: questionnaire.name.trim() || DEFAULT_QUESTIONNAIRE_NAME,
    })),
  )
}

export function MarathonFormDialog({
  marathon,
  trigger,
  open: controlledOpen,
  onOpenChange,
  returnFocusId,
}: {
  /** When provided, the dialog edits this marathon instead of creating a new one. */
  marathon?: Marathon
  /** Custom trigger element; defaults to a "New Marathon" or "Edit" button. */
  trigger?: ReactNode
  /** Pass both to open it from elsewhere (e.g. a menu item); no trigger is shown then. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** With `open`: element to focus on close, since a menu item that opened this is gone by then. */
  returnFocusId?: string
}) {
  const isEditing = marathon != null
  const [ownOpen, setOwnOpen] = useState(false)
  const open = controlledOpen ?? ownOpen
  const setOpen = onOpenChange ?? setOwnOpen
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [packageRows, setPackageRows] = useState<PackageRow[]>(() => toPackageRows(marathon?.packages))
  const [questionnaires, setQuestionnaires] = useState<QuestionnaireRow[]>(() => toQuestionnaireRows(marathon))
  const [bannerFile, setBannerFile] = useState<File | null>(null)
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | undefined>(marathon?.bannerImageUrl)
  const [bannerVertical, setBannerVertical] = useState(marathon?.bannerVertical ?? false)
  const [sideFile, setSideFile] = useState<File | null>(null)
  const [sidePreviewUrl, setSidePreviewUrl] = useState<string | undefined>(marathon?.bannerSideImageUrl || undefined)
  const [hotelFile, setHotelFile] = useState<File | null>(null)
  const [hotelPreviewUrl, setHotelPreviewUrl] = useState<string | undefined>(marathon?.hotelImageUrl || undefined)
  const [feedDeadline, setFeedDeadline] = useState(
    marathon?.feedDeadline ? toDateInputValue(marathon.feedDeadline.toDate()) : '',
  )
  const [previewOpen, setPreviewOpen] = useState(false)
  const [tab, setTab] = useState('event')
  const [previewData, setPreviewData] = useState<MarathonPreviewData | null>(null)
  const uid = useAuthStore((state) => state.firebaseUser?.uid)
  const { templates: questionnaireTemplates } = useQuestionnaireTemplates()

  const formRef = useRef<HTMLFormElement>(null)
  const packageRowsRef = useRef(packageRows)
  packageRowsRef.current = packageRows

  // Revoke any pending photo/offer-preview object URLs left over if the dialog is closed without submitting.
  useEffect(() => {
    return () => {
      for (const row of packageRowsRef.current) {
        for (const photo of row.photos) {
          if (photo.file) URL.revokeObjectURL(photo.url)
        }
        if (row.offer?.file) URL.revokeObjectURL(row.offer.url)
      }
    }
  }, [])

  function handleBannerFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setBannerFile(file)
    const url = URL.createObjectURL(file)
    setBannerPreviewUrl(url)
    // Guess the layout from the image's shape; the admin can still flip the checkbox.
    const img = new Image()
    img.onload = () => setBannerVertical(img.naturalHeight > img.naturalWidth)
    img.src = url
  }

  function addQuestionnaireFromTemplate(templateId: string) {
    const template = questionnaireTemplates.find((t) => t.id === templateId)
    if (!template) return
    // Fresh ids so the same template can be added more than once without colliding answers.
    const questions = template.questions.map((question) => ({ ...question, id: crypto.randomUUID() }))
    setQuestionnaires((list) => [...list, { key: nextRowId++, name: template.title, questions }])
  }

  function addQuestionnaire() {
    setQuestionnaires((list) => [...list, { key: nextRowId++, name: '', questions: [newQuestion()] }])
  }

  function updateQuestionnaire(key: number, patch: Partial<Omit<QuestionnaireRow, 'key'>>) {
    setQuestionnaires((list) => list.map((q) => (q.key === key ? { ...q, ...patch } : q)))
  }

  function removeQuestionnaire(key: number) {
    setQuestionnaires((list) => list.filter((q) => q.key !== key))
  }

  function addPackage() {
    setPackageRows((rows) => [
      ...rows,
      {
        id: nextRowId++,
        packageId: crypto.randomUUID(),
        name: '',
        priceAmount: '',
        priceCurrency: 'PHP',
        depositAmount: '',
        runnerCount: '',
        adminOnly: false,
        description: '',
        photos: [],
        offer: null,
        addOns: [],
        startOpen: true,
      },
    ])
  }

  function removePackage(packageId: number) {
    setPackageRows((rows) => rows.filter((row) => row.id !== packageId))
  }

  function updatePackageField(packageId: number, field: 'name' | 'priceAmount' | 'priceCurrency' | 'depositAmount' | 'runnerCount' | 'description', text: string) {
    setPackageRows((rows) =>
      rows.map((row) => (row.id === packageId ? { ...row, [field]: text } : row)),
    )
  }

  function addAddOnRow(packageId: number) {
    setPackageRows((rows) =>
      rows.map((row) =>
        row.id === packageId
          ? { ...row, addOns: [...row.addOns, { id: nextRowId++, addOnId: crypto.randomUUID(), name: '', priceAmount: '', mandatory: false }] }
          : row,
      ),
    )
  }

  function updateAddOnRow(packageId: number, addOnRowId: number, patch: Partial<AddOnRow>) {
    setPackageRows((rows) =>
      rows.map((row) =>
        row.id === packageId
          ? {
              ...row,
              addOns: row.addOns.map((addOn) =>
                addOn.id === addOnRowId ? { ...addOn, ...patch } : addOn,
              ),
            }
          : row,
      ),
    )
  }

  function removeAddOnRow(packageId: number, addOnRowId: number) {
    setPackageRows((rows) =>
      rows.map((row) =>
        row.id === packageId
          ? { ...row, addOns: row.addOns.filter((addOn) => addOn.id !== addOnRowId) }
          : row,
      ),
    )
  }

  function addPackagePhotos(packageId: number, fileList: FileList | null) {
    if (!fileList) return
    const files = Array.from(fileList)
    setPackageRows((rows) =>
      rows.map((row) => {
        if (row.id !== packageId) return row
        const remaining = MAX_PACKAGE_PHOTOS - row.photos.length
        if (remaining <= 0) return row
        const newPhotos = files.slice(0, remaining).map((file) => ({
          id: nextRowId++,
          url: URL.createObjectURL(file),
          file,
        }))
        return { ...row, photos: [...row.photos, ...newPhotos] }
      }),
    )
  }

  function removePackagePhoto(packageId: number, photoId: number) {
    setPackageRows((rows) =>
      rows.map((row) => {
        if (row.id !== packageId) return row
        const photo = row.photos.find((p) => p.id === photoId)
        if (photo?.file) URL.revokeObjectURL(photo.url)
        return { ...row, photos: row.photos.filter((p) => p.id !== photoId) }
      }),
    )
  }

  function setPackageOffer(packageId: number, file: File | null) {
    setPackageRows((rows) =>
      rows.map((row) => {
        if (row.id !== packageId) return row
        if (row.offer?.file) URL.revokeObjectURL(row.offer.url)
        return { ...row, offer: file ? { url: URL.createObjectURL(file), file } : null }
      }),
    )
  }

  function handlePreview() {
    const form = formRef.current
    if (!form) return
    const formData = new FormData(form)

    function dateFromField(name: string) {
      const value = String(formData.get(name) ?? '')
      return value ? new Date(value) : null
    }

    setPreviewData({
      title: String(formData.get('title') ?? ''),
      description: String(formData.get('description') ?? ''),
      location: String(formData.get('location') ?? ''),
      bannerImageUrl: bannerPreviewUrl ?? '',
      bannerVertical,
      bannerSideImageUrl: bannerVertical ? (sidePreviewUrl ?? '') : '',
      eventDate: dateFromField('eventDate'),
      registrationClosesAt: dateFromField('registrationClosesAt'),
      capacity: Number(formData.get('capacity')) || null,
      confirmedCount: marathon?.confirmedCount ?? 0,
      sharedInclusions: String(formData.get('sharedInclusions') ?? ''),
      packageNotes: String(formData.get('packageNotes') ?? ''),
      packages: packageRows
        .filter((row) => row.name.trim())
        .map((row) => ({
          id: String(row.id),
          name: row.name.trim(),
          priceAmount: Number(row.priceAmount) || 0,
          priceCurrency: row.priceCurrency.trim() || 'PHP',
          description: row.description.trim(),
          photoUrls: row.photos.map((photo) => photo.url),
          addOns: row.addOns
            .filter((addOn) => addOn.name.trim())
            .map((addOn) => ({
              id: addOn.addOnId,
              name: addOn.name.trim(),
              priceAmount: Number(addOn.priceAmount) || 0,
              ...(addOn.mandatory ? { mandatory: true } : {}),
            })),
        })),
      questions: toQuestions(questionnaires),
    })
    setPreviewOpen(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!uid) return

    const validPackageRows = packageRows.filter((row) => row.name.trim())

    const questions = toQuestions(questionnaires)
    const questionError = questionsError(questions)
    if (questionError) {
      toast.error(questionError)
      return
    }

    if (!bannerFile && !marathon?.bannerImageUrl) {
      toast.error('Upload a banner image.')
      return
    }

    const form = new FormData(event.currentTarget)
    setIsSubmitting(true)
    try {
      const bannerImageUrl = bannerFile ? await uploadMarathonBanner(bannerFile) : marathon!.bannerImageUrl
      const bannerSideImageUrl = !bannerVertical ? '' : sideFile ? await uploadMarathonBanner(sideFile) : (sidePreviewUrl ?? '')
      // ponytail: reuses the public, admin-only marathon-banners storage path; add a hotel-images rule if they need separating
      const hotelImageUrl = hotelFile ? await uploadMarathonBanner(hotelFile) : (hotelPreviewUrl ?? '')

      const photoUrlsByPackage = await Promise.all(
        validPackageRows.map((row) =>
          Promise.all(
            row.photos.map((photo) => (photo.file ? uploadMarathonPackagePhoto(photo.file) : photo.url)),
          ),
        ),
      )

      const offerUrlByPackage = await Promise.all(
        validPackageRows.map((row) => {
          if (!row.offer) return null
          return row.offer.file ? uploadMarathonPackageOffer(row.offer.file) : row.offer.url
        }),
      )

      const packages: MarathonPackage[] = validPackageRows.map((row, index) => ({
        id: row.packageId,
        name: row.name.trim(),
        priceAmount: Number(row.priceAmount) || 0,
        priceCurrency: row.priceCurrency.trim() || 'PHP',
        ...(Number(row.depositAmount) > 0 ? { depositAmount: Number(row.depositAmount) } : {}),
        ...(Number(row.runnerCount) > 1 ? { runnerCount: Math.floor(Number(row.runnerCount)) } : {}),
        ...(row.adminOnly ? { adminOnly: true } : {}),
        description: row.description.trim(),
        photoUrls: photoUrlsByPackage[index],
        ...(offerUrlByPackage[index] ? { offerImageUrl: offerUrlByPackage[index]! } : {}),
        addOns: row.addOns
          .filter((addOn) => addOn.name.trim())
          .map((addOn) => ({
            id: addOn.addOnId,
            name: addOn.name.trim(),
            priceAmount: Number(addOn.priceAmount) || 0,
            ...(addOn.mandatory ? { mandatory: true } : {}),
          })),
      }))

      const input = {
        title: String(form.get('title')),
        description: String(form.get('description')),
        bannerImageUrl,
        bannerVertical,
        bannerSideImageUrl,
        location: String(form.get('location')),
        code: String(form.get('code') ?? '').trim(),
        eventDate: form.get('eventDate') ? new Date(String(form.get('eventDate'))) : null,
        registrationOpensAt: form.get('registrationOpensAt') ? new Date(String(form.get('registrationOpensAt'))) : null,
        registrationClosesAt: form.get('registrationClosesAt') ? new Date(String(form.get('registrationClosesAt'))) : null,
        capacity: Number(form.get('capacity')) || null,
        paymentInstructions: String(form.get('paymentInstructions')),
        sharedInclusions: String(form.get('sharedInclusions') ?? '').trim(),
        packageNotes: String(form.get('packageNotes') ?? '').trim(),
        hotelDetails: String(form.get('hotelDetails') ?? '').trim(),
        hotelImageUrl,
        offerAcceptanceDays: Number(form.get('offerAcceptanceDays')) || null,
        depositDueDays: Number(form.get('depositDueDays')) || null,
        balanceDeadline: form.get('balanceDeadline') ? new Date(String(form.get('balanceDeadline'))) : null,
        packages,
        questions,
        feedDeadline: feedDeadline ? new Date(feedDeadline) : null,
      }
      if (isEditing) {
        await updateMarathon(marathon.id, input)
        toast.success('Marathon updated.')
      } else {
        await createMarathon(input, uid)
        toast.success('Marathon created as a draft. Publish it when ready.')
        setPackageRows([])
        setQuestionnaires([])
        setBannerFile(null)
        setBannerPreviewUrl(undefined)
        setBannerVertical(false)
        setSideFile(null)
        setSidePreviewUrl(undefined)
        setHotelFile(null)
        setHotelPreviewUrl(undefined)
        setFeedDeadline('')
        setTab('event')
      }
      setOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setIsSubmitting(false)
    }
  }

  const packageCount = packageRows.filter((row) => row.name.trim()).length

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!onOpenChange && (
        <DialogTrigger asChild>
          {trigger ?? (
            <Button variant={isEditing ? 'outline' : 'default'} size={isEditing ? 'sm' : 'default'}>
              {isEditing ? 'Edit' : 'New Marathon'}
            </Button>
          )}
        </DialogTrigger>
      )}
      {/* Fixed height so switching tabs doesn't resize the dialog; only the tab body scrolls. */}
      <DialogContent
        className="flex h-[90dvh] w-[calc(100%-2rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0"
        onCloseAutoFocus={() => returnFocusId && document.getElementById(returnFocusId)?.focus()}
      >
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          // A stray Enter in any one-line field would otherwise save the whole marathon.
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
          }}
          // Required fields can sit on a hidden tab, where the browser can't show its message.
          onInvalidCapture={(e) => {
            const panel = (e.target as HTMLElement).closest('[data-tab]')?.getAttribute('data-tab')
            if (panel) setTab(panel)
            toast.error('Fill in the required fields.', { id: 'marathon-required' })
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <Tabs value={tab} onValueChange={setTab} className="min-h-0 flex-1 gap-0">
            <div className="flex flex-col gap-3 border-b border-border px-6 pt-6 pb-3">
              <DialogHeader>
                <DialogTitle>{isEditing ? `Edit ${marathon.title}` : 'New Marathon'}</DialogTitle>
              </DialogHeader>
              <TabsList className="w-full justify-start overflow-x-auto">
                <TabsTrigger value="event">1. Event</TabsTrigger>
                <TabsTrigger value="dates">2. Dates</TabsTrigger>
                <TabsTrigger value="packages">3. Packages{packageCount > 0 && ` (${packageCount})`}</TabsTrigger>
                <TabsTrigger value="payment">4. Payment &amp; Offer</TabsTrigger>
                <TabsTrigger value="questions">5. Questionnaires{questionnaires.length > 0 && ` (${questionnaires.length})`}</TabsTrigger>
              </TabsList>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">

              <TabPanel value="event" hint="What runners see on the marathon page.">
                <Field label="Title" name="title" required defaultValue={marathon?.title} />
                <Field label="Location" name="location" required defaultValue={marathon?.location} />
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="description">Description</Label>
                  <Textarea id="description" name="description" required rows={4} defaultValue={marathon?.description} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bannerFile">Banner image</Label>
                  {bannerPreviewUrl && (
                    <MarathonBanner
                      url={bannerPreviewUrl}
                      vertical={bannerVertical}
                      sideUrl={sidePreviewUrl}
                      className="aspect-[5/2] w-full rounded-md border border-border"
                    />
                  )}
                  <Input id="bannerFile" type="file" accept="image/*" onChange={handleBannerFileChange} />
                  <p className="text-muted-foreground text-xs">
                    {bannerVertical
                      ? 'Vertical logo: best at 600×800 px (3:4 portrait). It is shown whole, never cropped.'
                      : 'Any size works and nothing is cut off. A wide image (about 2000×800 px) fills the banner best; other shapes get a soft blurred border. The title sits over the bottom edge.'}
                  </p>
                  <label className="flex items-center gap-1.5 text-xs">
                    <input type="checkbox" checked={bannerVertical} onChange={(e) => setBannerVertical(e.target.checked)} />
                    Vertical logo (show uncropped beside the title instead of filling the banner)
                  </label>
                  {bannerVertical && (
                    <>
                      <Label htmlFor="bannerSideFile" className="mt-1">Side photo (optional, fills the space beside the logo)</Label>
                      {sidePreviewUrl && (
                        <div className="flex items-start gap-2">
                          <img src={sidePreviewUrl} alt="" className="h-32 flex-1 rounded-md border border-border object-cover" />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setSideFile(null)
                              setSidePreviewUrl(undefined)
                            }}
                            aria-label="Remove side photo"
                          >
                            <XIcon className="size-4" />
                          </Button>
                        </div>
                      )}
                      <Input
                        id="bannerSideFile"
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          e.target.value = ''
                          if (!file) return
                          setSideFile(file)
                          setSidePreviewUrl(URL.createObjectURL(file))
                        }}
                      />
                      <p className="text-muted-foreground text-xs">Best at 1400×800 px (7:4 landscape), e.g. the city skyline or race course. It's cropped to fill and the title sits over its bottom edge.</p>
                    </>
                  )}
                </div>
                <Field label="Internal code (optional, staff only)" name="code" defaultValue={marathon?.code} />
              </TabPanel>

              <TabPanel value="dates" hint="When the race is, when people can join, and how many spots there are.">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field
                    label="Race day"
                    name="eventDate"
                    type="date"
                    defaultValue={marathon?.eventDate ? toDateInputValue(marathon.eventDate.toDate()) : undefined}
                  />
                  <Field
                    label="Waitlist opens"
                    name="registrationOpensAt"
                    type="date"
                    defaultValue={marathon?.registrationOpensAt ? toDateInputValue(marathon.registrationOpensAt.toDate()) : undefined}
                  />
                  <Field
                    label="Waitlist closes"
                    name="registrationClosesAt"
                    type="date"
                    defaultValue={marathon?.registrationClosesAt ? toDateInputValue(marathon.registrationClosesAt.toDate()) : undefined}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Field
                      label="Capacity (optional)"
                      name="capacity"
                      type="number"
                      defaultValue={marathon?.capacity ? String(marathon.capacity) : undefined}
                    />
                    <p className="text-muted-foreground text-xs">Leave blank if not set yet; people can still join the waitlist.</p>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="feedDeadline">Show on Home until (optional)</Label>
                    <Input id="feedDeadline" type="date" value={feedDeadline} onChange={(e) => setFeedDeadline(e.target.value)} />
                    <p className="text-muted-foreground text-xs">
                      Drops off the Home feed after this date. Blank = shown for as long as it's published.
                    </p>
                  </div>
                </div>
              </TabPanel>

              <TabPanel value="packages" hint={'The options a runner picks from, e.g. "Standard" vs "VIP". Packages without a name are not saved.'}>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="sharedInclusions">Included in every package (optional)</Label>
                  <Textarea
                    id="sharedInclusions"
                    name="sharedInclusions"
                    placeholder={'One per line (each becomes a bullet)\nRace bib & entry\nAirport transfers'}
                    rows={3}
                    defaultValue={marathon?.sharedInclusions}
                  />
                  <p className="text-muted-foreground text-xs">Shown once above the packages, so you don't repeat them in each one.</p>
                </div>

                {packageRows.length === 0 && (
                  <p className="text-muted-foreground rounded-md border border-dashed border-border p-3 text-center text-xs">
                    No packages yet. Add at least one.
                  </p>
                )}

                {packageRows.map((pkg) => (
                  <details key={pkg.id} open={pkg.startOpen} className="group rounded-md border border-border">
                    <summary className="flex cursor-pointer list-none items-center gap-2 p-3 [&::-webkit-details-marker]:hidden">
                      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90" />
                      <span className="flex-1 truncate font-medium">
                        {pkg.name.trim() || <span className="text-muted-foreground italic">Unnamed package</span>}
                      </span>
                      <span className="text-muted-foreground text-xs whitespace-nowrap">
                        {pkg.priceAmount ? `${pkg.priceCurrency} ${Number(pkg.priceAmount).toLocaleString()}` : 'Price TBA'}
                        {Number(pkg.runnerCount) > 1 && ` · ${pkg.runnerCount} runners`}
                        {pkg.addOns.length > 0 && ` · ${pkg.addOns.length} add-on${pkg.addOns.length > 1 ? 's' : ''}`}
                      </span>
                      {pkg.adminOnly && <Badge variant="secondary">Admin only</Badge>}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={(e) => {
                          e.preventDefault()
                          removePackage(pkg.id)
                        }}
                        aria-label="Remove package"
                      >
                        <Trash2Icon className="size-4" />
                      </Button>
                    </summary>

                    <div className="flex flex-col gap-3 border-t border-border p-3">
                      <div className="flex flex-col gap-1">
                        <Label htmlFor={`pkg-name-${pkg.id}`} className="text-xs">Package name</Label>
                        <Input
                          id={`pkg-name-${pkg.id}`}
                          placeholder="e.g. Standard"
                          value={pkg.name}
                          onChange={(e) => updatePackageField(pkg.id, 'name', e.target.value)}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <div className="flex flex-col gap-1">
                          <Label htmlFor={`pkg-price-${pkg.id}`} className="text-xs">Price</Label>
                          <Input
                            id={`pkg-price-${pkg.id}`}
                            type="number"
                            placeholder="TBA"
                            value={pkg.priceAmount}
                            onChange={(e) => updatePackageField(pkg.id, 'priceAmount', e.target.value)}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <Label htmlFor={`pkg-currency-${pkg.id}`} className="text-xs">Currency</Label>
                          <Input
                            id={`pkg-currency-${pkg.id}`}
                            value={pkg.priceCurrency}
                            onChange={(e) => updatePackageField(pkg.id, 'priceCurrency', e.target.value)}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <Label htmlFor={`pkg-deposit-${pkg.id}`} className="text-xs">Deposit per runner</Label>
                          <Input
                            id={`pkg-deposit-${pkg.id}`}
                            type="number"
                            placeholder="No deposit"
                            value={pkg.depositAmount}
                            onChange={(e) => updatePackageField(pkg.id, 'depositAmount', e.target.value)}
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <Label htmlFor={`pkg-runners-${pkg.id}`} className="text-xs">Runners</Label>
                          <Input
                            id={`pkg-runners-${pkg.id}`}
                            type="number"
                            min={1}
                            placeholder="1"
                            value={pkg.runnerCount}
                            onChange={(e) => updatePackageField(pkg.id, 'runnerCount', e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-1">
                        <Label htmlFor={`pkg-details-${pkg.id}`} className="text-xs">What's included</Label>
                        <Textarea
                          id={`pkg-details-${pkg.id}`}
                          placeholder={'One per line (each becomes a bullet)\nRoundtrip airfare\n4-star hotel'}
                          value={pkg.description}
                          onChange={(e) => updatePackageField(pkg.id, 'description', e.target.value)}
                          rows={3}
                        />
                      </div>

                      <PackageSection title="Add-ons" hint='Extras a runner can tick, e.g. "Add Companion". Mandatory ones are always included.'>
                        {pkg.addOns.map((addOn) => (
                          <div key={addOn.id} className="flex items-center gap-2">
                            <Input
                              placeholder="Add-on name"
                              value={addOn.name}
                              onChange={(e) => updateAddOnRow(pkg.id, addOn.id, { name: e.target.value })}
                              className="flex-1"
                            />
                            <Input
                              placeholder="Price"
                              type="number"
                              value={addOn.priceAmount}
                              onChange={(e) => updateAddOnRow(pkg.id, addOn.id, { priceAmount: e.target.value })}
                              className="w-28"
                            />
                            <label className="flex items-center gap-1.5 text-xs">
                              <input
                                type="checkbox"
                                checked={addOn.mandatory}
                                onChange={(e) => updateAddOnRow(pkg.id, addOn.id, { mandatory: e.target.checked })}
                              />
                              Mandatory
                            </label>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => removeAddOnRow(pkg.id, addOn.id)}
                              aria-label="Remove add-on"
                            >
                              <XIcon className="size-4" />
                            </Button>
                          </div>
                        ))}
                        <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => addAddOnRow(pkg.id)}>
                          <PlusIcon className="size-3.5" />
                          Add add-on
                        </Button>
                      </PackageSection>

                      <PackageSection title="Photos" hint={`Optional, up to ${MAX_PACKAGE_PHOTOS}, shown as a carousel to runners.`}>
                        {pkg.photos.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {pkg.photos.map((photo) => (
                              <div key={photo.id} className="relative">
                                <img src={photo.url} alt="" className="h-16 w-16 rounded-md border border-border object-cover" />
                                <button
                                  type="button"
                                  onClick={() => removePackagePhoto(pkg.id, photo.id)}
                                  aria-label="Remove photo"
                                  className="bg-background absolute -top-1.5 -right-1.5 rounded-full border border-border p-0.5"
                                >
                                  <XIcon className="size-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        {pkg.photos.length < MAX_PACKAGE_PHOTOS && (
                          <Input
                            type="file"
                            accept="image/*"
                            multiple
                            aria-label="Package photos"
                            onChange={(e) => {
                              addPackagePhotos(pkg.id, e.target.files)
                              e.target.value = ''
                            }}
                          />
                        )}
                      </PackageSection>

                      <PackageSection title="Offer image" hint="Optional. Previewed and sendable to a runner when you send them an offer.">
                        {pkg.offer ? (
                          <div className="relative w-fit">
                            <img src={pkg.offer.url} alt="" className="h-24 w-24 rounded-md border border-border object-cover" />
                            <button
                              type="button"
                              onClick={() => setPackageOffer(pkg.id, null)}
                              aria-label="Remove offer image"
                              className="bg-background absolute -top-1.5 -right-1.5 rounded-full border border-border p-0.5"
                            >
                              <XIcon className="size-3" />
                            </button>
                          </div>
                        ) : (
                          <Input
                            type="file"
                            accept="image/*"
                            aria-label="Offer image"
                            onChange={(e) => {
                              setPackageOffer(pkg.id, e.target.files?.[0] ?? null)
                              e.target.value = ''
                            }}
                          />
                        )}
                      </PackageSection>

                      <label className="flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={pkg.adminOnly}
                          onChange={(e) =>
                            setPackageRows((rows) => rows.map((row) => (row.id === pkg.id ? { ...row, adminOnly: e.target.checked } : row)))
                          }
                        />
                        Admin only: hidden from the public list, for special cases (e.g. a "Shared Room" for 2 runners)
                      </label>
                    </div>
                  </details>
                ))}

                <Button type="button" variant="outline" className="self-start" onClick={addPackage}>
                  <PlusIcon className="size-3.5" />
                  Add package
                </Button>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="packageNotes">Notes below the packages (optional)</Label>
                  <Textarea
                    id="packageNotes"
                    name="packageNotes"
                    placeholder={'One per line (each becomes a bullet)\nVisa fees not included\nPrices subject to change'}
                    rows={3}
                    defaultValue={marathon?.packageNotes}
                  />
                </div>
              </TabPanel>

              <TabPanel value="payment" hint="Deadlines and details that go out in the offer and invoice emails. Each package's deposit amount is set on the Packages tab.">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field
                    label="Days to accept an offer"
                    name="offerAcceptanceDays"
                    type="number"
                    defaultValue={(marathon?.offerAcceptanceDays ?? 1).toString()}
                  />
                  <Field
                    label="Days to pay the deposit"
                    name="depositDueDays"
                    type="number"
                    defaultValue={(marathon?.depositDueDays ?? 1).toString()}
                  />
                  <Field
                    label="Balance due date (optional)"
                    name="balanceDeadline"
                    type="date"
                    defaultValue={marathon?.balanceDeadline && toDateInputValue(marathon.balanceDeadline.toDate())}
                  />
                </div>
                <p className="text-muted-foreground -mt-1 text-xs">
                  An unaccepted offer is cancelled after its days run out. The deposit falls due that many days after the
                  runner accepts.
                </p>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="paymentInstructions">Payment instructions (optional)</Label>
                  <Textarea
                    id="paymentInstructions"
                    name="paymentInstructions"
                    placeholder="Bank transfer to Account #... / GCash to ..."
                    defaultValue={marathon?.paymentInstructions}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="hotelDetails">Hotel details (optional)</Label>
                  <Textarea
                    id="hotelDetails"
                    name="hotelDetails"
                    placeholder={'One per line (each becomes a bullet)\nHotel name & address\nRoom type, check-in/out dates'}
                    rows={3}
                    defaultValue={marathon?.hotelDetails}
                  />
                  {hotelPreviewUrl && (
                    <div className="flex items-start gap-2">
                      <img src={hotelPreviewUrl} alt="" className="h-32 flex-1 rounded-md border border-border object-cover" />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setHotelFile(null)
                          setHotelPreviewUrl(undefined)
                        }}
                        aria-label="Remove hotel image"
                      >
                        <XIcon className="size-4" />
                      </Button>
                    </div>
                  )}
                  <Input
                    type="file"
                    accept="image/*"
                    aria-label="Hotel image"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (!file) return
                      setHotelFile(file)
                      setHotelPreviewUrl(URL.createObjectURL(file))
                    }}
                  />
                  <p className="text-muted-foreground text-xs">Hotel details and image appear only in the offer email, not on the marathon page.</p>
                </div>
              </TabPanel>

              <TabPanel
                value="questions"
                hint="Forms runners fill in once their deposit is approved (e.g. Health Declaration); each shows as its own link on their booking. Changes here don't affect the saved template."
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={LOAD_TEMPLATE_PLACEHOLDER} onValueChange={addQuestionnaireFromTemplate}>
                    <SelectTrigger className="w-52">
                      <SelectValue placeholder="Add from template…" />
                    </SelectTrigger>
                    <SelectContent>
                      {questionnaireTemplates.map((template) => (
                        <SelectItem key={template.id} value={template.id}>
                          {template.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button type="button" variant="outline" size="sm" onClick={addQuestionnaire}>
                    <PlusIcon className="size-3.5" />
                    Blank questionnaire
                  </Button>
                </div>

                {questionnaires.length === 0 && (
                  <p className="text-muted-foreground rounded-md border border-dashed border-border p-3 text-center text-xs">
                    No questionnaires. Runners won't be asked anything after paying.
                  </p>
                )}

                {questionnaires.map((questionnaire) => (
                  <div key={questionnaire.key} className="bg-muted/30 flex flex-col gap-2 rounded-md border border-border p-3">
                    <div className="flex items-center gap-2">
                      <Input
                        placeholder="Questionnaire name (e.g. Health Declaration)"
                        value={questionnaire.name}
                        onChange={(e) => updateQuestionnaire(questionnaire.key, { name: e.target.value })}
                        className="flex-1 font-medium"
                      />
                      <span className="text-muted-foreground text-xs whitespace-nowrap">
                        {questionnaire.questions.filter((item) => !isContentOnly(item.type)).length} questions
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeQuestionnaire(questionnaire.key)}
                        aria-label="Remove questionnaire"
                      >
                        <Trash2Icon className="size-4" />
                      </Button>
                    </div>
                    <QuestionCardsEditor
                      heading={marathon?.title}
                      title={questionnaire.name}
                      questions={questionnaire.questions}
                      onChange={(questions) => updateQuestionnaire(questionnaire.key, { questions })}
                    />
                  </div>
                ))}
              </TabPanel>
            </div>
          </Tabs>

          <DialogFooter className="items-center border-t border-border px-6 py-3">
            {!isEditing && <p className="text-muted-foreground mr-auto text-xs">Saved as a draft. Runners can't see it until you publish.</p>}
            <Button type="button" variant="outline" onClick={handlePreview}>
              Preview
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {isEditing ? 'Save Changes' : 'Create Draft'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      <MarathonPreviewDialog open={previewOpen} onOpenChange={setPreviewOpen} data={previewData} />
    </Dialog>
  )
}

/** Kept mounted while hidden so its uncontrolled inputs still reach the FormData on save. */
function TabPanel({ value, hint, children }: { value: string; hint: string; children: ReactNode }) {
  return (
    <TabsContent value={value} forceMount data-tab={value} className="flex flex-col gap-4 pt-4 data-[state=inactive]:hidden">
      <p className="text-muted-foreground text-sm">{hint}</p>
      {children}
    </TabsContent>
  )
}

function PackageSection({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-md bg-muted/40 p-3">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-muted-foreground text-xs">{hint}</p>
      </div>
      {children}
    </div>
  )
}

function Field({
  label,
  name,
  type = 'text',
  required,
  defaultValue,
}: {
  label: string
  name: string
  type?: string
  required?: boolean
  defaultValue?: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} type={type} required={required} defaultValue={defaultValue} />
    </div>
  )
}
