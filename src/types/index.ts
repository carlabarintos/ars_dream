import type { Timestamp } from 'firebase/firestore'

/** 'finance' can only see the revenue report (RequireFinanceAccess) — no other admin capability. */
export type UserRole = 'user' | 'admin' | 'finance'

export type Gender = 'male' | 'female' | 'other' | 'prefer_not_to_say'

export interface UserProfile {
  uid: string
  displayName: string | null
  email: string | null
  photoURL: string | null
  role: UserRole
  fcmTokens: string[]
  createdAt: Timestamp
  /** Only present for accounts created via the email sign-up form, not Google sign-in. */
  firstName?: string
  middleName?: string | null
  lastName?: string
  contactNumber?: string
  dateOfBirth?: string
  gender?: Gender
  /** Admin only: when this admin last opened each marathon's Queue/Payments page, keyed by marathon id. Compared against `Marathon.lastActivityAt` to flag unseen activity on the dashboard. */
  marathonsSeenAt?: Record<string, Timestamp>
}

export type MarathonStatus = 'draft' | 'published' | 'closed'

/** Legacy label/value fact on a package — superseded by `MarathonPackage.description`, still read for packages saved before that. */
export interface MarathonDetail {
  label: string
  value: string
}

/** An add-on a registrant can toggle on (or that's always included, if `mandatory`) for a package, e.g. "Add Companion" — adds its price on top of the package's base price. Priced in the parent package's currency. */
export interface MarathonPackageAddOn {
  id: string
  name: string
  priceAmount: number
  /** Always included and can't be unticked by the registrant. Absent means optional. */
  mandatory?: boolean
}

/** One selectable tour package within a marathon event, e.g. "Standard" vs "VIP". */
export interface MarathonPackage {
  id: string
  name: string
  priceAmount: number
  priceCurrency: string
  /** Up-front deposit, per runner on a multi-runner package, due `Marathon.depositDueDays` after the offer is accepted, in `priceCurrency`; the rest is due by `Marathon.balanceDeadline`. Absent means no deposit split — the full amount is due. */
  depositAmount?: number
  /** Free-text package details, e.g. inclusions. Line breaks are preserved when shown. */
  description?: string
  /** @deprecated Legacy label/value rows; read via `getPackageDescription`, never written anymore. */
  details?: MarathonDetail[]
  /** Optional photos shown as a carousel on the package selection page. Absent/empty means no carousel is shown. */
  photoUrls?: string[]
  /** Default "standard offer" image shown to an admin (and sendable to the registrant via chat) when accepting a registrant into this package. Absent means no default has been uploaded yet. */
  offerImageUrl?: string
  /** Optional toggleable extras a registrant can add on top of this package, e.g. "Add Companion". Absent/empty means no add-ons are offered. */
  addOns?: MarathonPackageAddOn[]
  /** Runners booked under this package, e.g. 2 for "Runner + Runner" — each needs a passport and questionnaire, and each takes a seat. Absent means 1. */
  runnerCount?: number
  /** Hidden from the public package list, for one-off deals an admin offers or switches a booking to, e.g. a "Shared Room" for two runners. Absent means public. */
  adminOnly?: boolean
}

/** 'section' and 'info' are not questions and never hold an answer: 'section' starts a new page (its label/description the page's heading), 'info' is a title and text shown in place. */
export type QuestionType = 'text' | 'paragraph' | 'bool' | 'int' | 'date' | 'radio' | 'checkboxes' | 'dropdown' | 'section' | 'info' | 'banner'

/** A single registration question an admin defines for a marathon, e.g. an agreement checkbox, emergency contact, dietary restrictions. */
export interface MarathonQuestion {
  id: string
  /** Plain text, for everywhere formatting can't show (answer snapshots, CSV, emails). */
  label: string
  /** The label with the admin's formatting (bold, italics, links…), shown to registrants via RichText. Absent means plain `label`. */
  labelHtml?: string
  /** Help text shown under the label, as HTML (sanitized when shown). */
  description?: string
  type: QuestionType
  required: boolean
  /** Choices for a 'radio' / 'checkboxes' / 'dropdown' item. A 'checkboxes' answer stores the picked ones joined by newlines. */
  options?: string[]
  /** Name of the questionnaire this question belongs to (a marathon can have several, e.g. "Terms & Conditions", "Health Declaration"). Absent on older questions — grouped under DEFAULT_QUESTIONNAIRE_NAME. */
  questionnaire?: string
  /** Image shown full-width at the top of the item's card; for a 'banner' item, the image shown above every page of its questionnaire. Public URL under `marathon-banners/`. */
  imageUrl?: string
  /** Accent colour (hex) for the item's card: top border, plus a light tint on sections/text blocks. */
  color?: string
}

