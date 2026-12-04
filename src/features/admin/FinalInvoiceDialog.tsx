import { toDateInputValue } from '@/lib/utils'
import { useState } from 'react'
import { PlusIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { issueFinalInvoice } from '@/features/registrations/api'
import { getDepositDue, getFinalInvoiceBalance, getPackageInvoiceLines, withCurrentPackageLines } from '@/features/registrations/registration-flow'
import type { InvoiceLineItem, Marathon, Registration } from '@/types'

/** On a confirmed booking the current balance was already paid — credit it so an amended invoice only bills the difference. */
function paidBalanceCredit(registration: Registration): InvoiceLineItem[] {
  const paid = getFinalInvoiceBalance(registration)
  return registration.status === 'confirmed' && paid > 0 ? [{ label: 'Balance paid', amount: -paid, isDeposit: true }] : []
}

/**
 * Adds the booking's credit (Set Credit) if the invoice doesn't have it yet, and keeps "Deposit paid" at the amount
 * actually approved, which Edit Deposit can correct. Credit lines are isDeposit so they count as already paid.
 */
function withBookingCredits(items: InvoiceLineItem[], registration: Registration): InvoiceLineItem[] {
  const { credit, depositPaidAmount } = registration
  const synced = items.map((item) =>
    item.isDeposit && item.label === 'Deposit paid' && depositPaidAmount != null ? { ...item, amount: -depositPaidAmount } : item,
  )
  return credit && !synced.some((item) => item.isDeposit && item.label === credit.label)
    ? [...synced, { label: credit.label, amount: -credit.amount, isDeposit: true }]
    : synced
}

/**
 * Package + selected add-ons, then what's already been paid as credits — the admin edits from there.
 * Credits from an existing invoice are kept as-is, since the deposit actually paid may predate a package change.
 */
function buildDefaultItems(registration: Registration, marathon: Marathon | null): InvoiceLineItem[] {
  const deposit = getDepositDue(registration, marathon)
  const existingCredits = (registration.finalInvoice?.items ?? []).filter((item) => item.isDeposit)
  return withBookingCredits(
    [
      ...getPackageInvoiceLines(registration),
      ...(existingCredits.length > 0 ? existingCredits : [{ label: 'Deposit paid', amount: -deposit, isDeposit: true }]),
      ...paidBalanceCredit(registration),
    ],
    registration,
  )
}

export function FinalInvoiceDialog({
  registration,
  marathon,
  onClose,
}: {
  registration: Registration
  marathon: Marathon | null
  onClose: () => void
}) {
  const [items, setItems] = useState<InvoiceLineItem[]>(
    () =>
      registration.finalInvoice
        ? withBookingCredits(
            [...withCurrentPackageLines(registration.finalInvoice.items, registration), ...paidBalanceCredit(registration)],
            registration,
          )
        : buildDefaultItems(registration, marathon),
  )
  const [dueDate, setDueDate] = useState(() => {
    const existing = registration.finalInvoice?.dueDate.toDate() ?? marathon?.balanceDeadline?.toDate()
    return existing ? toDateInputValue(existing) : ''
  })
  const [isSubmitting, setIsSubmitting] = useState(false)

  const currency = registration.packagePriceCurrency
  const balance = items.reduce((sum, item) => sum + item.amount, 0)
  const isValid = dueDate !== '' && items.length > 0 && items.every((item) => item.label.trim() && Number.isFinite(item.amount))

  function updateItem(index: number, patch: Partial<InvoiceLineItem>) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  async function handleSend() {
    setIsSubmitting(true)
    try {
      // End of the chosen day, local time, so "due Nov 1" isn't flagged overdue at midnight.
      await issueFinalInvoice(
        registration,
        items.map((item) => ({ ...item, label: item.label.trim() })),
        new Date(`${dueDate}T23:59:59`),
      )
      toast.success('Final invoice sent.')
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {registration.status === 'confirmed'
              ? 'Additional Invoice'
              : registration.finalInvoice
                ? 'Edit Final Invoice'
                : 'Create Final Invoice'}
          </DialogTitle>
          <DialogDescription>
            {registration.status === 'confirmed'
              ? 'This booking is fully paid, so the balance already paid is credited — only the difference is billed. '
              : 'Prefilled from the package and add-ons, with the deposit as a credit. '}
            Edit any line or add more (use a negative amount for discounts). Amounts in {currency}.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          {items.map((item, index) => (
            <div key={index} className="flex items-center gap-2">
              <Input
                aria-label="Item"
                value={item.label}
                onChange={(e) => updateItem(index, { label: e.target.value })}
                className="flex-1"
              />
              <Input
                aria-label="Amount"
                type="number"
                value={Number.isNaN(item.amount) ? '' : item.amount}
                onChange={(e) => updateItem(index, { amount: e.target.valueAsNumber })}
                className="w-32 text-right"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${item.label || 'item'}`}
                onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}
              >
                <XIcon className="size-4" />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => setItems((prev) => [...prev, { label: '', amount: 0 }])}
          >
            <PlusIcon className="size-4" />
            Add item
          </Button>
          {registration.finalInvoice && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-fit"
              onClick={() => setItems(buildDefaultItems(registration, marathon))}
            >
              Reset from current package
            </Button>
          )}
        </div>

        <div className="flex justify-between border-t border-border pt-3 text-sm font-semibold">
          <span>Balance due</span>
          <span className="tabular-nums">
            {currency} {balance.toLocaleString()}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="final-invoice-due">Due date</Label>
          <Input id="final-invoice-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button onClick={handleSend} disabled={!isValid} loading={isSubmitting}>
            {registration.finalInvoice ? 'Update & resend' : 'Send final invoice'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
