import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, use, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import {
  AdditiveBlending,
  CanvasTexture,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Float32BufferAttribute,
  Fog,
  MathUtils,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  TextureLoader,
  TubeGeometry,
  Vector3,
  type Group,
  type Material,
  type InstancedMesh,
  type Texture,
} from 'three'

import { LANDMARKS, ON_COURSE } from './CourseLandmarks'
import { overviewAt, runAt, type Course, type CourseId, type Gate, type Opening } from './courses/courses'

// One unit is a kilometre: x = east, z = south, y = up.
const NIGHT = '#04122b'
const HILL_SCALE = 6 // the same for every city, so hilly courses look hilly next to flat ones
const BUILDING_SCALE = 2.2
const TUBE_SEGMENTS = 1600
const TUBE_SIDES = 6

interface City {
  /** Half the width and height of the ground map, in km. */
  extent: number[]
  roads: number[][]
  /** Six numbers each, see toBox in scripts/build-course.mjs. */
  buildings: number[]
  ground: Texture | null
}

const cityFiles = import.meta.glob<{ default: Omit<City, 'ground'> }>('./courses/*.city.json')
const groundUrls = import.meta.glob<string>('./courses/*.ground.png', { query: '?url', import: 'default', eager: true })
const cities = new Map<CourseId, Promise<City>>()

/** The streets around a course. If they can't be fetched, the course still flies over a bare ground. */
function loadCity(id: CourseId) {
  if (!cities.has(id)) {
    cities.set(
      id,
      Promise.all([
        cityFiles[`./courses/${id}.city.json`](),
        new TextureLoader().loadAsync(groundUrls[`./courses/${id}.ground.png`]),
      ]).then(
        ([{ default: city }, ground]) => {
          ground.colorSpace = SRGBColorSpace
          ground.anisotropy = 8
          return { ...city, ground }
        },
        () => ({ extent: [12, 12], roads: [], buildings: [], ground: null }),
      ),
    )
  }
  return cities.get(id)!
}

export interface SceneProps {
  course: Course
  gates: Gate[]
  /** Where the whole course fits on a phone, on the first and the last screen. */
  openingsRef?: RefObject<Opening[]>
  /** How far down the page the visitor is, 0..1. */
  scrollRef?: RefObject<number>
  /** Without scrolling: opens on the whole course, runs one stretch of it (each end 0..1), rises again and ends. */
  tour?: { from: number; to: number; paused: boolean; onEnd: () => void }
  /** What the city fades into, matching the page behind it. */
  sky?: string
}

// Seconds into a tour at which the camera starts down, is down, starts up, is up, and the picture has faded.
const TOUR = [1.4, 4, 12.5, 15, 15.8]

type Terrain = (x: number, z: number) => number

const lowest = (course: Course) => Math.min(...course.points.map((p) => p[3] ?? p[2]))

/** Ground height anywhere, blended from the heights known along the route. */
function makeTerrain(course: Course): Terrain {
  const low = lowest(course)
  return (x, z) => {
    let sum = 0
    let weights = 0
    for (const [px, py, top, ground = top] of course.points) {
      const w = 1 / ((px - x) ** 2 + (py + z) ** 2 + 0.08)
      sum += w * (ground - low)
      weights += w
    }
    return ((sum / weights) * HILL_SCALE) / 1000
  }
}

/** Flat strips laid on the ground along polylines stored as [x, y, x, y, ...] in metres. */
function makeStrips(lines: number[][], width: number, lift: number, terrain: Terrain) {
  const position: number[] = []
  const index: number[] = []
  for (const line of lines) {
    const count = line.length / 2
    const at = (i: number) => {
      const k = Math.min(Math.max(i, 0), count - 1) * 2
      return [line[k] / 1000, -line[k + 1] / 1000]
    }
    for (let i = 0; i < count; i++) {
      // Both edges of a bend share one pair of points, set across the average direction.
      const [x, z] = at(i)
      const [[ax, az], [bx, bz]] = [at(i - 1), at(i + 1)]
      const length = Math.hypot(bx - ax, bz - az) || 1
      const [sx, sz] = [((bz - az) / length) * (width / 2), (-(bx - ax) / length) * (width / 2)]
      const y = terrain(x, z) + lift
      const n = position.length / 3
      position.push(x + sx, y, z + sz, x - sx, y, z - sz)
      if (i > 0) index.push(n - 2, n - 1, n, n - 1, n + 1, n)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setIndex(index)
  return geometry
}

function makeGround(terrain: Terrain, [ex, ey]: number[]) {
  const ground = new PlaneGeometry(2 * ex, 2 * ey, 140, 140).rotateX(-Math.PI / 2)
  const position = ground.getAttribute('position')
  const colors: number[] = []
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)]
    position.setY(i, terrain(x, z) - 0.012)
    // Fades into the night over the last 2.5 km, so the map has no visible edge.
    colors.push(1, 1, 1, Math.min((ex - Math.abs(x)) / 2.5, (ey - Math.abs(z)) / 2.5, 1))
  }
  return ground.setAttribute('color', new Float32BufferAttribute(colors, 4))
}