/** A reusable set of registration questions, authored once so admins can start a new marathon's questionnaire from it instead of rebuilding it by hand. Copied into `Marathon.questions` at authoring time — editing a template does not affect marathons that already copied from it. */
export interface QuestionnaireTemplate {
  id: string
  title: string
  questions: MarathonQuestion[]
  createdAt: Timestamp
  updatedAt: Timestamp
}

export interface Marathon {
  id: string
  title: string
  description: string
  bannerImageUrl: string
  /** The banner is a portrait logo: shown uncropped in a side column instead of filling the box. Absent means a wide, cropped banner. */
  bannerVertical?: boolean
  /** Photo filling the pane beside a vertical logo. Absent/empty means plain navy. */
  bannerSideImageUrl?: string
  location: string
  /** Admin-only reference code for matching rows in bulk imports, e.g. "TOKYO-2027". Never shown to registrants. Empty/absent means none. */
  code?: string
  /** null means the date hasn't been announced yet (shown as TBA). Stored as null rather than omitted so orderBy('eventDate') still returns it. */
  eventDate: Timestamp | null
  /** Admin-set position among date-TBA marathons (lower first), set by the up/down arrows on the admin dashboard. Absent sorts after, newest first. */
  sortOrder?: number
  /** null means not announced yet (TBA) — the waitlist is open regardless. */
  registrationOpensAt: Timestamp | null
  /** null means no closing date — registration stays open until the admin closes the marathon or it fills up. */
  registrationClosesAt: Timestamp | null
  /** null means not set yet (TBA): users can still join the waitlist, but offers can't be sent until it's set. */
  capacity: number | null
  confirmedCount: number
  /** Server-maintained: last registrant-driven change (joined, accepted offer, submitted payment, cancelled). */
  lastActivityAt?: Timestamp
  paymentInstructions: string
  /** Inclusions common to every package (e.g. race bib, airport transfers), one per line. Shown once above the package cards instead of repeated in each package's description. */
  sharedInclusions?: string
  /** Event-wide notes (e.g. visa reminders, exclusions), one per line. Shown once below the package cards. */
  packageNotes?: string
  /** Hotel name/address/room details, one per line. Shown only in the offer email (below the notes), not on the marathon page. */
  hotelDetails?: string
  /** Optional hotel photo shown with `hotelDetails` in the offer email. Empty/absent means none. */
  hotelImageUrl?: string
  /** Days after the offer is sent (`Registration.offeredAt`) that the registrant has to accept it; absent means 1. Shown in the offer email and offer step. Past it, flagOverdueRegistrations flags the registration overdue (an admin decides whether to cancel). */
  offerAcceptanceDays?: number
  /** Days after the registrant accepts their offer (`Registration.termsAcceptedAt`) that each package's `depositAmount` is due. */
  depositDueDays?: number
  /** When the remaining balance (total minus deposit) is due. */
  balanceDeadline?: Timestamp
  /** Selectable packages for this event (e.g. Standard, VIP). Absent on events created before this field existed. */
  packages?: MarathonPackage[]
  /** Registration questions a registrant must complete before payment (e.g. an agreement checkbox, emergency contact, dietary restrictions). Absent on events created before this field existed. May originate from a QuestionnaireTemplate copied in at authoring time, but is independent of it thereafter. */
  questions?: MarathonQuestion[]
  /** Once passed, this stops appearing in the Home/Timeline feed — independent of `status`/`registrationClosesAt`, and doesn't affect any other view (e.g. a registrant's My Registrations still shows it). Absent means always shown while published. */
  feedDeadline?: Timestamp
  /** Which registration round this is, starting at 1. Incremented by reopenMarathon each time a closed marathon is reopened for a fresh round — confirmedCount resets to 0 and everyone still active in the old round gets a new cycle-scoped registration in the queue. Absent means cycle 1 (predates this field). */
  cycle?: number
  status: MarathonStatus
  createdBy: string
  createdAt: Timestamp
}

