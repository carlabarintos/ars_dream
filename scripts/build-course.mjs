// Builds the landing page's 3D courses from lists of waypoints, into src/features/marketing/courses/:
//   <city>.json        the route (with height) and landmark positions
//   <city>.city.json   the streets and buildings around it
//   <city>.ground.png  land, water and parks, as a map laid on the ground
// All from OpenStreetMap (ODbL, credited on the page) and open terrain data.
// Usage: node scripts/build-course.mjs berlin
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

const MARATHON_KM = 42.195
const KM_PER_DEG = 111.32

// `waypoints` are [lat, lon] in running order, joined along streets, or by a straight line when marked
// 'direct' (motorways and bridges no walking route uses). `bridges` are [from km, to km, metres at the
// top], roughly, because terrain data only knows the ground below. `landmarks` are [lat, lon].
const COURSES = {
  berlin: {
    dem: 'eudem25m',
    waypoints: [
      [52.51515, 13.3585], [52.5145, 13.3501], [52.5129, 13.3235], [52.517, 13.3225],
      [52.5256, 13.342], [52.5239, 13.3695], [52.5233, 13.379], [52.5296, 13.4014],
      [52.5226, 13.4149], [52.5186, 13.4278], [52.5106, 13.4165], [52.504, 13.411],
      [52.4991, 13.418], [52.4872, 13.4247], [52.4913, 13.395], [52.4929, 13.387],
      [52.4924, 13.369], [52.4886, 13.35], [52.4842, 13.3446], [52.4718, 13.3285],
      [52.4683, 13.3085], [52.4735, 13.2925], [52.4878, 13.302], [52.4906, 13.313],
      [52.4935, 13.3096], [52.5002, 13.307], [52.5043, 13.335], [52.5019, 13.343],
      [52.498, 13.362], [52.5095, 13.376], [52.5105, 13.39], [52.5168, 13.388],
      [52.51628, 13.3777], [52.5159, 13.3727],
    ],
    landmarks: {
      'victory-column': [52.51454, 13.35012],
      'tv-tower': [52.52082, 13.40945],
      'schoeneberg-town-hall': [52.48497, 13.34437],
      'memorial-church': [52.50495, 13.33505],
      'brandenburg-gate': [52.51627, 13.3777],
    },
  },
  'new-york': {
    dem: 'ned10m',
    waypoints: [
      [40.6015, -74.0622], [40.6066, -74.0447, 'direct'], [40.611, -74.0345, 'direct'],
      [40.61696, -74.02749, 'direct'], [40.61834, -74.03017, 'direct'], [40.6307, -74.0231],
      [40.6551, -74.0036], [40.6705, -73.9885], [40.68438, -73.97835], [40.68669, -73.97936, 'direct'],
      [40.68945, -73.95513, 'direct'], [40.69897, -73.95702, 'direct'], [40.70745, -73.96455],
      [40.71035, -73.96386], [40.72349, -73.95164], [40.72377, -73.95079, 'direct'],
      [40.73021, -73.95425, 'direct'], [40.73046, -73.9515, 'direct'], [40.74355, -73.95071, 'direct'],
      [40.74711, -73.94245, 'direct'], [40.75053, -73.94065, 'direct'], [40.7606, -73.9643, 'direct'],
      [40.75962, -73.96196, 'direct'], [40.78325, -73.94472, 'direct'], [40.80184, -73.93139, 'direct'],
      [40.8046, -73.9286, 'direct'], [40.80718, -73.92424, 'direct'], [40.80816, -73.92654, 'direct'],
      [40.81198, -73.9237, 'direct'], [40.8127, -73.9254, 'direct'], [40.811, -73.9277, 'direct'],
      [40.8128, -73.9315, 'direct'], [40.81477, -73.9361, 'direct'], [40.80642, -73.94227, 'direct'],
      [40.80574, -73.94276, 'direct'], [40.8064, -73.94434, 'direct'], [40.80389, -73.94618, 'direct'],
      [40.80323, -73.94462, 'direct'], [40.78409, -73.95856, 'direct'], [40.7781, -73.965], [40.7724, -73.969],
      [40.76428, -73.97303], [40.7681, -73.9816, 'direct'], [40.7722, -73.9777],
    ],
    bridges: [[0.3, 2.9, 70], [21.2, 22, 14], [23.3, 25.4, 42]],
    landmarks: {
      'verrazzano-bridge': [40.6066, -74.0447],
      'clock-tower': [40.6855, -73.9777],
      'queensboro-bridge': [40.7556, -73.9525],
      'empire-state': [40.7484, -73.9857],
      'guggenheim': [40.783, -73.959],
    },
  },
  london: {
    dem: 'eudem25m',
    waypoints: [
      [51.47303, 0.01096], [51.47438, 0.02165], [51.47515, 0.03183], [51.47716, 0.04034], [51.47988, 0.05029],
      [51.48212, 0.06059], [51.48783, 0.06326], [51.49392, 0.06134], [51.49231, 0.05149], [51.49115, 0.04129],
      [51.48807, 0.03194], [51.48665, 0.02167], [51.48617, 0.01146], [51.48413, 0.00147], [51.48124, -0.00803],
      [51.48145, -0.01357], [51.48103, -0.0242], [51.48469, -0.03329], [51.48926, -0.04093],
      [51.4941, -0.04505], [51.49947, -0.04448], [51.49778, -0.03737], [51.50383, -0.03603],
      [51.50479, -0.04482], [51.50009, -0.05306], [51.49837, -0.06244], [51.49982, -0.07226],
      [51.50492, -0.07577], [51.50842, -0.07041], [51.50944, -0.06014], [51.50979, -0.04863],
      [51.50916, -0.02986], [51.50928, -0.02831], [51.5061, -0.02712], [51.4999, -0.02602],
      [51.49336, -0.02487], [51.48817, -0.0184], [51.49038, -0.01425], [51.49725, -0.01387],
      [51.50057, -0.01967], [51.50366, -0.02303], [51.50485, -0.01556], [51.50283, -0.01264],
      [51.50719, -0.00778], [51.50894, -0.0165], [51.5102, -0.02619], [51.5125, -0.03534],
      [51.51045, -0.04328], [51.50974, -0.08766], [51.51119, -0.0989], [51.51106, -0.10931],
      [51.50944, -0.11928], [51.50312, -0.12368], [51.50125, -0.13062], [51.50153, -0.14015],
      [51.50302, -0.13773],
    ],
    landmarks: {
      'cutty-sark': [51.4828, -0.0096],
      'tower-bridge': [51.5055, -0.0754],
      'canary-wharf': [51.505, -0.0195],
      'shard': [51.5045, -0.0865],
      'london-eye': [51.5033, -0.1196],
      'big-ben': [51.5007, -0.1246],
      'buckingham-palace': [51.5014, -0.1419],
    },
  },
  tokyo: {
    dem: 'mapzen',
    waypoints: [
      [35.6897, 139.6925], [35.6918, 139.6936], [35.6938, 139.7005], [35.6942, 139.703], [35.6927, 139.7155],
      [35.6921, 139.7352], [35.6991, 139.7419], [35.7022, 139.752], [35.6959, 139.7577], [35.6955, 139.7672],
      [35.7025, 139.7715], [35.707, 139.7726], [35.6965, 139.771], [35.6865, 139.7733], [35.6823, 139.7737],
      [35.6797, 139.78], [35.683, 139.7853], [35.6866, 139.7877], [35.6965, 139.7855], [35.701, 139.7905],
      [35.7085, 139.7958], [35.7108, 139.7966], [35.7085, 139.7958], [35.701, 139.7905], [35.7005, 139.7935],
      [35.7002, 139.7972], [35.696, 139.7985], [35.6865, 139.799], [35.672, 139.7957], [35.6718, 139.7995],
      [35.672, 139.7957], [35.6865, 139.799], [35.696, 139.7985], [35.7002, 139.7972], [35.7005, 139.7935],
      [35.6965, 139.7855], [35.6866, 139.7877], [35.683, 139.7853], [35.6797, 139.78], [35.6823, 139.7737],
      [35.6805, 139.7735], [35.6735, 139.7665], [35.6713, 139.765], [35.6744, 139.7598], [35.666, 139.754],
      [35.656, 139.75], [35.6457, 139.747], [35.656, 139.75], [35.666, 139.754], [35.6744, 139.7598],
      [35.6813, 139.7618],
    ],
    landmarks: {
      'government-building': [35.6896, 139.6917],
      'tokyo-dome': [35.7056, 139.7519],
      'kaminarimon': [35.7111, 139.7964],
      'skytree': [35.7101, 139.8107],
      'tokyo-tower': [35.6586, 139.7454],
      'tokyo-station': [35.6812, 139.7661],
    },
  },
  sydney: {
    dem: 'mapzen',
    waypoints: [
      [-33.8332, 151.208], [-33.8389, 151.207], [-33.8428, 151.2107, 'direct'], [-33.8485, 151.2125, 'direct'],
      [-33.8545, 151.2093, 'direct'], [-33.8666, 151.2031, 'direct'], [-33.8736, 151.2027, 'direct'],
      [-33.8747, 151.2005, 'direct'], [-33.8749, 151.1971, 'direct'], [-33.8662, 151.1919, 'direct'],
      [-33.8641, 151.192], [-33.8637, 151.1928], [-33.8676, 151.194], [-33.8733, 151.1973, 'direct'],
      [-33.8739, 151.1988, 'direct'], [-33.8732, 151.2018, 'direct'], [-33.8687, 151.2035, 'direct'],
      [-33.8579, 151.2027, 'direct'], [-33.8566, 151.2057], [-33.8543, 151.209], [-33.8561, 151.2087],
      [-33.8688, 151.2084], [-33.869, 151.2096], [-33.865, 151.2111, 'direct'], [-33.8657, 151.2123, 'direct'],
      [-33.8768, 151.2122, 'direct'], [-33.8808, 151.2169], [-33.8915, 151.2208, 'direct'],
      [-33.9013, 151.2224, 'direct'], [-33.9009, 151.2156, 'direct'], [-33.9016, 151.2225, 'direct'],
      [-33.9047, 151.2239, 'direct'], [-33.9114, 151.2231], [-33.9225, 151.2269], [-33.9312, 151.237],
      [-33.9225, 151.2271], [-33.9114, 151.2233], [-33.9046, 151.2241], [-33.8868, 151.2192, 'direct'],
      [-33.8875, 151.221, 'direct'], [-33.891, 151.2211, 'direct'], [-33.8915, 151.2235, 'direct'],
      [-33.8956, 151.2238, 'direct'], [-33.8976, 151.2275], [-33.9007, 151.228], [-33.904, 151.2316],
      [-33.9046, 151.2346], [-33.902, 151.2397], [-33.8988, 151.2409], [-33.8955, 151.2383],
      [-33.8942, 151.2354], [-33.8944, 151.2326], [-33.8973, 151.2284], [-33.8957, 151.224],
      [-33.8871, 151.2222, 'direct'], [-33.8866, 151.219, 'direct'], [-33.8807, 151.2169, 'direct'],
      [-33.8768, 151.2122], [-33.8706, 151.2131, 'direct'], [-33.8661, 151.2194], [-33.8601, 151.2225],
      [-33.8682, 151.2169], [-33.8703, 151.213], [-33.8696, 151.212, 'direct'], [-33.8589, 151.2134, 'direct'],
      [-33.8581, 151.2143, 'direct'],
    ],
    bridges: [[1.5, 3.4, 58]],
    landmarks: {
      'harbour-bridge': [-33.8523, 151.2108],
      'sydney-tower': [-33.8704, 151.2088],
      'cricket-ground': [-33.8917, 151.2248],
      'opera-house': [-33.8568, 151.2153],
    },
  },
}

