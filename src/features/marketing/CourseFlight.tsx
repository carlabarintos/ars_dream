import { useEffect, useRef, useState, type ReactNode } from 'react'

import { cn } from '@/lib/utils'
import { CourseStage } from './CourseStage'
import { COURSES, MARATHON_KM, canFly, clamp01, runAt, type Course, type Gate, type Opening } from './courses/courses'

/** Course height, on the same 0-100 m scale for every city so a flat course looks flat. */
function heightPath(course: Course) {
  const step = 1000 / (course.points.length - 1)
  return `M0,100 ${course.points.map((p, i) => `L${(i * step).toFixed(1)},${(100 - p[2]).toFixed(1)}`).join(' ')} L1000,100 Z`
}

/** What to say at a kilometre: the place just reached, or the next one once it's well behind. */
function captionAt(course: Course, km: number) {
  const index = Math.max(course.stops.findLastIndex((stop) => km >= stop.km - 0.05), 0)
  const next = course.stops[index + 1]
  return next && km - course.stops[index].km > 2 ? { name: `Next: ${next.name}`, note: `At ${next.km} km.` } : course.stops[index]
}

function CityButtons({ course, onPick }: { course: Course; onPick: (course: Course) => void }) {
  return (
    <div className="flex gap-1 sm:gap-2" role="group" aria-label="Choose a marathon">
      {COURSES.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={c === course}
          onClick={() => onPick(c)}
          className={cn(
            'rounded-md px-2 py-2.5 text-[13px] font-semibold whitespace-nowrap transition-colors active:scale-[0.97] sm:px-4 sm:text-base max-lg:landscape:px-2.5 max-lg:landscape:text-sm',
            c === course ? 'text-[#04122b]' : 'bg-[#17386f] text-white hover:bg-[#25509a]',
          )}
          style={c === course ? { backgroundColor: c.accent } : undefined}
        >
          {c.city}
        </button>
      ))}
    </div>
  )
}

/**
 * Runs a marathon course behind the page: the first screen shows the whole of it, scrolling runs it, and the
 * last screen looks back on it. Children marked `data-gate="Title"` get an arch over the road where they appear, and
 * on phones the whole course is fitted under the text of the two marked `data-overview`.
 */
