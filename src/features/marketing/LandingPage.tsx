import { ArrowRightIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { MedalIcon } from '@/components/MedalIcon'
import { Button } from '@/components/ui/button'
import { ReviewsSection } from '@/features/reviews/ReviewsSection'
import { cn } from '@/lib/utils'
import { CourseFlight } from './CourseFlight'
import { COURSES, type Course } from './courses/courses'

const STEPS = [
  { title: 'Join the waitlist', description: 'Hold your place in a transparent, first-come queue.' },
  { title: 'Get an offer', description: 'Our team reviews applications and offers you a slot as capacity allows.' },
  { title: 'Accept terms', description: 'Choose your package and accept your tour offer.' },
  { title: 'Submit payment', description: 'Send proof of payment for our team to verify against your package.' },
  { title: 'Confirmed', description: "You're booked. Answer the event questionnaire if there is one, and we'll see you at the start line." },
]

const REASONS = [
  { title: 'Your seat, guaranteed', description: "Every package tracks real capacity. When we confirm your seat, it's yours." },
  {
    title: 'Philippines-based concierge',
    description: 'Real people review your queue, payments and questions. Not a faceless booking engine.',
  },
  { title: 'End-to-end logistics', description: 'From queue to confirmation, we manage the details so you can focus on training.' },
]

const HEADLINE = ['Run', 'the', "world's", 'greatest', 'marathons.']

// Phones have no room beside the course, so each block carries its own ground there.
const PANEL = 'sd-reveal max-w-xl max-lg:rounded-lg max-lg:bg-[#04122b]/90 max-lg:p-5'
const HEADING = 'font-display text-balance text-5xl leading-[0.95] tracking-wide sm:text-7xl'

function ReserveButton({ course, className }: { course: Course; className?: string }) {
  return (
    <Button
      size="lg"
      asChild
      className={cn('group bg-none text-[#04122b] active:scale-[0.98] max-sm:px-3 sm:text-base', className)}
      style={{ backgroundColor: course.accent }}
    >
      <Link to="/sign-in" state={{ city: course.id }}>
        Reserve Your Spot
        <ArrowRightIcon className="transition-transform group-hover:translate-x-1" />
      </Link>
    </Button>
  )
}

/** The runner passes under an arch with this title on it as the text arrives. */
function Station({ title, description }: { title: string; description: string }) {
  return (
    <li data-gate={title} className={PANEL}>
      <h3 className="font-display text-4xl tracking-wide sm:text-6xl">{title}</h3>
      <p className="mt-3 max-w-[40ch] text-lg">{description}</p>
    </li>
  )
}

/** The whole page is one marathon: it opens on the course, books along the way and signs up at the finish. */
export function LandingPage() {
  const [course, setCourse] = useState(COURSES[0])

  return (
    <CourseFlight course={course} onPick={setCourse}>
      <section data-overview className="flex min-h-svh flex-col pt-6 sm:pt-10 max-lg:-mx-4 max-lg:bg-[linear-gradient(#04122b_50%,transparent_68%)] max-lg:px-4 lg:justify-center lg:pt-0 lg:pb-40">
        <h1 className="font-display text-5xl leading-[0.92] tracking-wide sm:text-7xl lg:max-w-[9em]">
          {HEADLINE.map((word, i) => (
            <span key={word} className="inline-block overflow-hidden pr-[0.22em] align-bottom">
              <span className="kinetic-word" style={{ ['--i' as string]: i }}>
                {word}
              </span>
            </span>
          ))}
        </h1>
        <p className="animate-fade-up-in mt-4 max-w-[44ch] sm:text-lg" style={{ animationDelay: '520ms' }}>
          The Philippines' only World Marathon Majors travel specialist. Tour packages booked through a fair queue and
          handled end to end for Filipino runners.
        </p>
        <div className="animate-fade-up-in mt-6 flex flex-wrap gap-2 sm:gap-3" style={{ animationDelay: '640ms' }}>
          <ReserveButton course={course} />
          <Button size="lg" asChild className="bg-[#17386f] bg-none text-white hover:bg-[#25509a] active:scale-[0.98] max-sm:px-3 sm:text-base">
            <a href="#how-it-works">See How It Works</a>
          </Button>
        </div>
      </section>

      <section className={PANEL}>
        <h2 className={HEADING}>Run {course.city} before you fly.</h2>
        <p className="mt-4 max-w-[42ch] text-lg">
          Follow the course from start to finish, and see how your trip comes together along the way.
        </p>
      </section>

      <section className="contents">
        <div id="how-it-works" className={cn(PANEL, 'scroll-mt-32')}>
          <h2 className={HEADING}>Booking, done right.</h2>
          <p className="mt-4 max-w-[42ch] text-lg">
            A real travel-agency process, not an instant checkout. Every applicant is reviewed so a confirmed seat is a
            guaranteed seat.
          </p>
        </div>
        <ol className="contents">
          {STEPS.map((step) => (
            <Station key={step.title} {...step} />
          ))}
        </ol>
      </section>

      <section className="contents">
        <h2 className={cn(PANEL, HEADING)}>Built for runners who fly to race.</h2>
        <ul className="contents">
          {REASONS.map((reason) => (
            <Station key={reason.title} {...reason} />
          ))}
        </ul>
      </section>

      <div data-gate="From our runners" className="max-lg:rounded-lg max-lg:bg-[#04122b]/90 max-lg:py-5 lg:max-w-2xl">
        <ReviewsSection className="lg:px-0" />
      </div>

      <section data-overview className="flex min-h-[calc(100svh-12rem)] flex-col items-start pt-6 max-lg:-mx-4 max-lg:bg-[linear-gradient(transparent,#04122b_6%,#04122b_62%,transparent_82%)] max-lg:px-4 lg:min-h-[calc(100svh-10rem)] lg:justify-center lg:pt-0">
        <MedalIcon city={course.id} className="animate-medal-sway w-12 lg:w-20" />
        <h2 className={cn(HEADING, 'mt-4 max-w-[9em]')}>
          Your next start line is waiting.
        </h2>
        <p className="mt-4 max-w-[42ch] text-lg">
          Create your account to see live availability and join the waitlist for our current tours.
        </p>
        <ReserveButton course={course} className="mt-7" />
        <p className="mt-5 text-sm text-white/75">ARS Dream Sports, Manila, Philippines</p>
      </section>
    </CourseFlight>
  )
}
