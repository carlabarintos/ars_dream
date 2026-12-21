import { formatUserName } from '@/features/auth/use-user-profiles'
import { getDepositDue, getRegistrationTotalAmount } from '@/features/registrations/registration-flow'
import { STATUS_CONFIG } from '@/features/registrations/StatusBadge'
import type { Marathon, Registration, UserProfile } from '@/types'

import { groupByPackage } from '../package-rows'
import { downloadTextFile } from './csv'
import { buildXlsx } from './xlsx'

const HEADER = [
  'Name', 'Shared package', 'Email', 'Contact number', 'Status', 'Package', 'Add-ons', 'Currency',
  'Total', 'Credit', 'Deposit due', 'Deposit paid', 'Deposit paid on', 'Final invoice balance', 'Balance due by',
  'Fully paid', 'Passport no.', 'Surname', 'Given names', 'Nationality', 'Date of birth', 'Sex', 'Passport expiry',
]

const day = (t: { toDate(): Date } | null | undefined) => t?.toDate().toISOString().slice(0, 10) ?? ''

/** One row per runner, runners sharing a package kept together with who they share it with spelled out. */
export function runnersReportRows(marathon: Marathon, registrations: Registration[], profiles: Record<string, UserProfile | undefined>) {
  // Confirmed = deposit approved and not cancelled. Older bookings were invoiced/confirmed before depositPaidAt existed.
  const depositPaid = (r: Registration) => !!(r.depositPaidAt || r.finalInvoice || r.status === 'confirmed')
  const live = registrations.filter((r) => r.status !== 'cancelled' && r.status !== 'rejected')
  // A shared package is in once any of its runners has paid, so linked runners show even before their own deposit.
  const groups = groupByPackage(live).filter((group) => group.some(depositPaid))
  return [
    HEADER,
    ...groups.flatMap((group) => group.map((r) => {
      const profile = profiles[r.userId]
      const others = group.filter((o) => o !== r).map((o) => `Runner ${o.partOf?.runner ?? 1}: ${formatUserName(profiles[o.userId])}`)
      const scan = r.passportScan
      const sum = (items: { amount: number }[]) => items.reduce((total, item) => total + item.amount, 0)
      return [
        formatUserName(profile),
        others.length ? `Runner ${r.partOf?.runner ?? 1}, shared with ${others.join(', ')}` : '',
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
    })),
  ]
}

export async function exportRunnersReport(marathon: Marathon, registrations: Registration[], profiles: Record<string, UserProfile | undefined>) {
  const rows = runnersReportRows(marathon, registrations, profiles)
  downloadTextFile(`${marathon.title} runners ${new Date().toISOString().slice(0, 10)}.xlsx`, await buildXlsx([{ name: 'Runners', rows }]), '')
}
