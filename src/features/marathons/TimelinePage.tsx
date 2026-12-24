import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageSpinner } from '@/components/ui/spinner'
import { useAuthStore } from '@/features/auth/auth-store'
import { AnnouncementsBoard } from '@/features/messages/AnnouncementsBoard'
import { isAnnouncementVisibleTo } from '@/features/messages/api'
import { useAnnouncements } from '@/features/messages/use-messages'
import { ReviewsSection } from '@/features/reviews/ReviewsSection'
import { canReRegister, getPendingActionStep } from '@/features/registrations/registration-flow'
import { RegistrationWizard } from '@/features/registrations/RegistrationWizard'
import { useUserRegistrations } from '@/features/registrations/use-registrations'
import { cn } from '@/lib/utils'
import { usePaginatedSearch } from '@/lib/use-paginated-search'
import type { Marathon, Registration } from '@/types'

import { compareManualOrder } from './api'
import { HomeHero, type HeroItem } from './HomeHero'
import { MarathonRow } from './MarathonRow'
import { getMarathonAvailability, type MarathonAvailability } from './marathon-status'
import { useMarathonsByIds, usePublishedMarathons } from './use-marathons'

function matchesQuery(marathon: Marathon, query: string) {
  return marathon.title.toLowerCase().includes(query) || marathon.location.toLowerCase().includes(query)
}

/** Whether a feed item's optional `feedDeadline` hasn't passed yet — gates Home/Timeline visibility only, not any other view. */
function isBeforeFeedDeadline(item: { feedDeadline?: { toDate: () => Date } }) {
  return !item.feedDeadline || item.feedDeadline.toDate().getTime() >= Date.now()
}

/** Home ordering: open with an event date, then open with the date still TBA, then closed. */
function homeSortTier(marathon: Marathon) {
  if (getMarathonAvailability(marathon) === 'closed') return 2
  return marathon.eventDate ? 0 : 1
}

/** Soonest event date first; TBA dates sort last. */
function eventTime(marathon: Marathon | undefined) {
  return marathon?.eventDate?.toDate().getTime() ?? Infinity
}

/** Race day itself still counts. */
const DAY_MS = 86_400_000

/** A booking for a race still to come: not ended, not run yet, and not from an earlier round of a reopened marathon. */
function isUpcoming(registration: Registration, marathon: Marathon | undefined) {
  if (canReRegister(registration)) return false
  if (!marathon) return true
  return (registration.cycle ?? 1) === (marathon.cycle ?? 1) && eventTime(marathon) + DAY_MS > Date.now()
}

function getGroupName(marathon: Marathon) {
  if (getMarathonAvailability(marathon) === 'closed') return 'Sold out'
  return marathon.eventDate ? String(marathon.eventDate.toDate().getFullYear()) : 'Date to be announced'
}

const AVAILABILITY_FILTERS: { label: string; value: MarathonAvailability | 'all' }[] = [
  { label: 'All', value: 'all' },
  { label: 'Open', value: 'open' },
  { label: 'Filling Up', value: 'filling' },
]