const city = process.argv[2]
const course = COURSES[city]
assert(course, `Unknown city "${city}". Known: ${Object.keys(COURSES).join(', ')}`)

/** Fetches JSON, waiting and retrying: these are shared free services that turn callers away when busy. */
async function getJson(url, options) {
  for (let wait = 4; ; wait *= 2) {
    const res = await fetch(url, options).catch(() => null)
    if (res?.ok) return res.json()
    assert(wait <= 64, `${res?.status} from ${url.slice(0, 80)}`)
    await new Promise((resolve) => setTimeout(resolve, wait * 1000))
  }
}
const overpass = async (query) => {
  const data = `[out:json][timeout:90];${query}`
  const { elements } = await getJson('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'User-Agent': 'course-builder/1.0' },
    body: new URLSearchParams({ data }),
  })
  return elements
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const lengthOf = (pts) => pts.slice(1).reduce((sum, p, i) => sum + dist(pts[i], p), 0)

/** Distance from p to the segment a-b. */
function offLine(p, a, b) {
  const len2 = dist(a, b) ** 2
  const t = len2 && Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len2))
  return dist(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
}

/** Douglas-Peucker. */
function simplify(pts, tolerance) {
  if (pts.length < 3) return pts
  let far = 0
  let max = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = offLine(pts[i], pts[0], pts.at(-1))
    if (d > max) [far, max] = [i, d]
  }
  if (max <= tolerance) return [pts[0], pts.at(-1)]
  return [...simplify(pts.slice(0, far + 1), tolerance).slice(0, -1), ...simplify(pts.slice(far), tolerance)]
}

