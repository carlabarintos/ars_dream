import { PauseIcon, PlayIcon } from 'lucide-react'
import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { CourseStage } from '@/features/marketing/CourseStage'
import { COURSES, MARATHON_KM, canFly, type CourseId, type Gate } from '@/features/marketing/courses/courses'

/** The stretch of each course shown behind the form, in kilometres, and the landmark on it. */
const STRETCHES: Record<CourseId, { from: number; to: number; place: string }> = {
  'new-york': { from: 0, to: 4, place: 'Verrazzano-Narrows Bridge' },
  berlin: { from: 38.6, to: 42.1, place: 'Brandenburg Gate' },
  london: { from: 17.6, to: 21.6, place: 'Tower Bridge' },
  tokyo: { from: 33.6, to: 37.2, place: 'Tokyo Tower' },
  sydney: { from: 0.2, to: 4.2, place: 'Harbour Bridge' },
}

const NO_GATES: Gate[] = []

/**
 * The page around the account forms: a run that goes from city to city, starting with the one being looked at on
 * the landing page. Fields inside get a ground that shows on navy.
 */
export function StartLine({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const { state } = useLocation()
  const [index, setIndex] = useState(() => Math.max(COURSES.findIndex((c) => c.id === state?.city), 0))
  const [paused, setPaused] = useState(false)
  const [flying] = useState(canFly)
  const openingsRef = useRef([{ center: 0.42, size: 0.6 }, { center: 0.42, size: 0.6 }])

  const course = COURSES[index]
  const { from, to, place } = STRETCHES[course.id]

  return (
    <div
      className="dark text-foreground relative flex flex-1 flex-col bg-[#04122b]"
      style={{ '--course': course.accent } as CSSProperties}
    >
      {/* On phones the picture takes whatever height the form leaves; on wide screens it fills the page. */}
      <div className="relative -mb-8 min-h-32 flex-1 lg:absolute lg:inset-0 lg:mb-0">
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          <CourseStage
            course={course}
            gates={NO_GATES}
            openingsRef={openingsRef}
            tour={{
              from: from / MARATHON_KM,
              to: to / MARATHON_KM,
              paused,
              onEnd: () => setIndex((index + 1) % COURSES.length),
            }}
            mapClassName="absolute inset-4 h-[calc(100%-2rem)] w-[calc(100%-2rem)] lg:left-[50%] lg:w-[46%]"
          />
          {/* Fades the picture into the page: downwards on phones, to the left on wide screens. */}
          <div className="absolute inset-0 bg-[linear-gradient(to_top,#04122b_8%,transparent_50%)] lg:bg-[linear-gradient(to_right,#04122b_25%,#04122bb3_40%,transparent_56%)]" />
        </div>
        {flying && (
          <div className="absolute top-2 right-3 z-10 flex items-center gap-2 lg:top-auto lg:right-8 lg:bottom-4">
            <p key={course.id} className="animate-bib-tick font-display flex h-10 items-center gap-1.5 rounded-md bg-[#04122b] px-3 text-lg leading-none tracking-wide lg:text-2xl" aria-hidden="true">
              <span style={{ color: course.accent }}>{course.city}</span>
              {/* On phones the full name would cover the landmark itself. */}
              <span className="hidden lg:inline">{place}</span>
            </p>
            <Button
              variant="ghost"
              size="icon"
              className="bg-[#17386f] text-white hover:bg-[#25509a]"
              aria-label={paused ? 'Play the background' : 'Pause the background'}
              onClick={() => setPaused(!paused)}
            >
              {paused ? <PlayIcon /> : <PauseIcon />}
            </Button>
          </div>
        )}
      </div>

      <div className="pointer-events-none relative mx-auto w-full max-w-7xl px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))] pb-3 lg:flex lg:flex-1 lg:items-center lg:py-4">
        <div className="pointer-events-auto mx-auto w-full max-w-md lg:mx-0 [&_[data-slot=input]]:h-11 [&_[data-slot=input]]:border-[#4a76bf] [&_[data-slot=input]]:bg-[#0b2350] [&_[data-slot=select-trigger]]:h-11 [&_[data-slot=select-trigger]]:border-[#4a76bf] [&_[data-slot=select-trigger]]:bg-[#0b2350]">
          <h1 className="font-display text-4xl leading-[0.95] tracking-wide text-balance sm:text-6xl">{title}</h1>
          <p className="mt-2 mb-4 lg:mt-3 lg:mb-6">{description}</p>
          {children}
        </div>
      </div>
    </div>
  )
}

/** Colours a main button like the course, and a second one like the page's other quiet buttons. */
export const MAIN_BUTTON = 'h-11 w-full bg-[var(--course)] bg-none text-base text-[#04122b] transition-colors duration-1000'
export const QUIET_BUTTON = 'h-11 w-full bg-[#17386f] bg-none text-base text-white hover:bg-[#25509a]'
