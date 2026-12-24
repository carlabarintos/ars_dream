import type { ReactNode } from 'react'
import { DoubleSide, Quaternion, Vector3 } from 'three'

// Simple shapes in kilometres, a few times larger than life so they read from the air.
// Each stands on y = 0; the course runs along z.
const STONE = '#f1ead9'
const STEEL = '#b9c9e6'
const GLASS = '#a9d4ff'

type Point = [number, number, number]

const Skin = ({ color = STONE }: { color?: string }) => (
  <meshLambertMaterial color={color} emissive={color} emissiveIntensity={0.4} side={DoubleSide} />
)

function Block({ at, size, color }: { at: Point; size: Point; color?: string }) {
  return (
    <mesh position={at}>
      <boxGeometry args={size} />
      <Skin color={color} />
    </mesh>
  )
}

function Column({ y = 0, height, r, top = r, sides = 16, x = 0, z = 0, color }: {
  y?: number; height: number; r: number; top?: number; sides?: number; x?: number; z?: number; color?: string
}) {
  return (
    // Four-sided columns are turned to stand square to the road.
    <mesh position={[x, y + height / 2, z]} rotation-y={sides === 4 ? Math.PI / 4 : 0}>
      <cylinderGeometry args={[top, r, height, sides]} />
      <Skin color={color} />
    </mesh>
  )
}

function Ball({ at, r, color, squash = 1 }: { at: Point; r: number; color?: string; squash?: number }) {
  return (
    <mesh position={at} scale-y={squash}>
      <sphereGeometry args={[r, 24, 16]} />
      <Skin color={color} />
    </mesh>
  )
}

const UP = new Vector3(0, 1, 0)

function Beam({ from, to, r, color }: { from: Point; to: Point; r: number; color?: string }) {
  const [a, b] = [new Vector3(...from), new Vector3(...to)]
  const along = b.clone().sub(a)
  return (
    <mesh
      position={a.clone().add(b).multiplyScalar(0.5)}
      quaternion={new Quaternion().setFromUnitVectors(UP, along.clone().normalize())}
    >
      <cylinderGeometry args={[r, r, along.length(), 6]} />
      <Skin color={color} />
    </mesh>
  )
}

/** A chain of beams along z following a height curve: cables, arches and trusses. */
function Curve({ x, from, to, height, r, color, steps = 12 }: {
  x: number; from: number; to: number; height: (t: number) => number; r: number; color?: string; steps?: number
}) {
  const at = (i: number): Point => [x, height(i / steps), from + ((to - from) * i) / steps]
  return Array.from({ length: steps }, (_, i) => <Beam key={i} from={at(i)} to={at(i + 1)} r={r} color={color} />)
}

const sag = (low: number, high: number) => (t: number) => low + (high - low) * (2 * t - 1) ** 2
const both = [-1, 1]

/** Landmarks the course runs through or over, so they stay exactly where they are. */
export const ON_COURSE = new Set([
  'brandenburg-gate', 'verrazzano-bridge', 'queensboro-bridge', 'tower-bridge', 'harbour-bridge',
])

