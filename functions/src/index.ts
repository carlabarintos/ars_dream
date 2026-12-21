import './global-options.js'

export { acceptRegistration } from './accept-registration.js'
export { confirmPayment } from './confirm-payment.js'
export { applySharedDeposit } from './apply-shared-deposit.js'
export { cancelRegistration } from './cancel-registration.js'
export { restoreRegistration } from './restore-registration.js'
export { transferRegistration } from './transfer-registration.js'
export { sendReminder } from './send-reminder.js'
export { reopenMarathon } from './reopen-marathon.js'
export { bulkWaitlist, claimPendingWaitlist } from './bulk-waitlist.js'
export { createUser } from './create-user.js'
export { sendPasswordReset } from './send-password-reset.js'
export { setUserPassword } from './set-user-password.js'
export { clearOperationalData } from './clear-operational-data.js'
export { onRegistrationStatusChange } from './on-registration-status-change.js'
export { onRegistrationQueueChange } from './on-registration-queue-change.js'
export { checkRunnerLinks, claimRunnerInvite, onRegistrationRunnersChange, resendRunnerInvite } from './on-registration-runners-change.js'
export { onRegistrationCreated } from './booking-event.js'
export { onNewPersonalMessage } from './on-new-personal-message.js'
export { onAnnouncementCreated } from './on-announcement-created.js'
export { sendGroupEmail } from './send-group-email.js'
export { flagOverdueRegistrations } from './flag-overdue-registrations.js'
export { submitReview } from './submit-review.js'
export { onPassportPhotoChange, scanConfirmedPassports } from './scan-passport.js'

// Kept exported (unlike a plain removal) so the code stays intact, but
// deploy.yml deliberately excludes this one from its --only functions:... list
// for now — see the comment there for why, and how to bring it back.