/** Drops there-and-back detours under 150 m, which come from a waypoint sitting just off the street. */
function cutSpurs(pts) {
  const kept = []
  let run = 0
  pts.forEach((p, n) => {
    if (n) run += dist(pts[n - 1], p)
    let back = -1
    for (let i = kept.length - 1; i >= 0 && run - kept[i].run < 0.15; i--) {
      if (run - kept[i].run > 0.02 && dist(kept[i].p, p) < 0.012) back = i
    }
    if (back >= 0) kept.length = back + 1
    kept.push({ p, run })
  })
  return kept.map(({ p }) => p)
}

function pointAt(pts, km) {
  for (let i = 1; i < pts.length; i++) {
    const d = dist(pts[i - 1], pts[i])
    if (km <= d || i === pts.length - 1) {
      const t = Math.min(km / d, 1)
      return [0, 1].map((k) => pts[i - 1][k] + t * (pts[i][k] - pts[i - 1][k]))
    }
    km -= d
  }
}

// ---- Route ----
// Consecutive waypoints joined the same way form one leg.
const legs = []
course.waypoints.slice(1).forEach((to, i) => {
  const direct = to[2] === 'direct'
  if (legs.at(-1)?.direct === direct) legs.at(-1).stops.push(to)
  else legs.push({ direct, stops: [course.waypoints[i], to] })
})
const traced = await Promise.all(
  legs.map(async ({ direct, stops }) => {
    const lonLat = stops.map(([lat, lon]) => [lon, lat])
    if (direct) return lonLat
    const path = lonLat.map((p) => p.join(',')).join(';')
    const url = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${path}?overview=full&geometries=geojson&continue_straight=false`
    return (await getJson(url)).routes[0].geometry.coordinates
  }),
)

// Local flat grid in km, x = east, y = north, centred on the course.
const lonLats = traced.flat()
const mid = (k) => (Math.min(...lonLats.map((c) => c[k])) + Math.max(...lonLats.map((c) => c[k]))) / 2
const [lon0, lat0] = [mid(0), mid(1)]
const lonScale = KM_PER_DEG * Math.cos((lat0 * Math.PI) / 180)
const toKm = ([lon, lat]) => [(lon - lon0) * lonScale, (lat - lat0) * KM_PER_DEG]
const toLatLon = ([x, y], digits) => `${(y / KM_PER_DEG + lat0).toFixed(digits)},${(x / lonScale + lon0).toFixed(digits)}`

const raw = lonLats.map(toKm)
const line = simplify(cutSpurs(raw), 0.022)
const length = lengthOf(line)
console.log(`${city}: ${length.toFixed(2)} km smoothed, ${lengthOf(raw).toFixed(2)} km along pavements`)
// The real course lies between the two: smoothing cuts corners, pavements add kinks and crossings.
assert(length * 0.98 < MARATHON_KM && lengthOf(raw) * 1.02 > MARATHON_KM, 'Not marathon length: check the waypoints')
assert(length > MARATHON_KM * 0.93, 'Over 7% short: check the waypoints')

// Evenly spaced points, so the index along the array is the distance run.
const COUNT = 260
const points = Array.from({ length: COUNT }, (_, i) => pointAt(line, (i / (COUNT - 1)) * length))
const kmAt = (i) => (i / (COUNT - 1)) * MARATHON_KM

// ---- Surroundings ----
const near = simplify(line, 0.06).map((p) => toLatLon(p, 5)).join(',')
const MARGIN = 3
const extent = [0, 1].map((k) => Math.max(...line.map((p) => Math.abs(p[k]))) + MARGIN)
const box = `${toLatLon([-extent[0], -extent[1]], 4)},${toLatLon(extent, 4)}`
// One at a time: the map server is shared and turns away callers that ask for several things at once.
const queries = [
  `way[highway~"^(motorway|trunk|primary|secondary|tertiary)$"](around:1500,${near});out tags geom;`,
  `way[building](around:120,${near});out tags geom;`,
  `(way[natural=water](${box});relation[natural=water](${box});way[natural=coastline](${box});` +
    `way[leisure=park](${box});relation[leisure=park](${box}););out geom;`,
]
const surroundings = []
for (const query of queries) surroundings.push(await overpass(query))

// ---- Heights ----
const heights = []
for (let i = 0; i < COUNT; i += 100) {
  const locations = points.slice(i, i + 100).map((p) => toLatLon(p, 6)).join('|')
  const { results } = await getJson(`https://api.opentopodata.org/v1/${course.dem}?locations=${locations}`)
  heights.push(...results.map((r) => r.elevation ?? 0)) // open water has no height
  await new Promise((resolve) => setTimeout(resolve, 1100)) // the API allows one call a second
}
// Terrain data picks up buildings, so take a median over ~1 km, then average.
const around = (list, i, r) => list.slice(Math.max(0, i - r), i + r + 1)
const median = heights.map((_, i) => around(heights, i, 4).sort((a, b) => a - b)[Math.floor(around(heights, i, 4).length / 2)])
const ground = median.map((_, i) => around(median, i, 3).reduce((a, b) => a + b, 0) / around(median, i, 3).length)
const deck = ground.map((h, i) => {
  const bridge = course.bridges?.find(([from, to]) => kmAt(i) > from && kmAt(i) < to)
  if (!bridge) return h
  const t = (kmAt(i) - bridge[0]) / (bridge[1] - bridge[0])
  return Math.max(h, h + (bridge[2] - h) * Math.sin(t * Math.PI))
})
console.log(`height ${Math.min(...deck).toFixed(0)}-${Math.max(...deck).toFixed(0)} m`)

const [roads, buildings, areas] = surroundings
const metres = (n) => Math.round(n * 1000) // whole metres keep the file small
const shape = (geometry) => geometry.map((g) => toKm([g.lon, g.lat]))

/** Footprint as a box turned to its longest wall: [x, y, width, depth, angle in degrees, height], in metres. */
function toBox(el) {
  const pts = shape(el.geometry)
  const walls = pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]])
  const wall = walls.reduce((a, b) => (Math.hypot(...b) > Math.hypot(...a) ? b : a))
  const angle = Math.atan2(wall[1], wall[0])
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const u = pts.map(([x, y]) => x * cos + y * sin)
  const v = pts.map(([x, y]) => y * cos - x * sin)
  const [u0, u1, v0, v1] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)]
  const [cu, cv] = [(u0 + u1) / 2, (v0 + v1) / 2]
  const height = Number.parseFloat(el.tags.height) || (Number.parseFloat(el.tags['building:levels']) || 4) * 3.4
  return [
    metres(cu * cos - cv * sin), metres(cu * sin + cv * cos), metres(u1 - u0), metres(v1 - v0),
    Math.round((angle * 180) / Math.PI), Math.round(Math.min(height, 300)),
  ]
}
// The biggest buildings of each kilometre, so no stretch of the course is left bare.
const PER_KM = 120
const byKm = Array.from({ length: Math.ceil(MARATHON_KM) }, () => [])
for (const b of buildings.map(toBox)) {
  if (b[2] > 250 || b[2] * b[3] < 60) continue // a box is a poor stand-in for a whole station; sheds are noise
  const at = [b[0] / 1000, b[1] / 1000]
  const closest = points.reduce((best, p, i) => (dist(p, at) < dist(points[best], at) ? i : best), 0)
  byKm[Math.min(Math.floor(kmAt(closest)), byKm.length - 1)].push(b)
}
const boxes = byKm.flatMap((list) => list.sort((a, b) => b[2] * b[3] - a[2] * a[3]).slice(0, PER_KM))
console.log(`${roads.length} streets, ${boxes.length} of ${buildings.length} buildings`)