export function TimelinePage() {
  const { marathons, isLoading: isLoadingMarathons } = usePublishedMarathons()
  const { announcements, isLoading: isLoadingAnnouncements } = useAnnouncements()
  const uid = useAuthStore((state) => state.firebaseUser?.uid)
  const { registrations, isLoading: isLoadingRegistrations } = useUserRegistrations(uid)
  // Read one by one: a booking's marathon may be closed, so not among the published ones.
  const bookedMarathons = useMarathonsByIds(registrations.map((r) => r.marathonId))
  const [availabilityFilter, setAvailabilityFilter] = useState<MarathonAvailability | 'all'>('all')
  const [activeRegistrationId, setActiveRegistrationId] = useState<string | null>(null)

  const isLoading = isLoadingMarathons || isLoadingAnnouncements || isLoadingRegistrations
  // Keyed by marathon+cycle so a booking from a previous run of the event doesn't count for the current one
  const registrationByMarathon = new Map(registrations.map((r) => [`${r.marathonId}_${r.cycle ?? 1}`, r]))
  const findMarathon = (id: string) => bookedMarathons[id] ?? marathons.find((m) => m.id === id)

  // The one waiting on the runner comes first, then the soonest race.
  const bookings = registrations
    .map((registration) => ({ registration, marathon: findMarathon(registration.marathonId) }))
    .filter(({ registration, marathon }) => isUpcoming(registration, marathon))
    .sort(
      (a, b) =>
        Number(!getPendingActionStep(a.registration, a.marathon)) - Number(!getPendingActionStep(b.registration, b.marathon)) ||
        // Two TBA dates are Infinity - Infinity = NaN, which falls through to the join date.
        eventTime(a.marathon) - eventTime(b.marathon) ||
        a.registration.createdAt.toMillis() - b.registration.createdAt.toMillis(),
    )
  // Looked up live so the wizard always acts on the booking's current status, see MyRegistrationsPage.
  const activeRegistration = registrations.find((r) => r.id === activeRegistrationId)

  const visibleMarathons = marathons
    .filter(isBeforeFeedDeadline)
    .sort(
      (a, b) =>
        homeSortTier(a) - homeSortTier(b) ||
        eventTime(a) - eventTime(b) ||
        compareManualOrder(a, b),
    )
  const visibleAnnouncements = announcements
    .filter((a) => isAnnouncementVisibleTo(a, uid, registrations))
    .filter(isBeforeFeedDeadline)
    .sort((a, b) => b.createdAt.toDate().getTime() - a.createdAt.toDate().getTime())

  const countOf = (value: MarathonAvailability | 'all') =>
    visibleMarathons.filter((m) => value === 'all' || getMarathonAvailability(m) === value).length
  const availableMarathons = visibleMarathons.filter(
    (m) => availabilityFilter === 'all' || getMarathonAvailability(m) === availabilityFilter,
  )

  const { query, setQuery, filtered, visible, hasMore, loadMore } = usePaginatedSearch(availableMarathons, matchesQuery)

  // Already in date order with closed ones last, so each group is a run and Load more just extends them.
  const groups = new Map<string, Marathon[]>()
  for (const marathon of visible) {
    const name = getGroupName(marathon)
    groups.set(name, [...(groups.get(name) ?? []), marathon])
  }

  if (isLoading) return <PageSpinner />

  const hasAnnouncements = visibleAnnouncements.length > 0
  const heroItems: HeroItem[] = bookings.length
    ? bookings
    : [{ marathon: visibleMarathons.find((m) => getMarathonAvailability(m) !== 'closed') }]

  return (
    <>
      <HomeHero
        // Starts over when bookings come or go, but not when they only change order.
        key={heroItems.map((item) => `${item.registration?.id}/${item.marathon?.id}`).sort().join()}
        items={heroItems}
        onAction={(registration) => setActiveRegistrationId(registration.id)}
        isBusy={!!activeRegistration}
      />

      <div className={cn('mx-auto grid max-w-6xl gap-x-12 gap-y-10 px-4 py-10', hasAnnouncements && 'lg:grid-cols-[1fr_19rem]')}>
        {hasAnnouncements && (
          <div className="lg:sticky lg:top-24 lg:order-last lg:self-start">
            <AnnouncementsBoard announcements={visibleAnnouncements} />
          </div>
        )}

        <section className="min-w-0">
          <h2 className="font-display text-3xl tracking-wide">Upcoming marathons</h2>
          {visibleMarathons.length === 0 ? (
            <p className="text-muted-foreground mt-3">No marathons published yet. Check back soon.</p>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Input
                  type="search"
                  aria-label="Search marathons"
                  placeholder="Search by name or destination…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="basis-full sm:flex-1 sm:basis-56"
                />
                {AVAILABILITY_FILTERS.map((filter) => (
                  <Button
                    key={filter.value}
                    variant={availabilityFilter === filter.value ? 'secondary' : 'ghost'}
                    aria-pressed={availabilityFilter === filter.value}
                    onClick={() => setAvailabilityFilter(filter.value)}
                    className="px-3 shadow-none"
                  >
                    {filter.label}
                    <span className="text-muted-foreground font-normal tabular-nums">{countOf(filter.value)}</span>
                  </Button>
                ))}
              </div>

              {filtered.length === 0 && (
                <p className="text-muted-foreground mt-6">
                  {query.trim() ? 'No marathons match your search.' : 'No marathons match this filter.'}
                </p>
              )}
              {[...groups].map(([name, group]) => (
                <div key={name} className="mt-8">
                  <h3 className="text-muted-foreground text-sm font-semibold">{name}</h3>
                  <ul className="mt-3 flex flex-col gap-3">
                    {group.map((marathon) => (
                      <MarathonRow
                        key={marathon.id}
                        marathon={marathon}
                        myRegistration={registrationByMarathon.get(`${marathon.id}_${marathon.cycle ?? 1}`)}
                      />
                    ))}
                  </ul>
                </div>
              ))}
              {hasMore && (
                <Button variant="outline" onClick={loadMore} className="mt-4">
                  Load more ({filtered.length - visible.length} remaining)
                </Button>
              )}
            </>
          )}
        </section>
      </div>
      <ReviewsSection className="max-w-6xl pt-4 pb-12 [&_h2]:text-3xl" />

      {activeRegistration && (
        <RegistrationWizard
          registration={activeRegistration}
          marathon={findMarathon(activeRegistration.marathonId)}
          onClose={() => setActiveRegistrationId(null)}
        />
      )}
    </>
  )
}