function Buildings({ flat, course, gates, terrain, curve }: {
  flat: number[]; course: Course; gates: Gate[]; terrain: Terrain; curve: CatmullRomCurve3
}) {
  const ref = useRef<InstancedMesh>(null)
  const boxes = useMemo(() => {
    const spots = Object.values(course.landmarks)
    const road = curve.getSpacedPoints(1200)
    /** Kilometres from a point to the nearest wall of a building; 0 inside it. */
    const gap = ([x, y, w, d, angle]: number[], px: number, py: number) => {
      const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
      const [dx, dy] = [px - x / 1000, py - y / 1000]
      return Math.hypot(
        Math.max(Math.abs(dx * cos + dy * sin) - w / 2000, 0),
        Math.max(Math.abs(dy * cos - dx * sin) - d / 2000, 0),
      )
    }
    const arches = gates.map((gate) => curve.getPointAt(gate.at))
    return Array.from({ length: flat.length / 6 }, (_, i) => flat.slice(i * 6, i * 6 + 6)).filter(
      // Keep the course in view, and leave a clearing around the landmarks and arches, drawn larger than life.
      (box) =>
        spots.every(([x, y]) => gap(box, x, y) > 0.12) &&
        arches.every((p) => gap(box, p.x, -p.z) > 0.2) &&
        road.every((p) => gap(box, p.x, -p.z) > 0.024),
    )
  }, [flat, course, gates, curve])

  useLayoutEffect(() => {
    const mesh = ref.current!
    const box = new Object3D()
    const color = new Color()
    boxes.forEach(([x, y, w, d, angle, h], i) => {
      const tall = (h * BUILDING_SCALE) / 1000
      box.position.set(x / 1000, terrain(x / 1000, -y / 1000) + tall / 2, -y / 1000)
      box.rotation.y = (angle * Math.PI) / 180
      box.scale.set(w / 1000, tall, d / 1000)
      box.updateMatrix()
      mesh.setMatrixAt(i, box.matrix)
      mesh.setColorAt(i, color.set('#24569f').lerp(new Color('#6fa0ea'), Math.min(h / 60, 1)))
    })
    mesh.instanceMatrix.needsUpdate = true
    // Missing when there are no buildings to colour.
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [boxes, terrain])

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, boxes.length]} frustumCulled={false}>
      <boxGeometry />
      <meshLambertMaterial />
    </instancedMesh>
  )
}

/** Which way the run is going, over a long stretch of road so that street corners don't jerk it about. */
function headingAt(curve: CatmullRomCurve3, run: number) {
  const from = curve.getPointAt(Math.max(run - 0.02, 0))
  return curve.getPointAt(Math.min(run + 0.025, 1)).sub(from).setY(0).normalize()
}