// ---- Ground map ----
const CELL = Math.max(...extent) / 640 // km per pixel
const [cols, rows] = extent.map((e) => Math.round((2 * e) / CELL))
const toCell = ([x, y]) => [(x + extent[0]) / CELL, (extent[1] - y) / CELL]
const LAND = 0, WATER = 1, PARK = 2
const map = new Uint8Array(cols * rows)

/** Fills an area from its outlines, crossing in and out at each edge, so holes come out as holes. */
function fill(rings, value) {
  const crossings = new Map()
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [[ax, ay], [bx, by]] = [ring[i - 1], ring[i]]
      for (let r = Math.max(Math.ceil(Math.min(ay, by) - 0.5), 0); r + 0.5 < Math.max(ay, by) && r < rows; r++) {
        if (!crossings.has(r)) crossings.set(r, [])
        crossings.get(r).push(ax + ((r + 0.5 - ay) / (by - ay)) * (bx - ax))
      }
    }
  }
  for (const [r, xs] of crossings) {
    xs.sort((a, b) => a - b)
    for (let i = 1; i < xs.length; i += 2) {
      const [from, to] = [Math.max(Math.round(xs[i - 1]), 0), Math.min(Math.round(xs[i]), cols)]
      if (to > from) map.fill(value, r * cols + from, r * cols + to)
    }
  }
}

