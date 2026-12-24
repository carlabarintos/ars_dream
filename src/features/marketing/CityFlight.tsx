import { PauseIcon, PlayIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { CourseTour } from './CourseTour'
import { canFly, planFlight, type Flight } from './courses/courses'

const SKY = '#0a448f'

/** Moving scenery for the blue page headers: one flight over a city, then `onEnd` for the next. */
export function CityFlight({
  flight,
  onEnd,
  isHeld = false,
  isHidden = false,
  className,
  shadeClassName,
}: {
  flight: Flight
  onEnd: () => void
  /** Stops it for as long as something else has the runner's attention. */
  isHeld?: boolean
  /** Fades the city out, to swap it for another. */
  isHidden?: boolean
  className?: string
  /** The gradient that blends the picture into the header, on phones. */
  shadeClassName: string
}) {
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(true)
  const [flying] = useState(canFly)
  const ref = useRef<HTMLDivElement>(null)

  // Drawing the city takes battery, so it rests while scrolled out of view.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={ref} className={cn('lg:absolute lg:inset-0 lg:h-auto', className)}>
      <div className="absolute inset-0" aria-hidden="true">
        <div className={cn('absolute inset-0 transition-opacity duration-700 motion-reduce:transition-none', isHidden && 'opacity-0')}>
          <CourseTour
            course={flight.course}
            stretch={flight.stretch}
            paused={paused || !visible || isHeld}
            onEnd={onEnd}
            sky={SKY}
            mapClassName="absolute inset-8 h-[calc(100%-6rem)] w-[calc(100%-4rem)] lg:left-[50%] lg:w-[46%]"
          />
          {/* Lifts the night-time city into the page's blue. */}
          <div className="absolute inset-0 bg-[#1d67cd]/20" />
        </div>
        {/* Fades out at the top too, so the city isn't cut off by the page header. */}
        <div className={cn('absolute inset-0 lg:bg-[linear-gradient(to_bottom,#1d67cd,transparent_45%),linear-gradient(to_right,#1d67cd,#1558b3_28%,transparent_62%)]', shadeClassName)} />
      </div>
      <div className="absolute right-4 bottom-14 z-20 flex items-center gap-2 text-xs text-white">
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
          className="rounded-md bg-[#04122b]/60 px-2 py-1 hover:underline"
        >
          © OpenStreetMap
        </a>
        {flying && (
          <Button
            variant="ghost"
            size="icon"
            className="bg-[#04122b]/60 text-white hover:bg-[#04122b]/80 hover:text-white"
            aria-label={paused ? 'Play' : 'Pause'}
            onClick={() => setPaused(!paused)}
          >
            {paused ? <PlayIcon /> : <PauseIcon />}
          </Button>
        )}
      </div>
    </div>
  )
}

/** The header of the signed-in pages, over one random city after another. */
export function CityHeader({ title, description }: { title: string; description: string }) {
  const [flight, setFlight] = useState(() => planFlight())
  return (
    <section className="dark text-foreground relative overflow-hidden bg-[linear-gradient(to_bottom,#1d67cd,#0a448f_60%)] lg:bg-[linear-gradient(to_right,#1d67cd,#0a448f_62%)]">
      <div className="pointer-events-none relative z-10 mx-auto max-w-6xl px-4 pt-8 pb-48 sm:pt-12 lg:flex lg:min-h-80 lg:flex-col lg:justify-center lg:pt-10 lg:pb-20">
        <h1 className="font-display text-5xl leading-[0.95] tracking-wide sm:text-6xl">{title}</h1>
        <p className="mt-3 max-w-md text-pretty text-white/85">{description}</p>
      </div>
      <CityFlight
        flight={flight}
        onEnd={() => setFlight(planFlight(undefined, flight.course))}
        className="absolute inset-0"
        shadeClassName="bg-[linear-gradient(to_bottom,#1d67cd,#1558b3_35%,transparent_70%)]"
      />
    </section>
  )
}