export type RegistrationStatus =
  | 'queued'
  | 'accepted'
  | 'rejected'
  | 'terms_accepted'
  | 'payment_submitted'
  /** Deposit approved (slot locked, counted in confirmedCount); add-ons are worked out over the booking's chat until the admin issues `finalInvoice`. */
  | 'deposit_paid'
  /** Admin issued `finalInvoice`; the registrant accepts the T&C and submits balance proof, which goes back through payment_submitted/payment_rejected. */
  | 'final_invoiced'
  | 'confirmed'
  | 'payment_rejected'
  | 'cancelled'

/** One answer to a marathon's registration question, snapshotting the question's label at submission time. */
export interface QuestionAnswer {
  questionId: string
  label: string
  value: string
}

/** Snapshot of one add-on selected at registration time, so this stays accurate even if the package's add-on is later edited or removed. */
export interface SelectedAddOn {
  addOnId: string
  name: string
  priceAmount: number
}

/** One line on a final invoice; negative amounts are credits (e.g. the deposit already paid, discounts). */
export interface InvoiceLineItem {
  label: string
  amount: number
  /** Marks a credit for money already paid ("Deposit paid", or "Balance paid" on an additional invoice), so the booking total (getRegistrationTotalAmount) can exclude it. */
  isDeposit?: boolean
}

/** Admin-built final invoice, in the registration's `packagePriceCurrency`. Balance due = sum of `items`. */
export interface FinalInvoice {
  items: InvoiceLineItem[]
  dueDate: Timestamp
  issuedAt: Timestamp
}

/** A final invoice replaced by a re-issue (edit or Additional Invoice), kept so the booking's history can show every version. */
export interface SupersededFinalInvoice extends FinalInvoice {
  /** When its balance proof was uploaded — set only if it had been paid (booking confirmed) before it was replaced. */
  paidAt?: Timestamp | null
  /** The balance proof that paid it, if it was paid. */
  paidProofUrls?: string[]
}

/** A rejected/cancelled round of a registration, snapshotted by onRegistrationStatusChange when the registrant rejoins the waitlist (which resets the doc). */
export interface PreviousRound {
  status: 'rejected' | 'cancelled'
  cancelledBy: 'user' | 'admin' | null
  /** Set when the round ended in a slot transfer (transferRegistration). Absent on rounds archived before transfers existed. */
  transferredToName?: string | null
  transferredToEmail?: string | null
  waitlistedAt: Timestamp | null
  offeredAt: Timestamp | null
  termsAcceptedAt: Timestamp | null
  depositPaidAt: Timestamp | null
  packageName: string
  endedAt: Timestamp | null
}

/** One side of a slot transfer (functions/src/transfer-registration.ts): the other booking and its holder's name at the time. */
export interface RegistrationTransfer {
  registrationId: string
  userId: string
  name: string
  /** The holder's account email at the time ('' if their profile had none). */
  email: string
  at: Timestamp
}

/** "Juan Dela Cruz (juan@example.com)" — the email alone when it's also the name. */
export function formatTransferParty(party: Pick<RegistrationTransfer, 'name' | 'email'>) {
  return party.email && party.email !== party.name ? `${party.name} (${party.email})` : party.name
}

export interface ExtraPassport {
  /** Whose passport it is, as typed by the uploader. */
  name: string
  url: string
}

/** Read off the passport photo's MRZ in the background by onPassportPhotoChange; an admin can correct it. */
export interface PassportScan {
  /** The photo this was read from: a different `passportPhotoUrl` means a new photo is still being scanned. */
  photoUrl: string
  /** Nothing could be read (or the check digits failed): an admin types the details in, starting from the profile's name/birthday. */
  failed?: boolean
  /** Typed or corrected by hand: a later photo upload keeps these instead of scanning again. */
  manual?: boolean
  number?: string
  surname?: string
  givenNames?: string
  nationality?: string
  /** YYYY-MM-DD */
  birthDate?: string
  /** YYYY-MM-DD */
  expiryDate?: string
  sex?: string
}

/** One runner's booking details. */
export interface RunnerDetails {
  /** Runners 2+ only, as `Registration.companions`: entered by the lead or an admin. Their booking is made from this (see RunnerBooking). */
  name?: string
  email?: string
  passportPhotoUrl?: string
  answers?: QuestionAnswer[]
}

/** Links a runner 2+'s own booking to the lead's on a multi-runner package. */
export interface RunnerPartOf {
  registrationId: string
  /** 2-based runner number ("Runner 2"). */
  runner: number
  leadName: string
  packageName: string
  /** Their waitlist place or open offer became this booking, so they go back to their place if taken off the package. */
  hadOwnPlace: boolean
  /** Linked while the lead's offer is still open: if they accept first, their invoice is held until the lead accepts (see openRunnerOffer). */
  awaitingLead?: boolean
  /** Set when a booking already under way moved onto the package (see attachRunner), when that happened. */
  joinedAt?: Timestamp
  /** That booking's own package, restored if they're taken off this one. */
  previousPackage?: Pick<Registration, 'packageId' | 'packageName' | 'packagePriceAmount' | 'packagePriceCurrency' | 'selectedAddOns'>
}