/** An arch the runner passes under. It rises as they come and sinks once they're through, as many courses double back. */
function Arch({ gate, course, curve, runRef }: {
  gate: Gate; course: Course; curve: CatmullRomCurve3; runRef: RefObject<number>
}) {
  const ref = useRef<Group>(null)
  const invalidate = useThree((state) => state.invalidate)
  const place = curve.getPointAt(gate.at)
  const heading = headingAt(curve, gate.at)

  const title = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 176
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    return texture
  }, [])

  useEffect(() => {
    let current = true
    const font = '150px "Bebas Neue"'
    // Resolves even if the font is missing, and the canvas then falls back to a plain one.
    document.fonts.load(font).finally(() => {
      if (!current) return
      const canvas = title.image as HTMLCanvasElement
      const pen = canvas.getContext('2d')!
      pen.fillStyle = course.accent
      pen.fillRect(0, 0, canvas.width, canvas.height)
      pen.fillStyle = NIGHT
      pen.font = font
      pen.textAlign = 'center'
      pen.fillText(gate.label.toUpperCase(), canvas.width / 2, 142, canvas.width - 60)
      title.needsUpdate = true
      invalidate()
    })
    return () => {
      current = false
      title.dispose()
    }
  }, [title, gate.label, course.accent, invalidate])

  useFrame(() => {
    const ahead = gate.at - runRef.current
    const up = Math.min(Math.max(Math.min((0.085 - ahead) / 0.02, (ahead + 0.022) / 0.012), 0), 1)
    ref.current!.scale.y = 0.001 + 1 - (1 - up) ** 3
    ref.current!.visible = up > 0
  })

  return (
    <group ref={ref} position={[place.x, place.y - 0.03, place.z]} rotation-y={Math.atan2(heading.x, heading.z)}>
      {[-0.19, 0.19].map((x) => (
        <mesh key={x} position={[x, 0.09, 0]}>
          <boxGeometry args={[0.022, 0.22, 0.03]} />
          <meshLambertMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.3} />
        </mesh>
      ))}
      {/* Drawn over whatever stands in front, so the title can always be read. */}
      <mesh position={[0, 0.2, 0]} renderOrder={1}>
        <boxGeometry args={[0.41, 0.0705, 0.032]} />
        <meshBasicMaterial color={course.accent} transparent depthTest={false} />
      </mesh>
      <mesh position={[0, 0.2, -0.0165]} rotation-y={Math.PI} renderOrder={2}>
        <planeGeometry args={[0.41, 0.0705]} />
        <meshBasicMaterial map={title} transparent depthTest={false} />
      </mesh>
    </group>
  )
}

const ENDS: Gate[] = [
  { label: 'Start', at: 0 },
  { label: 'Finish', at: 1 },
]

/** Rises out of the ground as the runner gets close, and faces the road. */
function Landmark({ id, course, terrain, curve, runRef }: {
  id: string; course: Course; terrain: Terrain; curve: CatmullRomCurve3; runRef: RefObject<number>
}) {
  const ref = useRef<Group>(null)
  const [x, y] = course.landmarks[id]
  const { at, facing, spot } = useMemo(() => {
    const last = course.points.length - 1
    const away = (i: number) => Math.hypot(course.points[i][0] - x, course.points[i][1] - y)
    const closest = course.points.reduce((best, _, i) => (away(i) < away(best) ? i : best), 0)
    const road = curve.getTangentAt(closest / last)
    // Drawn this large, a building beside the road would block it, so step it back.
    const [rx, ry] = course.points[closest]
    const back = ON_COURSE.has(id) ? 1 : Math.max(0.17 / away(closest), 1)
    const spot = [rx + (x - rx) * back, -(ry + (y - ry) * back)]
    return { at: closest / last, facing: Math.atan2(road.x, road.z), spot }
  }, [course, curve, id, x, y])

  useFrame(() => {
    const t = Math.min(Math.max((runRef.current - at + 0.07) / 0.05, 0), 1)
    ref.current!.scale.y = 0.001 + 1 - (1 - t) ** 3
    ref.current!.visible = t > 0
  })

  const Model = LANDMARKS[id]
  return (
    <group ref={ref} position={[spot[0], terrain(spot[0], spot[1]), spot[1]]} rotation-y={facing}>
      <Model accent={course.accent} />
    </group>
  )
}