/** The sea is only mapped by its coastline (water on its right), so split the map there and see which side each part is on. */
function fillSea(coasts) {
  const coast = new Uint8Array(cols * rows)
  const cellAt = (x, y) => (x >= 0 && y >= 0 && x < cols && y < rows ? Math.floor(y) * cols + Math.floor(x) : -1)
  const sides = []
  for (const pts of coasts) {
    for (let i = 1; i < pts.length; i++) {
      const [[ax, ay], [bx, by]] = [pts[i - 1], pts[i]]
      const len = Math.hypot(bx - ax, by - ay) || 1
      const [nx, ny] = [-(by - ay) / len, (bx - ax) / len] // rows run south, so this points right of travel
      for (let d = 0; d <= len; d += 0.4) {
        const [x, y] = [ax + ((bx - ax) * d) / len, ay + ((by - ay) * d) / len]
        const at = cellAt(x, y)
        if (at >= 0) coast[at] = 1
        sides.push([cellAt(x + nx * 2, y + ny * 2), 1], [cellAt(x - nx * 2, y - ny * 2), -1])
      }
    }
  }
  const part = new Int32Array(cols * rows)
  let parts = 0
  for (let start = 0; start < part.length; start++) {
    if (part[start] || coast[start]) continue
    parts++
    const queue = [start]
    part[start] = parts
    while (queue.length) {
      const at = queue.pop()
      const x = at % cols
      for (const next of [x > 0 ? at - 1 : -1, x < cols - 1 ? at + 1 : -1, at - cols, at + cols]) {
        if (next >= 0 && next < part.length && !part[next] && !coast[next]) {
          part[next] = parts
          queue.push(next)
        }
      }
    }
  }
  const votes = new Int32Array(parts + 1)
  for (const [at, vote] of sides) if (at >= 0) votes[part[at]] += vote
  for (let i = 0; i < map.length; i++) if (part[i] && votes[part[i]] > 0) map[i] = WATER
}