/** Who a runner 2+ is on a lead's booking and whether they've joined. Admin-read, written only by Cloud Functions. */
export interface RunnerBooking {
  id: string
  /** null while invited: set when they open their invite link signed in as `email` (claimRunnerInvite). */
  userId: string | null
  email: string
  /** Secret in the invite link. Absent if they already had an account. */
  inviteToken?: string
  registrationId: string
  marathonId: string
  cycle: number
  /** 2-based runner number ("Runner 2"). */
  runner: number
  leadName: string
  packageId: string
  packageName: string
  status: RegistrationStatus
  updatedAt: Timestamp
}

export interface Registration {
  id: string
  /** This slot (with its payments and invoices) was transferred in from another registrant's booking. */
  transferredFrom?: RegistrationTransfer
  /** This booking's slot was transferred to someone else; the booking itself is then 'cancelled'. */
  transferredTo?: RegistrationTransfer
  /** On a slot transferred in past the offer step, or a runner's booking (which has no offer step): null until they accept the T&C themselves. Absent means not needed. */
  transferTermsAcceptedAt?: Timestamp | null
  /** Set on runner 2+'s own booking on a multi-runner package (see RunnerPartOf). It runs the normal pipeline at their share of the price. */
  partOf?: RunnerPartOf
  /** Earlier rejected/cancelled rounds, oldest first — see PreviousRound. */
  previousRounds?: PreviousRound[]
  userId: string
  marathonId: string
  /** Empty ('' / 0) while on the waitlist — the registrant picks one of `offeredPackageIds` when accepting their offer. */
  packageId: string
  /** Snapshot of the chosen package's name/price at offer acceptance, so this stays accurate even if the package is later edited or removed. */
  packageName: string
  packagePriceAmount: number
  packagePriceCurrency: string
  /** Add-ons selected alongside the package, if any. Absent/empty means none were selected. */
  selectedAddOns?: SelectedAddOn[]
  status: RegistrationStatus
  termsAcceptedAt: Timestamp | null
  /** Answers to the marathon's registration questions, submitted together with acceptance. Absent until submitted. */
  answers?: QuestionAnswer[]
  /** Photo of the passport bio page, uploaded by the registrant once the deposit is approved — required before the booking counts as complete. */
  passportPhotoUrl?: string
  /** Server-written from `passportPhotoUrl` (see PassportScan). */
  passportScan?: PassportScan
  /** Optional extra ID documents (2nd passport, residency card, certificates, companions' passports…), each labelled by `name`, added by the registrant or an admin once the deposit is approved. */
  extraPassports?: ExtraPassport[]
  /** Runners 2+ on a multi-runner package (`MarathonPackage.runnerCount`), named by the lead or an admin. Each gets their own booking (`partOf`). Index 0 is runner 2. */
  companions?: RunnerDetails[]
  /** Runners 2+ an admin named while the offer is open, before any package is chosen. Only prefills the lead's wizard, which is what writes `companions`. */
  suggestedCompanions?: Pick<RunnerDetails, 'name' | 'email'>[]
  /** Who last changed a companion's name/email (EditRunnersDialog), for the booking-history entry. */
  companionsEditedBy?: 'user' | 'admin'
  /** Bumped by an admin saving runner details, so onRegistrationRunnersChange links runners even if nothing else changed. */
  companionsSavedByAdminAt?: Timestamp
  /** Seats this booking holds in `Marathon.confirmedCount` — server-set at deposit approval (and on a package change after it). The first deposit on a multi-runner package holds every runner's seat; each later runner takes theirs over. Absent means 1. */
  seatCount?: number
  proofOfPaymentUrls: string[]
  proofSubmittedAt: Timestamp | null
  /** Branch visited (over-the-counter) or online transaction reference number, entered with the latest proof. */
  paymentReference?: string
  adminNote: string | null
  /** The package's standard offer image, snapshotted at accept time (see OfferChatDialog) — included in the acceptance email and chat message. Absent if no offer image was set/attached. */
  offerImageUrl?: string
  /** Packages the admin offered (set by acceptRegistration); the registrant picks one of these when accepting. Absent on offers made before this field existed, where `packageId` was already chosen at join time. */
  offeredPackageIds?: string[]
  /** When the admin sent the offer (status → 'accepted'), set by acceptRegistration. Absent on offers sent before this field existed. */
  offeredAt?: Timestamp
  /** Set by flagOverdueRegistrations to the status the registration went overdue in ('accepted' = offer not accepted in time, 'terms_accepted' = deposit not paid in time). Only meaningful while it still equals `status` — see `isOverdue`. */
  overdueStatus?: RegistrationStatus
  overdueAt?: Timestamp
  /** Admin-extended due date for the step pending in `status` (offer acceptance, deposit or balance) — see getStepDueDate. Ignored once the status moves on; cleared on a new offer or final invoice. */
  dueExtension?: { status: RegistrationStatus; dueDate: Timestamp }
  /** Set when the registrant self-cancels (see 'cancelled' status). Absent/null otherwise. */
  cancelledAt?: Timestamp | null
  /** Who cancelled, set by cancelRegistration alongside `cancelledAt`. Only meaningful while status is 'cancelled'. */
  cancelledBy?: 'user' | 'admin'
  /** Admin's reason, required when cancelling after the deposit was approved (e.g. refunded). Shown in the booking history. */
  cancelReason?: string
  /** The status it was cancelled from, put back by restoreRegistration. Absent on cancellations before this field existed. */
  statusBeforeCancel?: RegistrationStatus
  /** When an admin last restored it from 'cancelled' (restoreRegistration). */
  restoredAt?: Timestamp
  /** Which of the marathon's registration rounds this belongs to (see Marathon.cycle). Absent means cycle 1 (predates this field). */
  cycle?: number
  /** Set by confirmPayment when the deposit is approved (→ 'deposit_paid'). Its presence means this registration holds a counted seat. */
  depositPaidAt?: Timestamp
  /** The deposit approved, set by confirmPayment and credited on later invoices. Absent on deposits approved before this field existed. */
  depositPaidAmount?: number
  /** Money the runner already has with us (e.g. from another tour), set by an admin (Set Credit). Comes off the deposit due first; the final invoice credits it in full. */
  credit?: { label: string; amount: number; /** Why they have it, e.g. "Refund from cancelled Berlin 2025 booking" — logged to the booking's history. */ reason: string }
  /** The booking whose approved payment also covered this deposit, when one runner paid for both (applySharedDeposit). */
  depositCoveredBy?: string
  /** This approved deposit also pays for runners who haven't accepted their T&C yet, so accepting settles theirs automatically. */
  depositCoversPackage?: boolean
  /** Already-approved proofs (the deposit's, copied by confirmPayment; plus a paid balance's, archived by issueFinalInvoice on an Additional Invoice) so new balance proof can reuse `proofOfPaymentUrls`. */
  depositProofUrls?: string[]
  /** The deposit proof's `proofSubmittedAt`, kept by confirmPayment for the deposit receipt's "date received". Absent on deposits approved before this field existed. */
  depositProofSubmittedAt?: Timestamp | null
  /** `paymentReference` of each approved payment, archived alongside `depositProofUrls`: [0] is the deposit, later entries paid balances ('' if none was entered). */
  approvedPaymentReferences?: string[]
  /** Present once the admin issues the final invoice (→ 'final_invoiced'). A payment_submitted/payment_rejected registration with this set is on its balance payment, not its deposit. */
  finalInvoice?: FinalInvoice
  /** Earlier versions of `finalInvoice`, oldest first, archived by issueFinalInvoice. Absent until the final invoice is first re-issued. */
  previousFinalInvoices?: SupersededFinalInvoice[]
  /** When the registrant accepted the T&C on the final invoice. */
  finalTermsAcceptedAt?: Timestamp
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type MessageSenderRole = 'user' | 'admin'

/** One user's private support thread with staff. Doc id === userId. Created lazily on first message. */
export interface PersonalThread {
  userId: string
  lastMessageText: string | null
  lastMessageAt: Timestamp | null
  lastMessageSenderRole: MessageSenderRole | null
  unreadByUser: boolean
  unreadByAdmin: boolean
  createdAt: Timestamp
}

/** Staff-only note at registrations/{id}/internalNotes/{noteId}. Never put these on the registration doc: its owner can read it. */
export interface InternalNote {
  id: string
  authorId: string
  /** Snapshot of the admin's name when they wrote it. */
  authorName: string
  text: string
  createdAt: Timestamp
}

/** Copy of an email sent about a booking, at registrations/{id}/emails/{emailId}. Admin-read; only Cloud Functions write it. */
export interface BookingEmail {
  id: string
  to: string
  cc: string[]
  subject: string
  html: string
  /** Resend refused or errored, so it likely never arrived. */
  failed: boolean
  sentAt: Timestamp
}

export interface PersonalMessage {
  id: string
  senderId: string
  /** 'system' = a booking history entry (status change, overdue flag) written by Cloud Functions — see functions/src/booking-event.ts. */
  senderRole: MessageSenderRole | 'system'
  text: string
  /** Optional image attached to this message, e.g. a package's standard offer sent alongside registration acceptance. */
  imageUrl?: string
  /** On system 'proof submitted' entries: the proof-of-payment files submitted at that point. */
  attachmentUrls?: string[]
  /** Set when sent from a booking's chat, so the message also shows on that booking (see BookingChatDialog). */
  registrationId?: string
  /** Snapshot of the booking's marathon title, shown as a "re:" tag in the full thread. */
  registrationLabel?: string
  createdAt: Timestamp
}

export type AnnouncementAudience = 'all' | 'marathon' | 'marathon_confirmed' | 'users'

/** One group email sent (`groupEmails/{id}`), written by the sendGroupEmail callable. */
export interface GroupEmailLog {
  id: string
  subject: string
  audience: AnnouncementAudience
  targetMarathonId?: string
  /** BCC'd addresses. */
  recipients: string[]
  cc: string[]
  /** Addresses (recipients or CC) in a batch Resend rejected. */
  failedEmails: string[]
  sentBy: string
  sentAt: Timestamp
}

/** Admin-authored broadcast. Visibility to a given user is determined by `audience`. */
export interface Announcement {
  id: string
  title: string
  body: string
  bannerImageUrl?: string
  audience: AnnouncementAudience
  /** Present when audience === 'marathon' or 'marathon_confirmed': registrants of this marathon see it (for 'marathon_confirmed', only those whose deposit is approved and booking not cancelled). */
  targetMarathonId?: string
  /** Present when audience === 'users': exactly these uids see it. */
  targetUserIds?: string[]
  /** Once passed, this stops appearing in the Home/Timeline feed — it's still shown in the Messages page's Announcements tab. Absent means always shown in the feed. */
  feedDeadline?: Timestamp
  createdBy: string
  createdAt: Timestamp
}

/** Single shared thread; every signed-in user and admin can post to and read it. */
export interface GroupMessage {
  id: string
  senderId: string
  senderRole: MessageSenderRole
  text: string
  createdAt: Timestamp
}

/**
 * Kept in sync by hand with functions/src/audit-log.ts (a separate package that can't
 * import from src/) — the two action lists must match.
 */
export type AuditAction =
  | 'registration_accepted'
  | 'registration_rejected'
  | 'registration_cancelled'
  | 'registration_restored'
  | 'registration_transferred'
  | 'payment_confirmed'
  | 'payment_rejected'
  | 'marathon_published'
  | 'marathon_closed'
  | 'marathon_unpublished'
  | 'marathon_reopened'
  | 'user_role_changed'
  | 'user_created'
  | 'user_password_set'
  | 'operational_data_cleared'

export type AuditTargetType = 'registration' | 'marathon' | 'user' | 'system'

/** Immutable record of a sensitive admin action, for accountability once more than one person has admin access. Never updated or deleted once written. */
export interface AuditLogEntry {
  id: string
  actorId: string
  actorName: string | null
  actorEmail: string | null
  action: AuditAction
  targetType: AuditTargetType
  targetId: string
  targetLabel: string | null
  metadata: Record<string, string | number> | null
  createdAt: Timestamp
}

export type LegalPageId = 'terms' | 'privacy'

/** An admin-authored override for a legal page — falls back to that page's built-in default copy whenever body is empty. */
export interface LegalContent {
  id: LegalPageId
  body: string
  updatedAt: Timestamp
}

export type ReviewStatus = 'pending' | 'approved'

/** Public, anonymous review — created only by the submitReview callable; rejected ones are deleted. */
export interface Review {
  id: string
  name: string | null
  rating: number
  comment: string
  /** Storage paths under reviews/{id}/, readable by anyone once approved. */
  photoPaths: string[]
  status: ReviewStatus
  /** Submitted while signed in. Missing on older reviews. */
  verified?: boolean
  createdAt: Timestamp
}