function World({ course, gates, openingsRef, scrollRef, tour, sky = NIGHT }: SceneProps) {
  const city = use(loadCity(course.id))
  const invalidate = useThree((state) => state.invalidate)
  const scene = useThree((state) => state.scene)
  const smoothRef = useRef(scrollRef?.current ?? 0)
  const tourRef = useRef(0)
  const introRef = useRef(0)
  const runRef = useRef(runAt(smoothRef.current))
  const runnerRef = useRef<Group>(null)
  const farAheadRef = useRef<Material>(null)
  const farDoneRef = useRef<Material>(null)

  const world = useMemo(() => {
    const terrain = makeTerrain(course)
    const curve = new CatmullRomCurve3(
      course.points.map(([x, y, top, ground = top]) => {
        const onBridge = ((top - ground) * HILL_SCALE) / 1000
        return new Vector3(x, terrain(x, -y) + onBridge + 0.03, -y)
      }),
      false,
      'centripetal',
    )
    curve.arcLengthDivisions = 2000
    // How far back to stand to fit the whole course, measured for a 1 km wide or tall one.
    const [xs, ys] = [0, 1].map((k) => course.points.map((p) => p[k]))
    const size = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
    const wideLine = Math.max(...size) * 0.0045
    return {
      terrain,
      curve,
      size,
      ground: makeGround(terrain, city.extent),
      roads: makeStrips(city.roads, 0.014, 0.004, terrain),
      // Seen from far above, the course needs a line thick enough to read.
      farAhead: new TubeGeometry(curve, 800, wideLine * 0.6, 4),
      farDone: new TubeGeometry(curve, 800, wideLine, 4),
      ahead: new TubeGeometry(curve, TUBE_SEGMENTS, 0.009, 4),
      done: new TubeGeometry(curve, TUBE_SEGMENTS, 0.016, TUBE_SIDES),
      glow: new TubeGeometry(curve, TUBE_SEGMENTS, 0.04, TUBE_SIDES),
    }
  }, [course, city])

  // Only draw while something moves: scrolling asks for a frame, and the easing asks for the next.
  useEffect(() => {
    const onScroll = () => invalidate()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [invalidate])
  useEffect(() => invalidate(), [tour?.paused, invalidate])

  // React only frees what it made itself, and a tour goes through city after city.
  useEffect(
    () => () => Object.values(world).forEach((part) => part instanceof BufferGeometry && part.dispose()),
    [world],
  )

  useFrame((state, delta) => {
    const camera = state.camera as PerspectiveCamera
    const gap = (scrollRef?.current ?? 0) - smoothRef.current
    if (Math.abs(gap) > 0.00005) {
      smoothRef.current += gap * (1 - Math.exp(-Math.min(delta, 0.05) * 7))
      invalidate()
    }
    // On arrival the city comes up out of the dark and the course draws itself.
    if (introRef.current < 1) {
      introRef.current = Math.min(introRef.current + Math.min(delta, 0.05) / 1.6, 1)
      invalidate()
    }
    const intro = 1 - (1 - introRef.current) ** 3
    world.farAhead.setDrawRange(0, Math.round(intro * 800) * 4 * 6)
    let run = runAt(smoothRef.current)
    let overview = overviewAt(smoothRef.current)
    if (tour) {
      const [leave, low, rise, high, end] = TOUR
      if (!tour.paused && tourRef.current < end) {
        tourRef.current += Math.min(delta, 0.05)
        invalidate()
        if (tourRef.current >= end) {
          // Back to the start, for a tour that stays in the same city.
          tourRef.current = 0
          tour.onEnd()
        }
      }
      const t = tourRef.current
      run = MathUtils.lerp(tour.from, tour.to, t / end)
      overview = 1 - MathUtils.smootherstep(t, leave, low) + MathUtils.smootherstep(t, rise, high)
      state.gl.domElement.style.opacity = String(Math.min(t / 0.8, (end - t) / (end - high), 1))
    }
    runRef.current = run

    const drawn = Math.round(run * TUBE_SEGMENTS) * TUBE_SIDES * 6
    world.done.setDrawRange(0, drawn)
    world.glow.setDrawRange(0, drawn)
    world.farDone.setDrawRange(0, Math.round(run * 800) * 4 * 6)
    farAheadRef.current!.opacity = overview * 0.8
    farDoneRef.current!.opacity = overview

    const runner = world.curve.getPointAt(run)
    runnerRef.current!.position.copy(runner)
    runnerRef.current!.scale.setScalar(1 + overview * Math.max(...world.size) * 0.25)

    // Follow from behind.
    const heading = headingAt(world.curve, run)
    const wide = state.size.width >= 1024
    const aspect = state.size.width / state.size.height
    const chase = runner.clone().addScaledVector(heading, -1.25).add(new Vector3(0, 0.9, 0))
    // Fit the course into the part of the screen the text leaves free.
    const opening = openingsRef?.current[run < 0.5 ? 0 : 1] ?? { center: 0.7, size: 0.26 }
    const [spreadX, spreadY] = world.size
    const tan = Math.tan((camera.fov * Math.PI) / 360)
    const back = Math.max(spreadX / (2 * tan * aspect * (wide ? 0.46 : 0.85)), spreadY / (2 * tan * (wide ? 0.78 : opening.size)))
    const above = new Vector3(0, 0.8 * back, 0.6 * back)
    camera.position.lerpVectors(chase, above, overview)
    camera.lookAt(runner.clone().addScaledVector(heading, 0.35).lerp(new Vector3(0, 0, 0), overview))

    // Slide the picture clear of the text: right on wide screens. On phones the course opens below the text,
    // then the runner stays above the block being read.
    const { width, height } = state.size
    camera.setViewOffset(width, height, wide ? -width * (0.17 + 0.03 * overview) : 0, height * (wide ? 0.05 : 0.1 + (0.4 - opening.center) * overview), width, height)

    const fog = scene.fog as Fog
    fog.near = (1.6 + overview * back * 1.1) * intro
    fog.far = (6.5 + overview * back * 1.8) * (0.3 + 0.7 * intro)
  })

  return (
    <>
      <fog attach="fog" args={[sky, 1.6, 6.5]} />
      <hemisphereLight args={['#a9c8ff', '#0a2350', 1.6]} />
      <directionalLight position={[-6, 8, 3]} intensity={2.2} color="#fff1d6" />

      <mesh geometry={world.ground} renderOrder={-1}>
        <meshLambertMaterial vertexColors transparent map={city.ground} color={city.ground ? '#ffffff' : '#0c2b5e'} />
      </mesh>
      <mesh geometry={world.roads}>
        <meshBasicMaterial color="#2a5596" />
      </mesh>
      <Buildings flat={city.buildings} course={course} gates={gates} terrain={world.terrain} curve={world.curve} />

      <mesh geometry={world.ahead}>
        <meshBasicMaterial color="#ffffff" transparent opacity={0.55} />
      </mesh>
      <mesh geometry={world.done} frustumCulled={false}>
        <meshBasicMaterial color={course.accent} fog={false} />
      </mesh>
      <mesh geometry={world.glow} frustumCulled={false}>
        {/* No depth test, so the course still shows faintly where a building hides it. */}
        <meshBasicMaterial color={course.accent} transparent opacity={0.22} depthWrite={false} depthTest={false} />
      </mesh>

      <mesh geometry={world.farAhead}>
        <meshBasicMaterial ref={farAheadRef} color="#ffffff" fog={false} transparent depthTest={false} />
      </mesh>
      <mesh geometry={world.farDone} frustumCulled={false}>
        <meshBasicMaterial ref={farDoneRef} color={course.accent} fog={false} transparent depthTest={false} />
      </mesh>

      {[...ENDS, ...gates].map((gate) => (
        <Arch key={gate.label} gate={gate} course={course} curve={world.curve} runRef={runRef} />
      ))}

      {Object.keys(course.landmarks).map((id) => (
        <Landmark key={id} id={id} course={course} terrain={world.terrain} curve={world.curve} runRef={runRef} />
      ))}

      <group ref={runnerRef}>
        <mesh>
          <sphereGeometry args={[0.03, 20, 14]} />
          <meshBasicMaterial color="#ffffff" fog={false} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.06, 20, 14]} />
          <meshBasicMaterial color={course.accent} transparent opacity={0.3} blending={AdditiveBlending} depthWrite={false} />
        </mesh>
      </group>
    </>
  )
}

export default function CourseScene(props: SceneProps) {
  return (
    <Canvas flat frameloop="demand" dpr={[1, 1.75]} camera={{ fov: 42, near: 0.08, far: 200 }}>
      <color attach="background" args={[props.sky ?? NIGHT]} />
      <Suspense fallback={null}>
        <World key={props.course.id} {...props} />
      </Suspense>
    </Canvas>
  )
}