export function CourseFlight({ course, onPick, children }: {
  course: Course; onPick: (course: Course) => void; children: ReactNode
}) {
  const [flying] = useState(canFly)
  const [caption, setCaption] = useState(() => captionAt(course, 0))
  const [gates, setGates] = useState<Gate[]>([])
  const pageRef = useRef<HTMLDivElement>(null)
  const kmRef = useRef<HTMLSpanElement>(null)
  const fillRef = useRef<SVGRectElement>(null)
  const scrollRef = useRef(0)
  const stageRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const openingsRef = useRef<Opening[]>([])

  useEffect(() => {
    const page = pageRef.current!
    const scrollAt = (y: number) => clamp01(y / (page.offsetHeight - window.innerHeight))

    function onScroll() {
      scrollRef.current = scrollAt(-page.getBoundingClientRect().top)
      const run = runAt(scrollRef.current)
      const km = run * MARATHON_KM
      kmRef.current!.textContent = km.toFixed(1)
      fillRef.current!.setAttribute('width', String(run * 1000))
      const now = captionAt(course, km)
      setCaption((shown) => (shown.name === now.name ? shown : now))
    }

    function onResize() {
      const wide = window.innerWidth >= 1024
      const top = page.getBoundingClientRect().top
      setGates(
        [...page.querySelectorAll<HTMLElement>('[data-gate]')].map((el) => {
          const box = el.getBoundingClientRect()
          // Beside the text on wide screens. On phones just before it, while the road above it is still clear.
          const y = wide ? box.top + box.height / 2 - window.innerHeight / 2 : box.top - window.innerHeight * 0.62
          return { label: el.dataset.gate!, at: runAt(scrollAt(y - top)) }
        }),
      )
      // The picture lines up with the top of the page on the first screen, and with the bottom of it on the last.
      const stage = stageRef.current!.offsetHeight
      const bar = barRef.current!.offsetHeight + 32
      const [first, last] = [...page.querySelectorAll('[data-overview]')].map(
        (el) => el.lastElementChild!.getBoundingClientRect().bottom - top,
      )
      const header = top + window.scrollY
      openingsRef.current = [
        [first, window.innerHeight - header - bar],
        [last - page.offsetHeight + stage, stage - bar],
      ].map(([from, to]) => ({ center: (from + to) / 2 / stage, size: Math.max((to - from) / stage, 0.16) }))
      onScroll()
    }

    // Also fires once at the start, and again when the reviews load and make the page longer.
    const observer = new ResizeObserver(onResize)
    observer.observe(page)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', onScroll)
    }
  }, [course])

  const height = heightPath(course)

  return (
    // Always the dark theme: the course is run at night, whatever the visitor's setting.
    <div ref={pageRef} className="dark text-foreground relative bg-[#04122b]">
      <div className="absolute inset-0" aria-hidden="true">
        <div ref={stageRef} className="sticky top-0 h-[100lvh] overflow-hidden">
          <CourseStage
            course={course}
            gates={gates}
            openingsRef={openingsRef}
            scrollRef={scrollRef}
            mapClassName="absolute inset-x-4 top-[52%] bottom-36 h-auto w-[calc(100%-2rem)] lg:top-24 lg:right-8 lg:left-[46%] lg:h-[calc(100%-15rem)] lg:w-[50%]"
          />
          <div className="absolute inset-0 hidden bg-[linear-gradient(to_right,#04122b_8%,#04122bb3_30%,transparent_52%)] lg:block" />
        </div>
      </div>

      <div className={cn('relative mx-auto flex max-w-7xl flex-col px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))]', flying ? 'gap-[70svh] lg:gap-[60svh]' : 'gap-24')}>
        {children}
      </div>

      <div ref={barRef} className="sticky bottom-0 z-10 bg-[#04122b] text-white">
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="absolute bottom-full h-8 w-full sm:h-12" aria-hidden="true">
          <clipPath id="course-run">
            <rect ref={fillRef} y="0" width="0" height="100" />
          </clipPath>
          <path d={height} fill="#17386f" />
          <path d={height} fill={course.accent} clipPath="url(#course-run)" />
        </svg>
        <div className="mx-auto flex max-w-7xl flex-col gap-x-8 gap-y-2 px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))] pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:flex-row lg:items-center lg:justify-between max-lg:landscape:flex-row max-lg:landscape:items-center max-lg:landscape:justify-between">
          <div className="flex min-w-0 items-baseline gap-4" aria-hidden="true">
            <p className="font-display w-[3em] shrink-0 text-3xl leading-none tabular-nums lg:text-5xl" style={{ color: course.accent }}>
              <span ref={kmRef}>0.0</span>
              <span className="ml-1.5 text-lg text-white lg:text-2xl">km</span>
            </p>
            <div key={caption.name} className="animate-bib-tick min-w-0">
              <p className="font-display truncate text-xl leading-none tracking-wide lg:text-2xl">{caption.name}</p>
              <p className="mt-1 hidden text-sm lg:block">{caption.note}</p>
            </div>
          </div>
          <ol className="sr-only">
            {course.stops.map((s) => (
              <li key={s.km}>{`${s.km} km: ${s.name}. ${s.note}`}</li>
            ))}
          </ol>
          <div>
            <CityButtons course={course} onPick={onPick} />
            <p className="mt-1.5 text-[11px] text-white/70">
              Stylised route, not the official map. Map data ©{' '}
              <a href="https://www.openstreetmap.org/copyright" className="underline hover:text-white" target="_blank" rel="noreferrer">
                OpenStreetMap
              </a>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
