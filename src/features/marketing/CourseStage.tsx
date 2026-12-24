import { Suspense, lazy, useState } from 'react'

import { ErrorBoundary } from '@/components/ErrorBoundary'
import type { SceneProps } from './CourseScene'
import { canFly, type Course } from './courses/courses'

const CourseScene = lazy(() => import('./CourseScene'))

/** The flat version, for reduced motion and for browsers that can't run the 3D. */
function CourseMap({ course, className }: { course: Course; className: string }) {
  const xs = course.points.map((p) => p[0])
  const ys = course.points.map((p) => -p[1])
  const [x, y] = [Math.min(...xs) - 0.5, Math.min(...ys) - 0.5]
  const line = course.points.map((p) => `${p[0]},${-p[1]}`).join(' ')
  return (
    <svg
      viewBox={`${x} ${y} ${Math.max(...xs) + 0.5 - x} ${Math.max(...ys) + 0.5 - y}`}
      className={className}
    >
      <polyline points={line} fill="none" stroke={course.accent} strokeWidth={0.12} strokeLinejoin="round" />
      <circle cx={xs[0]} cy={ys[0]} r={0.2} fill="#fff" />
    </svg>
  )
}

/** The 3D course, or the flat map where it can't load or run. Fills its parent. */
export function CourseStage({ mapClassName, ...scene }: SceneProps & { mapClassName: string }) {
  const [flying] = useState(canFly)
  const map = <CourseMap course={scene.course} className={mapClassName} />
  if (!flying) return map
  return (
    <ErrorBoundary fallback={map}>
      <Suspense fallback={null}>
        <CourseScene {...scene} />
      </Suspense>
    </ErrorBoundary>
  )
}
