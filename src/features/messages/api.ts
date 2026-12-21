import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'

import { db, functions, storage } from '@/firebase/config'
import type { Announcement, GroupEmailLog, GroupMessage, MessageSenderRole, PersonalMessage, PersonalThread, Registration } from '@/types'

const personalThreadsRef = collection(db, 'personalThreads')
const announcementsRef = collection(db, 'announcements')
const groupMessagesRef = collection(db, 'groupMessages')

function personalMessagesRef(userId: string) {
  return collection(db, 'personalThreads', userId, 'messages')
}

export function subscribeToPersonalThreadMessages(userId: string, onData: (messages: PersonalMessage[]) => void) {
  const q = query(personalMessagesRef(userId), orderBy('createdAt', 'asc'))
  return onSnapshot(q, (snapshot) => {
    onData(snapshot.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as PersonalMessage))
  })
}

export async function sendPersonalMessage(
  userId: string,
  senderId: string,
  senderRole: MessageSenderRole,
  text: string,
  imageUrl?: string,
  /** Tags the message to a booking so it also shows in that booking's chat. */
  about?: { registrationId: string; registrationLabel: string },
) {
  await addDoc(personalMessagesRef(userId), {
    senderId,
    senderRole,
    text,
    ...(imageUrl ? { imageUrl } : {}),
    ...about,
    createdAt: serverTimestamp(),
  })

  await setDoc(
    doc(personalThreadsRef, userId),
    {
      userId,
      lastMessageText: text,
      lastMessageAt: serverTimestamp(),
      lastMessageSenderRole: senderRole,
      unreadByUser: senderRole === 'admin',
      unreadByAdmin: senderRole === 'user',
      createdAt: serverTimestamp(),
    },
    { merge: true },
  )
}

export async function markPersonalThreadRead(userId: string, viewer: MessageSenderRole) {
  await setDoc(
    doc(personalThreadsRef, userId),
    viewer === 'admin' ? { unreadByAdmin: false } : { unreadByUser: false },
    { merge: true },
  )
}

export function subscribeToPersonalThread(userId: string, onData: (thread: PersonalThread | null) => void) {
  return onSnapshot(doc(personalThreadsRef, userId), (snapshot) => {
    onData(snapshot.exists() ? ({ ...snapshot.data({ serverTimestamps: 'estimate' }) } as PersonalThread) : null)
  })
}

export function subscribeToAllPersonalThreads(onData: (threads: PersonalThread[]) => void) {
  const q = query(personalThreadsRef, orderBy('lastMessageAt', 'desc'))
  return onSnapshot(q, (snapshot) => {
    onData(snapshot.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }) }) as PersonalThread))
  })
}

export function subscribeToAnnouncements(onData: (announcements: Announcement[]) => void) {
  const q = query(announcementsRef, orderBy('createdAt', 'desc'))
  return onSnapshot(q, (snapshot) => {
    onData(snapshot.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as Announcement))
  })
}

/** Uploads an admin-selected banner image and returns its public download URL, for use as `AnnouncementInput.bannerImageUrl`. */
export async function uploadAnnouncementBanner(file: File): Promise<string> {
  const storageRef = ref(storage, `announcement-banners/${crypto.randomUUID()}-${file.name}`)
  await uploadBytes(storageRef, file)
  return getDownloadURL(storageRef)
}

export interface AnnouncementInput {
  title: string
  body: string
  bannerImageUrl?: string
  audience: Announcement['audience']
  targetMarathonId?: string
  targetUserIds?: string[]
  feedDeadline?: Date
}

export async function createAnnouncement(input: AnnouncementInput, createdBy: string) {
  await addDoc(announcementsRef, {
    ...input,
    createdBy,
    createdAt: serverTimestamp(),
  })
}

export interface GroupEmailInput {
  audience: Announcement['audience']
  targetMarathonId?: string
  targetUserIds?: string[]
  cc: string[]
  subject: string
  html: string
  attachmentPaths: string[]
}

/** Uploads a file to attach to a group email and returns its Storage path, for `GroupEmailInput.attachmentPaths`. */
export async function uploadGroupEmailAttachment(file: File): Promise<string> {
  const path = `group-email-attachments/${crypto.randomUUID()}/${file.name}`
  await uploadBytes(ref(storage, path), file)
  return path
}

/** Uploads an image placed inside a group email's message; `url` previews it in the editor, `path` is how the server embeds it. */
export async function uploadGroupEmailImage(file: File) {
  const path = await uploadGroupEmailAttachment(file)
  return { path, url: await getDownloadURL(ref(storage, path)) }
}

const groupEmailSettingsRef = doc(db, 'settings', 'groupEmail')

/** Shared by every admin's group emails: the From name, and the signature (text and images, e.g. a banner) appended to each. */
export interface GroupEmailSettings {
  fromName: string
  signatureHtml: string
}

export async function getGroupEmailSettings(): Promise<GroupEmailSettings> {
  const data = (await getDoc(groupEmailSettingsRef)).data()
  return { fromName: data?.fromName ?? '', signatureHtml: data?.signatureHtml ?? '' }
}

export async function saveGroupEmailSettings(settings: GroupEmailSettings) {
  await setDoc(groupEmailSettingsRef, settings, { merge: true })
}

const sendGroupEmailCallable = httpsCallable<GroupEmailInput, { sent: number; failed: number }>(functions, 'sendGroupEmail')

/** Emails a group (same audiences as announcements) as a plain email from the admin; see functions/src/send-group-email.ts. */
export async function sendGroupEmail(input: GroupEmailInput) {
  return (await sendGroupEmailCallable(input)).data
}

/** The most recent group emails sent, newest first. */
export function subscribeToGroupEmailLog(onData: (emails: GroupEmailLog[]) => void) {
  const q = query(collection(db, 'groupEmails'), orderBy('sentAt', 'desc'), limit(50))
  return onSnapshot(q, (snapshot) => {
    onData(snapshot.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as GroupEmailLog))
  })
}

export async function deleteAnnouncement(announcementId: string) {
  await deleteDoc(doc(announcementsRef, announcementId))
}

/** Deposit approved and still booked: who 'marathon_confirmed' reaches. Mirrors getTargetUserDocs in functions/src/on-announcement-created.ts. */
const hasDepositedBooking = (r: Registration) => r.depositPaidAt != null && r.status !== 'cancelled' && r.status !== 'rejected'

/** Whether `announcement` should be shown/pushed to a given user, based on its audience targeting. */
export function isAnnouncementVisibleTo(announcement: Announcement, uid: string | undefined, registrations: Registration[]) {
  if (announcement.audience === 'marathon') {
    return registrations.some((r) => r.marathonId === announcement.targetMarathonId)
  }
  if (announcement.audience === 'marathon_confirmed') {
    return registrations.some((r) => r.marathonId === announcement.targetMarathonId && hasDepositedBooking(r))
  }
  if (announcement.audience === 'users') {
    return !!uid && !!announcement.targetUserIds?.includes(uid)
  }
  return true
}

export function subscribeToGroupMessages(onData: (messages: GroupMessage[]) => void) {
  const q = query(groupMessagesRef, orderBy('createdAt', 'asc'))
  return onSnapshot(q, (snapshot) => {
    onData(snapshot.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as GroupMessage))
  })
}

export async function sendGroupMessage(senderId: string, senderRole: MessageSenderRole, text: string) {
  await addDoc(groupMessagesRef, {
    senderId,
    senderRole,
    text,
    createdAt: serverTimestamp(),
  })
}
