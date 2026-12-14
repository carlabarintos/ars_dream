import { toDateInputValue } from '@/lib/utils'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { PlusIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'

import { MarathonBanner } from '@/components/MarathonBanner'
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
import { Textarea } from '@/components/ui/textarea'
import { useAuthStore } from '@/features/auth/auth-store'
import type { Marathon, MarathonPackage, MarathonQuestion, QuestionType } from '@/types'

import {
  createMarathon,
  getPackageDescription,
  updateMarathon,
  uploadMarathonBanner,
  uploadMarathonPackageOffer,
  uploadMarathonPackagePhoto,
} from '@/features/marathons/api'
import { useQuestionnaireTemplates } from '@/features/questionnaire-templates/use-questionnaire-templates'
import { DEFAULT_QUESTIONNAIRE_NAME, getQuestionnaires } from '@/features/registrations/registration-flow'

import { MarathonPreviewDialog, type MarathonPreviewData } from './MarathonPreviewDialog'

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
}

interface QuestionRow {
  rowId: number
  /** The question's persisted id — kept stable across edits so existing registrants' answers stay matched to it. */
  id: string
  label: string
  type: QuestionType
  required: boolean
  /** Comma-separated choices, only used for 'dropdown' items. */
  options: string
}

interface QuestionnaireRow {
  key: number
  name: string
  rows: QuestionRow[]
}

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  bool: 'Yes/No',
  text: 'Short text',
  int: 'Number',
  dropdown: 'Multiple choice',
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
  }))
}

function toQuestionRows(questions: MarathonQuestion[] | undefined): QuestionRow[] {
  return (questions ?? []).map((question) => ({
    rowId: nextRowId++,
    id: question.id,
    label: question.label,
    type: question.type,
    required: question.required,
    options: (question.options ?? []).join(', '),
  }))
}

function toQuestionnaireRows(marathon: Marathon | undefined): QuestionnaireRow[] {
  return getQuestionnaires(marathon).map((questionnaire) => ({
    key: nextRowId++,
    name: questionnaire.name,
    rows: toQuestionRows(questionnaire.questions),
  }))
}

function toQuestions(questionnaires: QuestionnaireRow[]): MarathonQuestion[] {
  return questionnaires.flatMap((questionnaire) =>
    questionnaire.rows
      .filter((row) => row.label.trim())
      .map((row) => ({
        id: row.id,
        label: row.label.trim(),
        type: row.type,
        required: row.required,
        questionnaire: questionnaire.name.trim() || DEFAULT_QUESTIONNAIRE_NAME,
        ...(row.type === 'dropdown'
          ? { options: row.options.split(',').map((option) => option.trim()).filter(Boolean) }
          : {}),
      })),
  )
}

