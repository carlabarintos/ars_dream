import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { CityFlight } from '@/features/marketing/CityFlight'
import { findCourse, planFlight } from '@/features/marketing/courses/courses'
import {
  getPendingActionLabel,
  getPendingActionStep,
  getPipelineIndex,
  getRegistrationStatusMessage,
  isStepUnderWay,
  PIPELINE_STEPS,
} from '@/features/registrations/registration-flow'
import { StatusBadge } from '@/features/registrations/StatusBadge'
import { cn } from '@/lib/utils'
import type { Marathon, Registration } from '@/types'

import { formatEventDate, getSlotsLabel } from './marathon-status'

const DAY_MS = 86_400_000

function describeCountdown(date: Date) {
  const days = Math.ceil((date.getTime() - Date.now()) / DAY_MS)
  if (days <= 0) return 'Race day is here'
  return days === 1 ? '1 day to go' : `${days} days to go`
}

/** How long a booking takes to fade into the next, in ms. Matches the duration-700 classes below. */
const FADE_MS = 700

export interface HeroItem {
  /** Absent for a tour the runner hasn't booked. */
  registration?: Registration
  marathon?: Marathon
}

const ownCourse = ({ marathon }: HeroItem) => marathon && findCourse(marathon)

function HeroText({ registration, marathon, onAction }: HeroItem & { onAction: (registration: Registration) => void }) {
  const eventDate = marathon?.eventDate?.toDate()
  const step = registration ? getPendingActionStep(registration, marathon) : null
  const accent = (marathon && findCourse(marathon)?.accent) ?? '#8db6f5'
  const accentButton = 'bg-none text-[#04122b] shadow-lg max-sm:flex-auto max-sm:px-4'
  const quietButton = 'bg-[#04122b]/60 bg-none text-white hover:bg-[#04122b]/80 max-sm:flex-auto max-sm:px-4'

  return (
    <>
      <h1 className="font-display text-5xl leading-[0.95] tracking-wide text-balance sm:text-6xl">
        {registration ? (marathon?.title ?? 'Your booking') : 'Where will you run next?'}
      </h1>
      {registration ? (
        <>
          <StatusBadge registration={registration} marathon={marathon} className="mt-3" />
          {marathon && (
            <p className="mt-3 text-white/85">
              {[marathon.location, formatEventDate(eventDate), eventDate && describeCountdown(eventDate)]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <p className="mt-3 text-pretty">{getRegistrationStatusMessage(registration, marathon)}</p>
        </>
      ) : (
        <p className="mt-3 text-pretty">
          {marathon
            ? `${marathon.title} is the next tour taking runners: ${formatEventDate(eventDate)}, ${getSlotsLabel(marathon)}.`
            : 'No tours are taking runners right now. New ones are announced here first.'}
        </p>
      )}
      <div className="mt-5 flex w-full flex-wrap gap-2">
        {registration && step && (
          <Button size="lg" className={accentButton} style={{ backgroundColor: accent }} onClick={() => onAction(registration)}>
            {getPendingActionLabel(step, registration, marathon)}
          </Button>
        )}
        {registration ? (
          <Button size="lg" asChild className={quietButton}>
            <Link to={`/my-registrations#${registration.id}`}>View Booking</Link>
          </Button>
        ) : (
          marathon && (
            <Button size="lg" asChild className={accentButton} style={{ backgroundColor: accent }}>
              <Link to={`/marathons/${marathon.id}/packages`}>View & Join Waitlist</Link>
            </Button>
          )
        )}
      </div>
    </>
  )
}

/** How far the booking has got; the bars slide when another booking takes over. */
function ProgressCard({ registration }: { registration: Registration }) {
  const stepIndex = getPipelineIndex(registration) ?? 0
  return (
    <div className="relative z-20 mx-auto -mt-10 max-w-6xl px-4">
      <ol
        className="border-border bg-card grid grid-cols-[repeat(6,auto)] gap-1 rounded-2xl border p-4 text-[11px] shadow-lg max-[359px]:px-2 max-[359px]:text-[10px] sm:grid-cols-6 sm:gap-2 sm:p-5 sm:text-sm"
        aria-label="Booking progress"
      >
        {PIPELINE_STEPS.map((label, index) => {
          const isCurrent = index === stepIndex
          const width = index > stepIndex ? 'w-0' : isCurrent && isStepUnderWay(registration) ? 'w-1/2' : 'w-full'
          return (
            <li
              key={label}
              aria-current={isCurrent ? 'step' : undefined}
              className={cn('flex flex-col gap-2 transition-colors duration-700', isCurrent ? 'font-semibold' : 'text-muted-foreground')}
            >
              <span className="bg-muted h-1.5 overflow-hidden rounded-full">
                <span className={cn('bg-primary block h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none', width)} />
              </span>
              {label}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/**
 * Top of Home, over a moving 3D city. Takes the runner's bookings in turn, each with where it stands and the next thing
 * to do, fading to the next when its flight ends. Without a booking: the next tour that's still open.
 */
export function HomeHero({
  items,
  onAction,
  isBusy,
}: {
  items: HeroItem[]
  /** Opens a booking's pending step. */
  onAction: (registration: Registration) => void
  /** A step is open on top of the page. */
  isBusy: boolean
}) {
  // By booking, not position: finishing a step reorders them.
  const [shownId, setShownId] = useState(items[0].registration?.id)
  const shown = items.find((item) => item.registration?.id === shownId) ?? items[0]
  const [flight, setFlight] = useState(() => planFlight(ownCourse(shown)))
  const [fading, setFading] = useState(false)
  const textRef = useRef<HTMLDivElement>(null)
  const fadeRef = useRef<number>(undefined)

  useEffect(() => () => clearTimeout(fadeRef.current), [])

  function show(item: HeroItem) {
    if (item === shown) return
    setShownId(item.registration?.id)
    setFading(true)
    clearTimeout(fadeRef.current)
    fadeRef.current = window.setTimeout(() => {
      setFlight(planFlight(ownCourse(item), flight.course))
      setFading(false)
    }, FADE_MS)
  }

  // The picture has already faded out by itself here.
  function flyOn() {
    if (fading) return
    // Don't swap a button from under someone about to press it.
    const isInUse = textRef.current!.matches(':hover, :focus-within')
    const next = isInUse ? shown : items[(items.indexOf(shown) + 1) % items.length]
    setShownId(next.registration?.id)
    setFlight(planFlight(ownCourse(next), flight.course))
  }

  return (
    <>
      <section className="dark text-foreground relative overflow-hidden bg-[linear-gradient(to_bottom,#1d67cd,#0a448f_60%)] lg:bg-[linear-gradient(to_right,#1d67cd,#0a448f_62%)]">
        <div
          className={cn(
            'pointer-events-none relative z-10 mx-auto max-w-6xl px-4 pt-8 sm:pt-12 lg:flex lg:min-h-[30rem] lg:items-center lg:py-12',
            shown.registration && 'lg:pb-24',
          )}
        >
          <div ref={textRef} className="pointer-events-auto lg:w-[28rem]">
            {/* All in one cell, so the page keeps its height while they fade into each other. */}
            <div className="grid">
              {items.map((item) => (
                <div
                  key={item.registration?.id ?? 'tour'}
                  inert={item !== shown}
                  className={cn(
                    'flex flex-col items-start transition-opacity duration-700 [grid-area:1/1] motion-reduce:transition-none',
                    item !== shown && 'opacity-0',
                  )}
                >
                  <HeroText {...item} onAction={onAction} />
                </div>
              ))}
            </div>
            {items.length > 1 && (
              <div className="mt-4 -ml-3 flex flex-wrap" role="group" aria-label="Your bookings">
                {items.map((item) => {
                  const needsAction = !!item.registration && !!getPendingActionStep(item.registration, item.marathon)
                  const title = item.marathon?.title ?? 'Booking'
                  return (
                    <button
                      key={item.registration?.id}
                      type="button"
                      aria-pressed={item === shown}
                      aria-label={needsAction ? `${title}, action needed` : title}
                      onClick={() => show(item)}
                      className={cn(
                        'flex h-11 items-center gap-1.5 rounded-md px-3 text-sm font-semibold underline-offset-8 transition-colors',
                        item === shown ? 'text-white underline decoration-2' : 'text-white/75 hover:text-white',
                      )}
                    >
                      {item.marathon?.location.split(',')[0] ?? title}
                      {needsAction && <span className="bg-warning size-2 rounded-full" />}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {shown.marathon && (
          <CityFlight
            flight={flight}
            onEnd={flyOn}
            isHeld={isBusy}
            isHidden={fading}
            className="relative h-72 sm:h-96"
            shadeClassName="bg-[linear-gradient(to_bottom,#0a448f,transparent_30%)]"
          />
        )}
      </section>

      {shown.registration && <ProgressCard registration={shown.registration} />}
    </>
  )
}
