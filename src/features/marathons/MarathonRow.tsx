import { Link } from 'react-router-dom'

import { MarathonBanner } from '@/components/MarathonBanner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { canReRegister } from '@/features/registrations/registration-flow'
import { StatusBadge } from '@/features/registrations/StatusBadge'
import type { Marathon, Registration } from '@/types'

import { AVAILABILITY_PILL, formatEventDate, getMarathonAvailability, getSlotsLabel } from './marathon-status'

/** One tour on Home. The whole row opens its packages; a runner's own booking shows where it stands instead of the button. */
export function MarathonRow({ marathon, myRegistration }: { marathon: Marathon; myRegistration?: Registration }) {
  const availability = getMarathonAvailability(marathon)

  return (
    <li className="group border-border bg-card hover:border-primary/40 relative flex gap-4 rounded-2xl border p-4 shadow-sm max-[359px]:p-3 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:items-center sm:gap-5">
      <MarathonBanner
        url={marathon.bannerImageUrl}
        vertical={marathon.bannerVertical}
        sideUrl={marathon.bannerSideImageUrl}
        className="aspect-[4/3] w-24 max-[359px]:w-20 shrink-0 self-start rounded-lg sm:aspect-[5/2] sm:w-56"
        imageClassName="transition-transform duration-300 group-hover:scale-105"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
        <div className="min-w-0 flex-1">
          <h4 className="font-display text-2xl leading-none tracking-wide text-balance">
            {/* Stretched over the row, so the picture is a target too. */}
            <Link to={`/marathons/${marathon.id}/packages`} className="after:absolute after:inset-0 group-hover:underline">
              {marathon.title}
            </Link>
          </h4>
          <p className="mt-1.5 text-sm font-medium">{formatEventDate(marathon.eventDate?.toDate())}</p>
          <p className="text-muted-foreground text-sm">{marathon.location}</p>
          {availability !== 'closed' && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">{getSlotsLabel(marathon)}</span>
              {availability === 'filling' && (
                <Badge variant={AVAILABILITY_PILL.filling.variant}>{AVAILABILITY_PILL.filling.label}</Badge>
              )}
            </div>
          )}
        </div>
        {myRegistration && !canReRegister(myRegistration) ? (
          <Link to={`/my-registrations#${myRegistration.id}`} className="relative self-start sm:self-center">
            <StatusBadge registration={myRegistration} marathon={marathon} className="whitespace-normal" />
          </Link>
        ) : (
          availability !== 'closed' && (
            <Button variant="outline" asChild className="relative self-start sm:self-center">
              <Link to={`/marathons/${marathon.id}/packages`}>View & Join Waitlist</Link>
            </Button>
          )
        )}
      </div>
    </li>
  )
}
