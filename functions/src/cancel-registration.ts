import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'

import { db } from './admin.js'
import { logAuditEntry } from './audit-log.js'
import {
  DEPOSIT_MISSED_COPY,
  OFFER_EXPIRED_COPY,
  OFFER_WITHDRAWN_COPY,
  getOfferAcceptanceDeadline,
} from './email-template.js'
import { APP_URL, notifyUser } from './notify-user.js'
import { requireAdmin } from './require-admin.js'
import { resendApiKey } from './send-email.js'
import { withSentry } from './sentry.js'

// The Functions emulator has no real App Check backend to attest against
// (the local demo- project isn't a real Firebase project), so enforcement
// is skipped only there; every deployed environment enforces it.
const enforceAppCheck = process.env.FUNCTIONS_EMULATOR !== 'true'

// Every non-terminal status a registrant can still back out of themselves.
// Routed through this callable rather than a client-side rule (unlike the
// terms/payment self-updates in firestore.rules) because a 'confirmed'
// registration holds a counted seat in marathons.confirmedCount that must be
// released atomically with the status change — the same reason
// acceptRegistration/confirmPayment run server-side instead of client writes.
export const CANCELLABLE_STATUSES = [
  'queued',
  'accepted',
  'terms_accepted',
  'payment_submitted',
  'payment_rejected',
  'deposit_paid',
  'final_invoiced',
  'confirmed',
]

interface CancelRegistrationInput {
  registrationId: string
  /** Required when an admin cancels a booking whose deposit was approved (e.g. refunded); shown in its history. */
  reason?: string
}

export const cancelRegistration = onCall<CancelRegistrationInput>(
  { enforceAppCheck, secrets: [resendApiKey] },
  withSentry(async (request: CallableRequest<CancelRegistrationInput>) => {
    const uid = request.auth?.uid
    if (!uid) {
      throw new HttpsError('unauthenticated', 'You must be signed in.')
    }
    const { registrationId } = request.data
    const reason = request.data.reason?.trim()
    let cancelledByAdmin = false
    let registration: FirebaseFirestore.DocumentData = {}

    await db.runTransaction(async (transaction) => {
      const registrationRef = db.collection('registrations').doc(registrationId)
      const registrationSnap = await transaction.get(registrationRef)
      if (!registrationSnap.exists) {
        throw new HttpsError('not-found', 'Registration not found.')
      }
      registration = registrationSnap.data()!
      // Admins may cancel anyone's registration, e.g. one flagged overdue by
      // flagOverdueRegistrations.
      if (registration.userId !== uid) {
        await requireAdmin(request)
        cancelledByAdmin = true
      }
      if (!CANCELLABLE_STATUSES.includes(registration.status)) {
        throw new HttpsError('failed-precondition', 'This registration can no longer be cancelled.')
      }
      // 'confirmed' covers bookings fully paid before depositPaidAt existed.
      if (cancelledByAdmin && (registration.depositPaidAt || registration.status === 'confirmed') && !reason) {
        throw new HttpsError('invalid-argument', 'A reason is required to cancel a paid booking.')
      }

      transaction.update(registrationRef, {
        status: 'cancelled',
        cancelledAt: new Date(),
        // Read by the booking history entry (booking-event.ts) to say who cancelled.
        cancelledBy: registration.userId === uid ? 'user' : 'admin',
        cancelReason: (cancelledByAdmin && reason) || FieldValue.delete(),
        // What restoreRegistration puts back.
        statusBeforeCancel: registration.status,
        updatedAt: new Date(),
      })

      // depositPaidAt marks a seat counted at deposit approval; plain 'confirmed' covers bookings confirmed before that step existed.
      if (registration.status === 'confirmed' || registration.depositPaidAt) {
        const marathonRef = db.collection('marathons').doc(registration.marathonId)
        transaction.update(marathonRef, { confirmedCount: FieldValue.increment(-((registration.seatCount as number | undefined) ?? 1)) })
      }
    })

    if (cancelledByAdmin) {
      await logAuditEntry({
        actorId: uid,
        action: 'registration_cancelled',
        targetType: 'registration',
        targetId: registrationId,
        metadata: {
          marathonId: registration.marathonId as string,
          userId: registration.userId as string,
          ...(reason && { reason }),
        },
      })
      if (registration.status === 'accepted') {
        const marathon = (await db.collection('marathons').doc(registration.marathonId).get()).data()
        const marathonTitle: string | undefined = marathon?.title
        const expired =
          !registration.partOf &&
          registration.offeredAt &&
          getOfferAcceptanceDeadline(registration.offeredAt.toDate(), marathon?.offerAcceptanceDays).getTime() < Date.now()
        const copy = expired ? OFFER_EXPIRED_COPY : OFFER_WITHDRAWN_COPY
        await notifyUser({
          userId: registration.userId,
          registrationId,
          pushTitle: copy.title,
          pushBody: copy.body,
          emailSubject: marathonTitle ? `${copy.title} — ${marathonTitle}` : copy.title,
          emailBody: marathonTitle ? `Your offer for the ${marathonTitle} tour: ${copy.body}` : copy.body,
          ctaLabel: 'Rejoin the Waitlist',
          ctaUrl: APP_URL,
        })
        return { status: 'cancelled' }
      }
      // A rejected deposit proof that was never re-uploaded counts as missing too; an admin decides, so no auto-flag needed.
      const awaitingDeposit =
        registration.status === 'terms_accepted' || (registration.status === 'payment_rejected' && !registration.finalInvoice)
      if (awaitingDeposit) {
        const marathon = (await db.collection('marathons').doc(registration.marathonId).get()).data()
        const marathonTitle: string | undefined = marathon?.title
        const copy = DEPOSIT_MISSED_COPY
        await notifyUser({
          userId: registration.userId,
          registrationId,
          pushTitle: copy.title,
          pushBody: copy.body,
          emailSubject: marathonTitle ? `${copy.title} — ${marathonTitle}` : copy.title,
          emailBody: marathonTitle ? `Your booking for the ${marathonTitle} tour: ${copy.body}` : copy.body,
          ctaLabel: 'Rejoin the Waitlist',
          ctaUrl: APP_URL,
        })
        return { status: 'cancelled' }
      }
      const body = 'Your registration was cancelled by ARS Dream. Message us if you think this is a mistake.'
      await notifyUser({
        userId: registration.userId,
        registrationId,
        pushTitle: 'Registration cancelled',
        pushBody: body,
        emailSubject: 'Registration cancelled',
        emailBody: body,
      })
    }

    return { status: 'cancelled' }
  }),
)