export const LANDMARKS: Record<string, (props: { accent: string }) => ReactNode> = {
  // Berlin
  'victory-column': ({ accent }) => (
    <>
      <Block at={[0, 0.02, 0]} size={[0.13, 0.04, 0.13]} />
      <Column y={0.04} height={0.05} r={0.05} />
      <Column y={0.09} height={0.2} r={0.02} top={0.016} />
      <Column y={0.29} height={0.012} r={0.026} />
      <Column y={0.302} height={0.07} r={0.018} top={0.006} color={accent} />
      <Block at={[0, 0.35, 0]} size={[0.07, 0.03, 0.008]} color={accent} />
    </>
  ),
  'tv-tower': () => (
    <group scale={0.6}>
      <Column height={0.06} r={0.06} top={0.022} />
      <Column y={0.06} height={0.56} r={0.022} top={0.012} />
      <Ball at={[0, 0.65, 0]} r={0.055} color="#cfe0ff" />
      <Column y={0.7} height={0.13} r={0.012} top={0.008} />
      <Column y={0.83} height={0.17} r={0.006} top={0.002} color="#ff5b4a" />
    </group>
  ),
  'schoeneberg-town-hall': () => (
    <>
      <Block at={[0, 0.045, 0]} size={[0.3, 0.09, 0.1]} />
      <Block at={[0, 0.16, 0.02]} size={[0.06, 0.32, 0.06]} />
      <Column y={0.32} height={0.05} r={0.026} sides={8} />
      <Column y={0.37} height={0.05} r={0.03} top={0.002} sides={8} color="#6fb59a" />
    </>
  ),
  'memorial-church': () => (
    <>
      {/* The ruined spire ends in a jagged break; the modern belfry stands beside it. */}
      <Block at={[0, 0.09, 0]} size={[0.09, 0.18, 0.09]} color="#c9b79a" />
      <Column y={0.18} height={0.12} r={0.055} top={0.03} sides={6} color="#c9b79a" />
      <Column y={0.29} height={0.05} r={0.014} top={0.001} sides={3} x={-0.014} color="#c9b79a" />
      <Column y={0.29} height={0.03} r={0.012} top={0.001} sides={3} x={0.016} z={0.008} color="#c9b79a" />
      <Column height={0.2} r={0.026} sides={6} x={0.13} color="#3f7be0" />
      <Column height={0.07} r={0.06} sides={8} x={-0.14} color="#3f7be0" />
    </>
  ),
  'brandenburg-gate': ({ accent }) => (
    <>
      {[-0.15, -0.095, -0.04, 0.04, 0.095, 0.15].map((x) => (
        <group key={x}>
          <Column height={0.15} r={0.013} x={x} z={-0.035} />
          <Column height={0.15} r={0.013} x={x} z={0.035} />
        </group>
      ))}
      <Block at={[0, 0.165, 0]} size={[0.35, 0.03, 0.11]} />
      <Block at={[0, 0.197, 0]} size={[0.22, 0.035, 0.09]} />
      <Block at={[0, 0.235, 0]} size={[0.07, 0.04, 0.05]} color={accent} />
      <Column y={0.25} height={0.04} r={0.009} color={accent} />
    </>
  ),

  // New York
  'verrazzano-bridge': () => (
    <>
      {both.map((end) => (
        <group key={end}>
          {both.map((side) => (
            <Block key={side} at={[side * 0.055, 0.4, end * 0.65]} size={[0.025, 0.8, 0.035]} color={STEEL} />
          ))}
          <Block at={[0, 0.77, end * 0.65]} size={[0.13, 0.05, 0.03]} color={STEEL} />
          <Block at={[0, 0.34, end * 0.65]} size={[0.13, 0.03, 0.03]} color={STEEL} />
        </group>
      ))}
      {both.map((side) => (
        <group key={side}>
          <Curve x={side * 0.055} from={-0.65} to={0.65} height={sag(0.46, 0.8)} r={0.006} color={STEEL} />
          <Beam from={[side * 0.055, 0.8, 0.65]} to={[side * 0.055, 0.3, 1.15]} r={0.006} color={STEEL} />
          <Beam from={[side * 0.055, 0.8, -0.65]} to={[side * 0.055, 0.3, -1.15]} r={0.006} color={STEEL} />
        </group>
      ))}
    </>
  ),
  'clock-tower': ({ accent }) => (
    <>
      <Block at={[0, 0.07, 0]} size={[0.12, 0.14, 0.1]} color="#d9c7a3" />
      <Block at={[0, 0.21, 0]} size={[0.075, 0.2, 0.07]} color="#d9c7a3" />
      <Block at={[0, 0.34, 0]} size={[0.05, 0.08, 0.05]} color="#d9c7a3" />
      <Ball at={[0, 0.385, 0]} r={0.026} color={accent} />
      <Column y={0.4} height={0.04} r={0.005} top={0.001} color={accent} />
    </>
  ),
  'queensboro-bridge': () => (
    <>
      {both.map((side) => (
        <group key={side}>
          {[-0.62, -0.13, 0.13, 0.62].map((z) => (
            <Block key={z} at={[side * 0.045, 0.24, z]} size={[0.02, 0.48, 0.025]} color={STEEL} />
          ))}
          <Curve x={side * 0.045} from={-0.62} to={-0.13} height={sag(0.33, 0.47)} r={0.008} color={STEEL} steps={8} />
          <Curve x={side * 0.045} from={0.13} to={0.62} height={sag(0.33, 0.47)} r={0.008} color={STEEL} steps={8} />
          <Beam from={[side * 0.045, 0.47, -0.13]} to={[side * 0.045, 0.47, 0.13]} r={0.008} color={STEEL} />
          <Beam from={[side * 0.045, 0.47, 0.62]} to={[side * 0.045, 0.24, 0.85]} r={0.008} color={STEEL} />
          <Beam from={[side * 0.045, 0.47, -0.62]} to={[side * 0.045, 0.24, -0.85]} r={0.008} color={STEEL} />
        </group>
      ))}
    </>
  ),
  'empire-state': ({ accent }) => (
    <>
      <Block at={[0, 0.04, 0]} size={[0.2, 0.08, 0.13]} />
      <Block at={[0, 0.27, 0]} size={[0.13, 0.42, 0.09]} />
      <Block at={[0, 0.54, 0]} size={[0.09, 0.14, 0.07]} />
      <Column y={0.61} height={0.08} r={0.025} top={0.018} />
      <Column y={0.69} height={0.16} r={0.008} top={0.001} color={accent} />
    </>
  ),
  guggenheim: () => (
    <>
      {[0, 1, 2, 3].map((i) => (
        <Column key={i} y={0.02 + i * 0.038} height={0.03} r={0.058 + i * 0.011} top={0.063 + i * 0.011} sides={32} />
      ))}
      <Column height={0.17} r={0.05} sides={32} color="#8fa6c9" />
      <Block at={[0.13, 0.05, 0]} size={[0.12, 0.1, 0.1]} />
    </>
  ),

  // London
  'cutty-sark': ({ accent }) => (
    <>
      <mesh position={[0, 0.03, 0]} rotation-x={Math.PI / 2} scale={[0.35, 1, 0.5]}>
        <cylinderGeometry args={[0.07, 0.07, 0.26, 4]} />
        <Skin color="#caa15a" />
      </mesh>
      {[-0.08, 0, 0.08].map((z) => (
        <group key={z}>
          <Column height={0.26} r={0.005} z={z} />
          {[0.12, 0.17, 0.22].map((y) => (
            <Block key={y} at={[0, y, z]} size={[0.14 - y * 0.35, 0.006, 0.006]} />
          ))}
        </group>
      ))}
      <Beam from={[0, 0.06, 0.13]} to={[0, 0.1, 0.2]} r={0.004} color={accent} />
    </>
  ),
  'tower-bridge': () => (
    <>
      {both.map((end) => (
        <group key={end}>
          {both.map((side) => (
            <group key={side}>
              <Block at={[side * 0.042, 0.12, end * 0.075]} size={[0.03, 0.24, 0.045]} />
              <Column y={0.24} height={0.05} r={0.02} top={0.001} sides={4} x={side * 0.042} z={end * 0.075} color="#7fa3d8" />
              <Beam from={[side * 0.042, 0.19, end * 0.09]} to={[side * 0.042, 0.05, end * 0.25]} r={0.006} color="#5aa0f0" />
            </group>
          ))}
          <Block at={[0, 0.2, end * 0.075]} size={[0.07, 0.07, 0.04]} />
          <Column y={0.235} height={0.08} r={0.035} top={0.001} sides={4} z={end * 0.075} color="#7fa3d8" />
        </group>
      ))}
      {both.map((side) => (
        <Block key={side} at={[side * 0.035, 0.18, 0]} size={[0.012, 0.018, 0.12]} color="#5aa0f0" />
      ))}
    </>
  ),
  'canary-wharf': () => (
    <>
      <Block at={[0, 0.2, 0]} size={[0.09, 0.4, 0.09]} color={GLASS} />
      <Column y={0.4} height={0.06} r={0.064} top={0.001} sides={4} color={STEEL} />
      <Block at={[0.12, 0.165, 0.05]} size={[0.075, 0.33, 0.075]} color={STEEL} />
      <Block at={[0.12, 0.165, -0.06]} size={[0.075, 0.33, 0.075]} color={STEEL} />
    </>
  ),
  shard: () => (
    <>
      <Column height={0.5} r={0.08} top={0.012} sides={4} color={GLASS} />
      <Column y={0.5} height={0.07} r={0.01} top={0.001} sides={4} color={GLASS} />
    </>
  ),
  'london-eye': () => (
    <>
      <mesh position={[0, 0.16, 0]} rotation-y={Math.PI / 2}>
        <torusGeometry args={[0.14, 0.006, 8, 48]} />
        <Skin />
      </mesh>
      {Array.from({ length: 8 }, (_, i) => {
        const [c, s] = [Math.cos((i * Math.PI) / 8) * 0.14, Math.sin((i * Math.PI) / 8) * 0.14]
        return <Beam key={i} from={[0, 0.16 + s, c]} to={[0, 0.16 - s, -c]} r={0.0015} />
      })}
      <Beam from={[0, 0.16, 0]} to={[0.09, 0, 0.06]} r={0.006} />
      <Beam from={[0, 0.16, 0]} to={[0.09, 0, -0.06]} r={0.006} />
    </>
  ),
  'big-ben': ({ accent }) => (
    <>
      <Block at={[0, 0.11, 0]} size={[0.045, 0.22, 0.045]} color="#e0c58c" />
      <Block at={[0, 0.245, 0]} size={[0.056, 0.055, 0.056]} color={STONE} />
      <Column y={0.272} height={0.07} r={0.038} top={0.001} sides={4} color="#7fa3d8" />
      <Block at={[0, 0.04, 0.19]} size={[0.08, 0.08, 0.3]} color="#e0c58c" />
      <Block at={[0, 0.11, 0.33]} size={[0.06, 0.22, 0.06]} color="#e0c58c" />
      <Column y={0.342} height={0.02} r={0.004} color={accent} />
    </>
  ),
  'buckingham-palace': ({ accent }) => (
    <>
      <Block at={[0, 0.04, 0]} size={[0.08, 0.08, 0.32]} />
      {[-0.14, 0, 0.14].map((z) => (
        <Block key={z} at={[0, 0.05, z]} size={[0.095, 0.1, 0.045]} />
      ))}
      <Column y={0.1} height={0.06} r={0.002} />
      <Block at={[0, 0.15, 0.014]} size={[0.002, 0.018, 0.028]} color={accent} />
    </>
  ),

  // Tokyo
  'government-building': () => (
    <>
      <Block at={[0, 0.13, 0]} size={[0.11, 0.26, 0.2]} color={STEEL} />
      {both.map((side) => (
        <group key={side}>
          <Block at={[0, 0.32, side * 0.065]} size={[0.07, 0.14, 0.055]} color={STEEL} />
          <Block at={[0, 0.41, side * 0.065]} size={[0.05, 0.05, 0.04]} />
        </group>
      ))}
    </>
  ),
  'tokyo-dome': () => (
    <>
      <Column height={0.04} r={0.12} sides={32} color={STEEL} />
      <Ball at={[0, 0.04, 0]} r={0.12} squash={0.45} />
    </>
  ),
  kaminarimon: () => (
    <>
      {[-0.075, -0.035, 0.035, 0.075].map((z) => (
        <Column key={z} height={0.11} r={0.009} z={z} color="#e23c36" />
      ))}
      <Block at={[0, 0.115, 0]} size={[0.06, 0.02, 0.2]} color="#e23c36" />
      <Column y={0.125} height={0.045} r={0.13} top={0.06} sides={4} color="#8fa6c9" />
      <Ball at={[0, 0.065, 0]} r={0.026} squash={1.25} color="#ff5a4d" />
    </>
  ),
  skytree: () => (
    <>
      <Column height={0.62} r={0.045} top={0.018} sides={12} color="#d5e4ff" />
      <Column y={0.5} height={0.035} r={0.026} top={0.038} color={STEEL} />
      <Column y={0.62} height={0.028} r={0.02} top={0.03} color={STEEL} />
      <Column y={0.648} height={0.24} r={0.01} top={0.002} color="#d5e4ff" />
    </>
  ),
  'tokyo-tower': () => (
    <>
      <Column height={0.17} r={0.085} top={0.036} sides={4} color="#ff5a2c" />
      <Block at={[0, 0.18, 0]} size={[0.06, 0.02, 0.06]} />
      <Column y={0.19} height={0.14} r={0.034} top={0.014} sides={4} color="#ff5a2c" />
      <Block at={[0, 0.335, 0]} size={[0.026, 0.012, 0.026]} />
      <Column y={0.34} height={0.07} r={0.011} top={0.005} sides={4} color="#ff5a2c" />
      <Column y={0.41} height={0.06} r={0.004} top={0.001} />
    </>
  ),
  'tokyo-station': () => (
    <>
      <Block at={[0, 0.035, 0]} size={[0.06, 0.07, 0.4]} color="#c9604a" />
      <Block at={[0, 0.074, 0]} size={[0.066, 0.008, 0.41]} />
      {[-0.13, 0.13].map((z) => (
        <group key={z}>
          <Column height={0.1} r={0.042} sides={8} z={z} color="#c9604a" />
          <Ball at={[0, 0.1, z]} r={0.04} color="#7f93b8" />
        </group>
      ))}
    </>
  ),

  // Sydney
  'harbour-bridge': () => (
    <>
      {both.map((side) => (
        <group key={side}>
          <Curve x={side * 0.045} from={-0.3} to={0.3} height={(t) => 0.12 + 0.52 * (1 - (2 * t - 1) ** 2)} r={0.012} color={STEEL} />
          <Curve x={side * 0.045} from={-0.3} to={0.3} height={(t) => 0.3 + 0.42 * (1 - (2 * t - 1) ** 2)} r={0.008} color={STEEL} />
          {[-0.2, -0.13, -0.065, 0, 0.065, 0.13, 0.2].map((z) => (
            <Beam key={z} from={[side * 0.045, 0.33, z]} to={[side * 0.045, 0.12 + 0.52 * (1 - (z / 0.3) ** 2), z]} r={0.003} color={STEEL} />
          ))}
          {both.map((end) => (
            <Block key={end} at={[side * 0.055, 0.24, end * 0.33]} size={[0.035, 0.48, 0.045]} />
          ))}
        </group>
      ))}
    </>
  ),
  'sydney-tower': ({ accent }) => (
    <>
      <Block at={[0, 0.05, 0]} size={[0.12, 0.1, 0.12]} color={STEEL} />
      <Column y={0.1} height={0.27} r={0.009} />
      <Column y={0.35} height={0.05} r={0.022} top={0.042} color={accent} />
      <Column y={0.4} height={0.02} r={0.042} top={0.02} color={accent} />
      <Column y={0.42} height={0.09} r={0.005} top={0.001} />
    </>
  ),
  'cricket-ground': () => (
    <>
      <Column height={0.05} r={0.13} top={0.15} sides={40} />
      <Column y={0.045} height={0.008} r={0.095} sides={40} color="#3f9d63" />
    </>
  ),
  'opera-house': () => (
    <>
      <Block at={[0, 0.015, 0]} size={[0.24, 0.03, 0.34]} color="#d9b9a0" />
      {both.map((side) =>
        [[-0.09, 0.075], [0, 0.095], [0.09, 0.07]].map(([z, r]) => (
          // Each sail is half of an upright half-sphere, open at the front.
          <mesh key={`${side}${z}`} position={[side * 0.055, 0.03, z]} rotation-y={Math.PI} scale={[0.55, 1.5, 1]}>
            <sphereGeometry args={[r, 20, 12, 0, Math.PI, 0, Math.PI / 2]} />
            <Skin color="#ffffff" />
          </mesh>
        )),
      )}
    </>
  ),
}
