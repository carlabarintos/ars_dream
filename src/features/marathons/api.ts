import {
  addDoc,
  collection,
  deleteField,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { httpsCallable } from 'firebase/functions'

import { db, functions, storage } from '@/firebase/config'
import { shrinkImage } from '@/lib/shrink-image'
import type { Marathon, MarathonPackage, MarathonQuestion, MarathonStatus } from '@/types'
import type { MarathonRestoreInput } from '@/features/admin/export-import/serialize'

/** A package's description, falling back to its legacy label/value `details` for packages saved before descriptions existed. */
export function getPackageDescription(pkg: MarathonPackage): string {
  return pkg.description ?? (pkg.details ?? []).map((detail) => `${detail.label}: ${detail.value}`).join('\n')
}

/** Splits free text into non-empty, trimmed lines — one bullet each. */
export function toBulletLines(text: string | undefined): string[] {
  return (text ?? '').split('\n').map((line) => line.trim()).filter(Boolean)
}

/** Admin-set order (`sortOrder`, lower first), then newest first for marathons never reordered. */
export function compareManualOrder(a: Marathon, b: Marathon) {
  return (
    (a.sortOrder ?? Infinity) - (b.sortOrder ?? Infinity) ||
    b.createdAt.toDate().getTime() - a.createdAt.toDate().getTime()
  )
}

const marathonsRef = collection(db, 'marathons')

/** Saves the admin's up/down ordering: each id's position in the list becomes its `sortOrder`. */
export async function reorderMarathons(orderedIds: string[]) {
  const batch = writeBatch(db)
  orderedIds.forEach((id, index) => batch.update(doc(db, 'marathons', id), { sortOrder: index }))
  await batch.commit()
}

export function subscribeToPublishedMarathons(onData: (marathons: Marathon[]) => void) {
  const q = query(marathonsRef, where('status', '==', 'published'), orderBy('eventDate', 'asc'))
  return onSnapshot(q, (snapshot) => {
    onData(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as Marathon))
  })
}

export function subscribeToAllMarathons(onData: (marathons: Marathon[]) => void) {
  const q = query(marathonsRef, orderBy('eventDate', 'asc'))
  return onSnapshot(q, (snapshot) => {
    onData(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as Marathon))
  })
}

/** One-shot read of every marathon, for admin data export — see subscribeToAllMarathons for why an unfiltered admin query is safe under firestore.rules. */
export async function getAllMarathonsOnce(): Promise<Marathon[]> {
  const snapshot = await getDocs(query(marathonsRef, orderBy('eventDate', 'asc')))
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as Marathon)
}

export function subscribeToMarathon(marathonId: string, onData: (marathon: Marathon | null) => void) {
  return onSnapshot(doc(db, 'marathons', marathonId), (snapshot) => {
    onData(snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as Marathon) : null)
  })
}

/** Uploads an admin-selected banner image and returns its public download URL, for use as `MarathonInput.bannerImageUrl`. */
export async function uploadMarathonBanner(file: File): Promise<string> {
  return uploadPublicImage('marathon-banners', file)
}

/** Mirrors storage.rules' size/type limits up front — Storage otherwise rejects with a vague "permission denied". */
async function uploadPublicImage(folder: string, file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error(`"${file.name}" isn't a supported image. Use JPG, PNG or WebP.`)
  }
  if (file.size >= 10 * 1024 * 1024) {
    throw new Error(`"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB. Images must be under 10 MB.`)
  }
  const storageRef = ref(storage, `${folder}/${crypto.randomUUID()}-${file.name}`)
  // Every upload gets its own path, so a browser can keep its copy for good. Firebase's default is to re-check it on every visit.
  await uploadBytes(storageRef, await shrinkImage(file), { cacheControl: 'public, max-age=31536000, immutable' })
  return getDownloadURL(storageRef)
}

const shrinkMarathonImagesCallable = httpsCallable<
  undefined,
  { processed: number; failed: number; bytesBefore: number; bytesAfter: number }
>(functions, 'shrinkMarathonImages', { timeout: 540_000 }) // As long as the function itself may run; the default is 70 s.

/** Shrinks every marathon image uploaded before uploadPublicImage did it, keeping their URLs. Skips ones already done. */
export async function shrinkMarathonImages() {
  const result = await shrinkMarathonImagesCallable()
  return result.data
}

/** Uploads an admin-selected package photo and returns its public download URL, for use in `MarathonPackage.photoUrls`. */
export async function uploadMarathonPackagePhoto(file: File): Promise<string> {
  return uploadPublicImage('marathon-packages', file)
}

