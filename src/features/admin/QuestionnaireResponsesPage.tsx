import { DownloadIcon } from 'lucide-react'
import Papa from 'papaparse'
import { Link, useParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatUserName, useUserProfilesByIds } from '@/features/auth/use-user-profiles'
import { useMarathon } from '@/features/marathons/use-marathons'
import { getQuestionnaires, isChoiceQuestion, isContentOnly } from '@/features/registrations/registration-flow'
import { useMarathonRegistrations } from '@/features/registrations/use-registrations'
import type { MarathonQuestion, Registration } from '@/types'

import { downloadTextFile } from './export-import/csv'
import { buildXlsx } from './export-import/xlsx'

// Questionnaires open once the deposit is approved, so only these can hold answers worth reporting.
const ANSWERING_STATUSES: Registration['status'][] = [
  'deposit_paid',
  'final_invoiced',
  'payment_submitted',
  'payment_rejected',
  'confirmed',
]

const answerOf = (registration: Registration, questionId: string) =>
  registration.answers?.find((answer) => answer.questionId === questionId)?.value ?? ''

/** Google Forms-style per-question tallies. Choice answers are counted; free-text ones are listed. */
function QuestionSummary({ question, registrations }: { question: MarathonQuestion; registrations: Registration[] }) {
  const values = registrations.map((r) => answerOf(r, question.id)).filter(Boolean)
  const choices = question.type === 'bool' ? ['Yes', 'No'] : isChoiceQuestion(question.type) ? (question.options ?? []) : null
  // A 'checkboxes' answer holds several picks, one per line.
  const picks = question.type === 'checkboxes' ? values.flatMap((v) => v.split('\n')) : values

  return (
    <div className="flex flex-col gap-2 rounded-md border border-border p-4">
      <div>
        <p className="font-medium whitespace-pre-line">{question.label}</p>
        <p className="text-muted-foreground text-xs">
          {values.length} {values.length === 1 ? 'response' : 'responses'}
        </p>
      </div>
      {choices ? (
        <div className="flex flex-col gap-1.5">
          {/* Picks no longer in the list (an option renamed after people answered) still get a row. */}
          {[...new Set([...choices, ...picks])].map((choice) => {
            const count = picks.filter((p) => p === choice).length
            const percent = values.length ? Math.round((count / values.length) * 100) : 0
            return (
              <div key={choice} className="flex flex-col gap-0.5 text-sm">
                <div className="flex justify-between gap-2">
                  <span>{choice}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {count} ({percent}%)
                  </span>
                </div>
                <div className="bg-muted h-2 overflow-hidden rounded-full">
                  <div className="bg-primary h-full" style={{ width: `${percent}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <ul className="bg-muted/40 flex max-h-48 flex-col gap-1 overflow-y-auto rounded-md p-2 text-sm">
          {values.length === 0 && <li className="text-muted-foreground">No responses yet.</li>}
          {values.map((value, i) => (
            <li key={i} className="whitespace-pre-line border-b border-border pb-1 last:border-0">
              {value}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function QuestionnaireResponsesPage() {
  const { marathonId } = useParams<{ marathonId: string }>()
  const { marathon } = useMarathon(marathonId)
  const { registrations: all, isLoading } = useMarathonRegistrations(marathonId, marathon?.cycle ?? 1, ANSWERING_STATUSES)
  const registrations = all.filter((r) => (r.answers ?? []).length > 0)
  const profiles = useUserProfilesByIds(registrations.map((r) => r.userId))
  const questionnaires = getQuestionnaires(marathon ?? undefined)
  const questions = questionnaires.flatMap((q) => q.questions).filter((q) => !isContentOnly(q.type))
  const nameOf = (r: Registration) => formatUserName(profiles[r.userId])

  function downloadCsv() {
    // Arrays rather than toCsv's keyed rows, since two questions may share a label.
    const csv = Papa.unparse({
      fields: ['Name', 'Email', 'Status', ...questions.map((q) => q.label)],
      data: registrations.map((r) => [
        nameOf(r),
        profiles[r.userId]?.email ?? '',
        r.status,
        ...questions.map((q) => answerOf(r, q.id).split('\n').join('; ')),
      ]),
    })
    downloadTextFile(`${marathon?.title ?? 'marathon'} responses.csv`, csv, 'text/csv')
  }

  const confirmed = registrations.filter((r) => r.status === 'confirmed')

  /** One tab per confirmed runner, listing every questionnaire answer (e.g. their Terms & Conditions). */
  async function downloadConfirmedXlsx() {
    const date = (t: { toDate(): Date } | null | undefined) => t?.toDate().toLocaleString() ?? ''
    const sheets = confirmed.map((r) => ({
      name: nameOf(r),
      rows: [
        ['Questionnaire', 'Question', 'Answer'],
        ['', 'Name', nameOf(r)],
        ['', 'Email', profiles[r.userId]?.email ?? ''],
        ['', 'Offer T&C accepted', date(r.termsAcceptedAt)],
        ['', 'Final T&C accepted', date(r.finalTermsAcceptedAt)],
        ['', 'Passport no.', r.passportScan?.number ?? ''],
        ['', 'Passport expiry', r.passportScan?.expiryDate ?? ''],
        ...questionnaires.flatMap((questionnaire) =>
          questionnaire.questions
            .filter((q) => !isContentOnly(q.type))
            .map((q) => [questionnaire.name, q.label, answerOf(r, q.id).split('\n').join('; ')]),
        ),
      ],
    }))
    downloadTextFile(`${marathon?.title ?? 'marathon'} confirmed responses.xlsx`, await buildXlsx(sheets), '')
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl tracking-wide">Responses</h1>
          <p className="text-muted-foreground mt-1">
            {marathon?.title} · {registrations.length} {registrations.length === 1 ? 'runner' : 'runners'} answered
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link to="/admin">Back to Admin</Link>
          </Button>
          <Button onClick={downloadCsv} disabled={registrations.length === 0}>
            <DownloadIcon className="size-4" />
            Download CSV
          </Button>
          <Button variant="outline" onClick={() => void downloadConfirmedXlsx()} disabled={confirmed.length === 0}>
            <DownloadIcon className="size-4" />
            Confirmed (Excel)
          </Button>
        </div>
      </div>

      {isLoading || !marathon ? (
        <p className="text-muted-foreground">Loading…</p>
      ) : questions.length === 0 ? (
        <p className="text-muted-foreground rounded-md border border-dashed border-border p-6 text-center text-sm">
          This marathon has no questionnaire. Add one from Edit → Questionnaires.
        </p>
      ) : (
        <Tabs defaultValue="summary">
          <TabsList>
            <TabsTrigger value="summary">Summary</TabsTrigger>
            <TabsTrigger value="individual">Individual</TabsTrigger>
          </TabsList>
          <TabsContent value="summary" className="flex flex-col gap-6">
            {questionnaires.map((questionnaire) => (
              <section key={questionnaire.name} className="flex flex-col gap-3">
                {questionnaires.length > 1 && <h2 className="text-lg font-semibold">{questionnaire.name}</h2>}
                {questionnaire.questions.map((question) =>
                  isContentOnly(question.type) ? (
                    question.type === 'section' &&
                    question.label && (
                      <h3 key={question.id} className="text-muted-foreground mt-2 text-sm font-semibold uppercase">
                        {question.label}
                      </h3>
                    )
                  ) : (
                    <QuestionSummary key={question.id} question={question} registrations={registrations} />
                  ),
                )}
              </section>
            ))}
          </TabsContent>
          <TabsContent value="individual">
            {registrations.length === 0 ? (
              <p className="text-muted-foreground text-sm">No responses yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="bg-background sticky left-0">Name</TableHead>
                      <TableHead>Status</TableHead>
                      {questions.map((q) => (
                        <TableHead key={q.id} className="max-w-60 min-w-40 whitespace-normal">
                          {q.label}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {registrations.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="bg-background sticky left-0 font-medium">{nameOf(r)}</TableCell>
                        <TableCell className="text-muted-foreground text-xs">{r.status}</TableCell>
                        {questions.map((q) => (
                          <TableCell key={q.id} className="max-w-60 align-top whitespace-pre-line">
                            {answerOf(r, q.id) || '—'}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  )
}