const ringsOf = (el) => (el.members?.filter((m) => m.geometry) ?? [el]).map((m) => shape(m.geometry).map(toCell))
for (const el of areas.filter((a) => a.tags.leisure === 'park')) fill(ringsOf(el), PARK)
const coasts = areas.filter((a) => a.tags.natural === 'coastline')
if (coasts.length) fillSea(coasts.flatMap(ringsOf))
for (const el of areas.filter((a) => a.tags.natural === 'water')) fill(ringsOf(el), WATER)
console.log(`ground ${cols}x${rows}, ${Math.round((map.filter((v) => v === WATER).length / map.length) * 100)}% water`)

/** A PNG with a three-colour palette. */
function png() {
  const palette = []
  palette[LAND] = [0x0c, 0x2b, 0x5e]
  palette[WATER] = [0x1a, 0x55, 0x9c]
  palette[PARK] = [0x10, 0x46, 0x5c]
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const [size, crc] = [Buffer.alloc(4), Buffer.alloc(4)]
    size.writeUInt32BE(data.length)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([size, body, crc])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(cols, 0)
  header.writeUInt32BE(rows, 4)
  header.set([8, 3], 8)
  const pixels = Buffer.alloc((cols + 1) * rows)
  for (let r = 0; r < rows; r++) pixels.set(map.subarray(r * cols, (r + 1) * cols), r * (cols + 1) + 1)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('PLTE', Buffer.from(palette.flat())),
    chunk('IDAT', deflateSync(pixels, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---- Output ----
const round = (n, d) => Number(n.toFixed(d))
const landmarks = Object.fromEntries(
  Object.entries(course.landmarks).map(([id, [lat, lon]]) => [id, toKm([lon, lat]).map((n) => round(n, 3))]),
)
const dir = new URL('../src/features/marketing/courses/', import.meta.url)
mkdirSync(dir, { recursive: true })
const save = (name, data) => writeFileSync(new URL(name, dir), data)
save(
  `${city}.json`,
  JSON.stringify({
    // [x, y, height], plus the ground below where the course is up on a bridge.
    points: points.map(([x, y], i) => [
      round(x, 3), round(y, 3), round(deck[i], 1), ...(deck[i] > ground[i] + 1 ? [round(ground[i], 1)] : []),
    ]),
    landmarks,
  }) + '\n',
)
save(
  `${city}.city.json`,
  JSON.stringify({
    extent: extent.map((e) => round(e, 3)),
    roads: roads.map((el) => simplify(shape(el.geometry), 0.02).flat().map(metres)),
    buildings: boxes.flat(),
  }) + '\n',
)
save(`${city}.ground.png`, png())
