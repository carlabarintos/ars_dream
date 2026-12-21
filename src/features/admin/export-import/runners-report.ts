import { formatUserName } from '@/features/auth/use-user-profiles'
import { getDepositDue, getRegistrationTotalAmount } from '@/features/registrations/registration-flow'
import { STATUS_CONFIG } from '@/features/registrations/StatusBadge'
import type { Marathon, Registration, UserProfile } from '@/types'

import { groupByPackage } from '../package-rows'
import { downloadTextFile } from './csv'
import { buildXlsx } from './xlsx'

const HEADER = [
  'Booking #', 'Runner', 'Link check', 'Name', 'Email', 'Contact number', 'Status', 'Package', 'Add-ons', 'Currency',
  'Total', 'Credit', 'Deposit due', 'Deposit paid', 'Deposit paid on', 'Final invoice balance', 'Balance due by',
  'Fully paid', 'Passport no.', 'Surname', 'Given names', 'Nationality', 'Date of birth', 'Sex', 'Passport expiry',
  'Passport photo',
]

const day = (t: { toDate(): Date } | null | undefined) => t?.toDate().toISOString().slice(0, 10) ?? ''

/** '' when a booking's runners are linked as its package expects, otherwise what's wrong, for staff to fix in Booking Detail. */
export function linkProblem(registration: Registration, all: Registration[], marathon: Marathon) {
  const live = (r: Registration) => r.status !== 'cancelled' && r.status !== 'rejected'
  if (registration.partOf) {
    const lead = all.find((r) => r.id === registration.partOf!.registrationId)
    if (!lead) return 'Runner 1 booking not found'
    return live(lead) ? '' : 'Runner 1 booking is cancelled'
  }
  const runnerCount = marathon.packages?.find((p) => p.id === registration.packageId)?.runnerCount ?? 1
  if (runnerCount <= 1) return ''
  const problems = []
  for (let runner = 2; runner <= runnerCount; runner++) {
    const email = registration.companions?.[runner - 2]?.email
    const linked = all.some((r) => r.partOf?.registrationId === registration.id && r.partOf.runner === runner && live(r))
    if (!email) problems.push(`Runner ${runner} not named`)
    else if (!linked) problems.push(`Runner ${runner} (${email}) has no booking yet`)
  }
  return problems.join('; ')
}

/** One row per runner, runners sharing a package kept together under one booking number, with a link check per row. */
export function runnersReportRows(marathon: Marathon, registrations: Registration[], profiles: Record<string, UserProfile | undefined>) {
  // Confirmed = deposit approved and not cancelled. Older bookings were invoiced/confirmed before depositPaidAt existed.
  const depositPaid = (r: Registration) => !!(r.depositPaidAt || r.finalInvoice || r.status === 'confirmed')
  const live = registrations.filter((r) => depositPaid(r) && r.status !== 'cancelled' && r.status !== 'rejected')
  return [
    HEADER,
    ...groupByPackage(live).flatMap((group, index) =>
      group.map((r) => {
        const profile = profiles[r.userId]
        const scan = r.passportScan
        const sum = (items: { amount: number }[]) => items.reduce((total, item) => total + item.amount, 0)
        return [
          `${index + 1}`,
          `${r.partOf?.runner ?? 1}`,
          linkProblem(r, registrations, marathon) || 'OK',
          formatUserName(profile),
          profile?.email ?? '',
          profile?.contactNumber ?? '',
          STATUS_CONFIG[r.status].label,
          r.packageName,
          (r.selectedAddOns ?? []).map((addOn) => addOn.name).join('; '),
          r.packagePriceCurrency,
          r.packageId ? `${getRegistrationTotalAmount(r)}` : '',
          r.credit ? `${r.credit.amount} (${r.credit.label})` : '',
          r.packageId ? `${getDepositDue(r, marathon)}` : '',
          // Deposits approved before depositPaidAmount existed fall back to the package deposit, as invoices do.
          `${getDepositDue(r, marathon)}`,
          day(r.depositPaidAt),
          r.finalInvoice ? `${sum(r.finalInvoice.items)}` : '',
          day(r.finalInvoice?.dueDate),
          r.status === 'confirmed' ? 'Yes' : 'No',
          scan?.number ?? '',
          scan?.surname ?? '',
          scan?.givenNames ?? '',
          scan?.nationality ?? '',
          scan?.birthDate ?? '',
          scan?.sex ?? '',
          scan?.expiryDate ?? '',
        ]
      }),
    ),
  ]
}

export async function exportRunnersReport(marathon: Marathon, registrations: Registration[], profiles: Record<string, UserProfile | undefined>) {
  const rows = runnersReportRows(marathon, registrations, profiles)
  downloadTextFile(`${marathon.title} runners ${new Date().toISOString().slice(0, 10)}.xlsx`, await buildXlsx([{ name: 'Runners', rows }]), '')
}
