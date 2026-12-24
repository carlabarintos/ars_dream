import { useRef } from 'react'

import { CourseStage } from './CourseStage'
import { MARATHON_KM, type Course, type Gate } from './courses/courses'

const NO_GATES: Gate[] = []

/** The 3D course as moving scenery: flies along a stretch of it (in kilometres), then calls `onEnd` for the next one. */
export function CourseTour({
  course,
  stretch: { from, to },
  paused,
  onEnd,
  sky,
  mapClassName,
}: {
  course: Course
  stretch: { from: number; to: number }
  paused: boolean
  onEnd: () => void
  sky?: string
  mapClassName: string
}) {
  const openingsRef = useRef([{ center: 0.42, size: 0.6 }, { center: 0.42, size: 0.6 }])
  return (
    <CourseStage
      course={course}
      gates={NO_GATES}
      openingsRef={openingsRef}
      tour={{ from: from / MARATHON_KM, to: to / MARATHON_KM, paused, onEnd }}
      sky={sky}
      mapClassName={mapClassName}
    />
  )
}