/** Uploads an admin-selected standard offer image and returns its public download URL, for use as `MarathonPackage.offerImageUrl`. */
export async function uploadMarathonPackageOffer(file: File): Promise<string> {
  return uploadPublicImage('marathon-package-offers', file)
}

export interface MarathonInput {
  title: string
  description: string
  bannerImageUrl: string
  bannerVertical: boolean
  bannerSideImageUrl: string
  location: string
  code: string
  eventDate: Date | null
  registrationOpensAt: Date | null
  registrationClosesAt: Date | null
  capacity: number | null
  paymentInstructions: string
  sharedInclusions: string
  packageNotes: string
  hotelDetails: string
  /** Empty string means no hotel image. */
  hotelImageUrl: string
  packages: MarathonPackage[]
  questions: MarathonQuestion[]
  /** null clears an existing deadline; undefined/omitted leaves it unset (create) or untouched (update is not possible this way — pass null to clear). */
  feedDeadline?: Date | null
  /** Same null-clears semantics as feedDeadline. */
  /** null clears it (falls back to the 1-day default). */
  offerAcceptanceDays?: number | null
  /** null clears it. */
  depositDueDays?: number | null
  balanceDeadline?: Date | null
}

export async function createMarathon(input: MarathonInput, createdBy: string) {
  const { feedDeadline, offerAcceptanceDays, depositDueDays, balanceDeadline, ...rest } = input
  await addDoc(marathonsRef, {
    ...rest,
    ...(feedDeadline ? { feedDeadline } : {}),
    ...(offerAcceptanceDays ? { offerAcceptanceDays } : {}),
    ...(depositDueDays ? { depositDueDays } : {}),
    ...(balanceDeadline ? { balanceDeadline } : {}),
    confirmedCount: 0,
    cycle: 1,
    status: 'draft' satisfies MarathonStatus,
    createdBy,
    createdAt: serverTimestamp(),
  })
}

export async function updateMarathon(marathonId: string, input: MarathonInput) {
  const { feedDeadline, offerAcceptanceDays, depositDueDays, balanceDeadline, ...rest } = input
  await updateDoc(doc(db, 'marathons', marathonId), {
    ...rest,
    feedDeadline: feedDeadline ?? deleteField(),
    offerAcceptanceDays: offerAcceptanceDays || deleteField(),
    depositDueDays: depositDueDays || deleteField(),
    balanceDeadline: balanceDeadline ?? deleteField(),
  })
}

export async function setMarathonStatus(marathonId: string, status: MarathonStatus) {
  await updateDoc(doc(db, 'marathons', marathonId), { status })
}

/** Moves a published marathon back to draft, refusing once anyone has registered — drafts are unreadable to non-admins, so their bookings would lose the event's details. */
export async function unpublishMarathon(marathonId: string) {
  const existing = await getDocs(
    query(collection(db, 'registrations'), where('marathonId', '==', marathonId), limit(1)),
  )
  if (!existing.empty) {
    throw new Error('People have already joined this marathon. Close it instead so their bookings stay visible.')
  }
  await setMarathonStatus(marathonId, 'draft')
}

const reopenMarathonCallable = httpsCallable<{ marathonId: string }, { newCycle: number; carriedForward: number }>(
  functions,
  'reopenMarathon',
)

/**
 * Starts a fresh registration round on a closed marathon: everyone still queued or
 * mid-pipeline (accepted/terms_accepted/payment_submitted) gets a new queue-scoped
 * registration for the new cycle, in their original order; confirmed/rejected/
 * payment_rejected registrations are left untouched as history. confirmedCount resets
 * to 0 since the new round gets the marathon's full capacity again.
 */
export async function reopenMarathon(marathonId: string) {
  const result = await reopenMarathonCallable({ marathonId })
  return result.data
}

/**
 * Restore-from-backup only: writes the full doc at its original id via setDoc
 * (never addDoc) so existing registrations' marathonId references stay valid.
 * confirmedCount is deliberately not part of this write — it's a server-derived
 * counter (see confirmPayment's transaction) and is always recomputed live by
 * the restore plan after registrations are restored, never trusted from a CSV.
 */
export async function restoreMarathon(input: MarathonRestoreInput) {
  const { id, ...data } = input
  await setDoc(doc(db, 'marathons', id), { ...data, confirmedCount: 0 })
}

/** Restore-from-backup only: overwrites confirmedCount with a freshly recomputed value (see countConfirmedRegistrations) — never with a value taken from a CSV. */
export async function setConfirmedCount(marathonId: string, confirmedCount: number) {
  await updateDoc(doc(db, 'marathons', marathonId), { confirmedCount })
}