export function MarathonFormDialog({
  marathon,
  trigger,
}: {
  /** When provided, the dialog edits this marathon instead of creating a new one. */
  marathon?: Marathon
  /** Custom trigger element; defaults to a "New Marathon" or "Edit" button. */
  trigger?: ReactNode
}) {
  const isEditing = marathon != null
  const [open, setOpen] = useState(false)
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
  const [questionsOpen, setQuestionsOpen] = useState(false)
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
    const rows = toQuestionRows(template.questions).map((row) => ({ ...row, id: crypto.randomUUID() }))
    setQuestionnaires((list) => [...list, { key: nextRowId++, name: template.title, rows }])
  }

  function addQuestionnaire() {
    setQuestionnaires((list) => [...list, { key: nextRowId++, name: '', rows: [] }])
  }

  function updateQuestionnaire(key: number, patch: Partial<Omit<QuestionnaireRow, 'key'>>) {
    setQuestionnaires((list) => list.map((q) => (q.key === key ? { ...q, ...patch } : q)))
  }

  function removeQuestionnaire(key: number) {
    setQuestionnaires((list) => list.filter((q) => q.key !== key))
  }

  function updateRows(key: number, update: (rows: QuestionRow[]) => QuestionRow[]) {
    setQuestionnaires((list) => list.map((q) => (q.key === key ? { ...q, rows: update(q.rows) } : q)))
  }

  function addQuestion(key: number) {
    updateRows(key, (rows) => [
      ...rows,
      { rowId: nextRowId++, id: crypto.randomUUID(), label: '', type: 'bool', required: false, options: '' },
    ])
  }

  function removeQuestion(key: number, rowId: number) {
    updateRows(key, (rows) => rows.filter((row) => row.rowId !== rowId))
  }

  function updateQuestionRow(key: number, rowId: number, patch: Partial<Omit<QuestionRow, 'rowId' | 'id'>>) {
    updateRows(key, (rows) => rows.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)))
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
      }
      setOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant={isEditing ? 'outline' : 'default'} size={isEditing ? 'sm' : 'default'}>
            {isEditing ? 'Edit' : 'New Marathon'}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Marathon' : 'New Marathon'}</DialogTitle>
        </DialogHeader>
        <form ref={formRef} onSubmit={handleSubmit} className="flex flex-col gap-3">
          <Field label="Title" name="title" required defaultValue={marathon?.title} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              name="description"
              required
              defaultValue={marathon?.description}
            />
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
          <Field label="Location" name="location" required defaultValue={marathon?.location} />
          <Field label="Internal code (optional, not shown to customers)" name="code" defaultValue={marathon?.code} />
          <div className="grid grid-cols-3 gap-3">
            <Field
              label="Event date"
              name="eventDate"
              type="date"
              defaultValue={marathon?.eventDate ? toDateInputValue(marathon.eventDate.toDate()) : undefined}
            />
            <Field
              label="Registration opens"
              name="registrationOpensAt"
              type="date"
              defaultValue={marathon?.registrationOpensAt ? toDateInputValue(marathon.registrationOpensAt.toDate()) : undefined}
            />
            <Field
              label="Registration closes"
              name="registrationClosesAt"
              type="date"
              defaultValue={marathon?.registrationClosesAt ? toDateInputValue(marathon.registrationClosesAt.toDate()) : undefined}
            />
          </div>
          <Field
            label="Capacity (optional — leave blank if not set yet; users can still join the waitlist)"
            name="capacity"
            type="number"
            defaultValue={marathon?.capacity ? String(marathon.capacity) : undefined}
          />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="feedDeadline">Show in feed until (optional)</Label>
            <Input
              id="feedDeadline"
              type="date"
              value={feedDeadline}
              onChange={(e) => setFeedDeadline(e.target.value)}
            />
            <p className="text-muted-foreground text-xs">
              After this date the marathon drops off the Home feed. Independent of the registration
              deadline and status below — leave blank to show for as long as it's published.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="paymentInstructions">Payment instructions (optional)</Label>
            <Textarea
              id="paymentInstructions"
              name="paymentInstructions"
              placeholder="Bank transfer to Account #... / GCash to ..."
              defaultValue={marathon?.paymentInstructions}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field
              label="Accept offer within, days"
              name="offerAcceptanceDays"
              type="number"
              defaultValue={(marathon?.offerAcceptanceDays ?? 1).toString()}
            />
            <Field
              label="Deposit due, days after acceptance (optional)"
              name="depositDueDays"
              type="number"
              defaultValue={(marathon?.depositDueDays ?? 1).toString()}
            />
            <Field
              label="Remaining balance due (optional)"
              name="balanceDeadline"
              type="date"
              defaultValue={marathon?.balanceDeadline && toDateInputValue(marathon.balanceDeadline.toDate())}
            />
          </div>
          <p className="text-muted-foreground -mt-1 text-xs">
            The offer must be accepted within that many days of being sent, and the deposit falls due that many
            days after it's accepted. Both appear in the offer email; deposit and balance due dates on the invoice. Set each package's
            deposit amount below.
          </p>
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
            <p className="text-muted-foreground text-xs">
              Shown only in the offer email, below the notes — not on the marathon page.
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sharedInclusions">Included in every package (optional)</Label>
            <Textarea
              id="sharedInclusions"
              name="sharedInclusions"
              placeholder={'One per line (each becomes a bullet)\nRace bib & entry\nAirport transfers'}
              rows={3}
              defaultValue={marathon?.sharedInclusions}
            />
            <p className="text-muted-foreground text-xs">
              Shown once above the packages, so you don't repeat them in each package's details.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <Label>Packages</Label>
              <Button type="button" variant="outline" size="sm" onClick={addPackage}>
                <PlusIcon className="size-3.5" />
                Add package
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">
              Each package is a selectable option for this event, e.g. "Standard" vs "VIP", with its
              own price and details.
            </p>

            {packageRows.length === 0 && (
              <p className="text-muted-foreground rounded-md border border-dashed border-border p-3 text-center text-xs">
                No packages yet. Add at least one.
              </p>
            )}

            {packageRows.map((pkg) => (
              <div key={pkg.id} className="flex flex-col gap-2 rounded-md border border-border p-3">
                <div className="flex items-center gap-2">
                  <Input
                    placeholder="Package name (e.g. Standard)"
                    value={pkg.name}
                    onChange={(e) => updatePackageField(pkg.id, 'name', e.target.value)}
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removePackage(pkg.id)}
                    aria-label="Remove package"
                  >
                    <XIcon className="size-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`pkg-price-${pkg.id}`} className="text-muted-foreground text-xs">
                      Price
                    </Label>
                    <Input
                      id={`pkg-price-${pkg.id}`}
                      type="number"
                      placeholder="TBA"
                      value={pkg.priceAmount}
                      onChange={(e) => updatePackageField(pkg.id, 'priceAmount', e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`pkg-currency-${pkg.id}`} className="text-muted-foreground text-xs">
                      Currency
                    </Label>
                    <Input
                      id={`pkg-currency-${pkg.id}`}
                      value={pkg.priceCurrency}
                      onChange={(e) => updatePackageField(pkg.id, 'priceCurrency', e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`pkg-deposit-${pkg.id}`} className="text-muted-foreground text-xs">
                      Deposit per runner (optional)
                    </Label>
                    <Input
                      id={`pkg-deposit-${pkg.id}`}
                      type="number"
                      placeholder="No deposit"
                      value={pkg.depositAmount}
                      onChange={(e) => updatePackageField(pkg.id, 'depositAmount', e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`pkg-runners-${pkg.id}`} className="text-muted-foreground text-xs">
                      Runners
                    </Label>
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

                <label className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={pkg.adminOnly}
                    onChange={(e) =>
                      setPackageRows((rows) => rows.map((row) => (row.id === pkg.id ? { ...row, adminOnly: e.target.checked } : row)))
                    }
                  />
                  Admin only — hidden from the public package list, for special cases (e.g. a "Shared Room" for 2 runners)
                </label>

                <Textarea
                  placeholder={'Details, one per line (each becomes a bullet)\nRoundtrip airfare\n4-star hotel'}
                  value={pkg.description}
                  onChange={(e) => updatePackageField(pkg.id, 'description', e.target.value)}
                  rows={3}
                />

                <div className="flex flex-col gap-1.5 pl-3">
                  <Label className="text-muted-foreground text-xs">
                    Add-ons (extras a registrant can toggle on, e.g. "Add Companion"; mark mandatory to always include)
                  </Label>
                  {pkg.addOns.map((addOn) => (
                    <div key={addOn.id} className="flex items-center gap-2">
                      <Input
                        placeholder="Add-on name (e.g. Add Companion)"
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
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="self-start"
                    onClick={() => addAddOnRow(pkg.id)}
                  >
                    <PlusIcon className="size-3.5" />
                    Add add-on
                  </Button>
                </div>

                <div className="flex flex-col gap-1.5 pl-3">
                  <Label className="text-muted-foreground text-xs">
                    Photos (optional, shown as a carousel to registrants)
                  </Label>
                  {pkg.photos.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {pkg.photos.map((photo) => (
                        <div key={photo.id} className="relative">
                          <img
                            src={photo.url}
                            alt=""
                            className="h-16 w-16 rounded-md border border-border object-cover"
                          />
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
                      onChange={(e) => {
                        addPackagePhotos(pkg.id, e.target.files)
                        e.target.value = ''
                      }}
                    />
                  )}
                </div>

                <div className="flex flex-col gap-1.5 pl-3">
                  <Label className="text-muted-foreground text-xs">
                    Standard offer image (optional — previewed and sendable to a registrant when accepting them)
                  </Label>
                  {pkg.offer && (
                    <div className="relative w-fit">
                      <img
                        src={pkg.offer.url}
                        alt=""
                        className="h-24 w-24 rounded-md border border-border object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setPackageOffer(pkg.id, null)}
                        aria-label="Remove offer image"
                        className="bg-background absolute -top-1.5 -right-1.5 rounded-full border border-border p-0.5"
                      >
                        <XIcon className="size-3" />
                      </button>
                    </div>
                  )}
                  {!pkg.offer && (
                    <Input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        setPackageOffer(pkg.id, e.target.files?.[0] ?? null)
                        e.target.value = ''
                      }}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="packageNotes">Notes (optional)</Label>
            <Textarea
              id="packageNotes"
              name="packageNotes"
              placeholder={'One per line (each becomes a bullet)\nVisa fees not included\nPrices subject to change'}
              rows={3}
              defaultValue={marathon?.packageNotes}
            />
            <p className="text-muted-foreground text-xs">Shown once below the packages.</p>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Questionnaires</Label>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3">
              <p className="text-muted-foreground text-sm">
                {questionnaires.length === 0
                  ? 'No questionnaires configured.'
                  : questionnaires
                      .map((q) => `${q.name.trim() || DEFAULT_QUESTIONNAIRE_NAME} (${q.rows.length} items)`)
                      .join(', ')}
              </p>
              <Button type="button" variant="outline" size="sm" onClick={() => setQuestionsOpen(true)}>
                Edit questions
              </Button>
            </div>
          </div>

          <DialogFooter>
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
      <Dialog open={questionsOpen} onOpenChange={setQuestionsOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Questionnaires</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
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
                Add questionnaire
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">
              Named questionnaires (e.g. Terms &amp; Conditions, Health Declaration) registrants answer once
              their deposit is approved — each shows up as its own link on their booking. Add one from a saved
              template, then edit freely below — changes here don't affect the template or other marathons.
              Manage templates from the admin dashboard's "Manage Questionnaire Templates" link.
            </p>

            {questionnaires.length === 0 && (
              <p className="text-muted-foreground rounded-md border border-dashed border-border p-3 text-center text-xs">
                No questionnaires configured.
              </p>
            )}

            {questionnaires.map((questionnaire) => (
              <div key={questionnaire.key} className="bg-muted/30 flex flex-col gap-2 rounded-md border border-border p-3">
                <div className="flex items-center gap-2">
                  <Input
                    placeholder="Questionnaire name (e.g. Terms & Conditions)"
                    value={questionnaire.name}
                    onChange={(e) => updateQuestionnaire(questionnaire.key, { name: e.target.value })}
                    className="flex-1 font-medium"
                  />
                  <Button type="button" variant="outline" size="sm" onClick={() => addQuestion(questionnaire.key)}>
                    <PlusIcon className="size-3.5" />
                    Add item
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeQuestionnaire(questionnaire.key)}
                    aria-label="Remove questionnaire"
                  >
                    <XIcon className="size-4" />
                  </Button>
                </div>

                {questionnaire.rows.length === 0 && (
                  <p className="text-muted-foreground text-center text-xs">No items yet.</p>
                )}

                {questionnaire.rows.map((question) => (
                  <div key={question.rowId} className="bg-background flex flex-col gap-2 rounded-md border border-border p-3">
                    <div className="flex items-center gap-2">
                      <Input
                        placeholder="Item label (e.g. I agree to the terms & conditions)"
                        value={question.label}
                        onChange={(e) => updateQuestionRow(questionnaire.key, question.rowId, { label: e.target.value })}
                        className="flex-1"
                      />
                      <Select
                        value={question.type}
                        onValueChange={(value) =>
                          updateQuestionRow(questionnaire.key, question.rowId, { type: value as QuestionType })
                        }
                      >
                        <SelectTrigger className="w-40">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(QUESTION_TYPE_LABELS).map(([value, label]) => (
                            <SelectItem key={value} value={value}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeQuestion(questionnaire.key, question.rowId)}
                        aria-label="Remove item"
                      >
                        <XIcon className="size-4" />
                      </Button>
                    </div>
                    <div className="flex items-center gap-4 pl-1">
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={question.required}
                          onChange={(e) =>
                            updateQuestionRow(questionnaire.key, question.rowId, { required: e.target.checked })
                          }
                        />
                        Required
                      </label>
                      {question.type === 'dropdown' && (
                        <Input
                          placeholder="Choices, comma-separated (e.g. Vegetarian, Vegan, None)"
                          value={question.options}
                          onChange={(e) =>
                            updateQuestionRow(questionnaire.key, question.rowId, { options: e.target.value })
                          }
                          className="flex-1"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => setQuestionsOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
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
