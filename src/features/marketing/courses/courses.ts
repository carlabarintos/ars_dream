import berlin from './berlin.json'
import london from './london.json'
import newYork from './new-york.json'
import sydney from './sydney.json'
import tokyo from './tokyo.json'

export const MARATHON_KM = 42.195

/** Share of the scroll spent on the opening and closing views of the whole course. */
const OVERVIEW = 0.08

export const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1)

/** Whether to run the 3D at all: it needs WebGL 2, and visitors who asked for less motion get the flat map. */
export function canFly() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  return Boolean(document.createElement('canvas').getContext('webgl2'))
}

/** How far along the run (0..1) a scroll position (0..1) is. */
export const runAt = (scroll: number) => clamp01((scroll - OVERVIEW) / (1 - 2 * OVERVIEW))
/** 1 = looking at the whole course, 0 = down with the runner. */
export const overviewAt = (scroll: number) => {
  const t = clamp01(Math.max(1 - scroll / OVERVIEW, 1 - (1 - scroll) / OVERVIEW))
  return t * t * (3 - 2 * t)
}

export type CourseId = 'new-york' | 'berlin' | 'london' | 'tokyo' | 'sydney'

export interface Course {
  id: CourseId
  city: string
  accent: string
  /** Evenly spaced along the run: [km east, km north, metres up, metres of ground below if on a bridge]. */
  points: number[][]
  /** [km east, km north] on the same grid. */
  landmarks: Record<string, number[]>
  /** From the organisers' published kilometre points where they have them, otherwise measured on the route. */
  stops: { km: number; name: string; note: string }[]
}

/** An arch over the road, at a point along the run (0..1). */
export interface Gate {
  label: string
  at: number
}

/** The part of the picture left free by the text and the race bar, as fractions of its height. */
export interface Opening {
  center: number
  size: number
}

/** Route data comes from scripts/build-course.mjs. */
export const COURSES: Course[] = [
  {
    id: 'new-york',
    city: 'New York',
    accent: '#ff9440',
    ...newYork,
    stops: [
      { km: 0, name: 'Staten Island', note: 'The start, at the foot of the Verrazzano-Narrows Bridge.' },
      { km: 1.6, name: 'Verrazzano-Narrows Bridge', note: 'The highest point of the course, with the harbour far below.' },
      { km: 3.2, name: 'Brooklyn', note: 'Off the bridge at Fort Hamilton, then straight up Fourth Avenue.' },
      { km: 12.9, name: 'Lafayette Avenue', note: 'All three starting groups finally run together.' },
      { km: 17.7, name: 'Williamsburg', note: 'North along Bedford Avenue.' },
      { km: 21.1, name: 'Pulaski Bridge', note: 'Halfway, on the bridge into Queens.' },
      { km: 24.1, name: 'Queensboro Bridge', note: 'A long climb over the East River to Manhattan.' },
      { km: 26, name: 'First Avenue', note: 'Dead straight, up the East Side.' },
      { km: 32.2, name: 'The Bronx', note: 'A short loop, with a new stretch on Third Avenue since 2026.' },
      { km: 33.8, name: 'Madison Avenue Bridge', note: 'The fifth and last bridge, back to Manhattan.' },
      { km: 35.4, name: 'Harlem', note: 'Down Fifth Avenue and around Marcus Garvey Park.' },
      { km: 38.3, name: 'Central Park', note: 'In at 90th Street, after more than a mile of climbing.' },
      { km: 41.4, name: 'Columbus Circle', note: 'One last turn, back into the park.' },
      { km: 42, name: 'Tavern on the Green', note: 'The finish, beside the park’s famous restaurant.' },
    ],
  },
  {
    id: 'berlin',
    city: 'Berlin',
    accent: '#ffc83d',
    ...berlin,
    stops: [
      { km: 0, name: 'Straße des 17. Juni', note: 'The start, on the wide avenue through the Tiergarten.' },
      { km: 0.6, name: 'Victory Column', note: 'The first landmark, barely 600 metres in.' },
      { km: 6.5, name: 'Chancellery and Reichstag', note: 'Past the seat of the German government.' },
      { km: 11, name: 'Alexanderplatz', note: 'Under the TV Tower, the tallest thing in the city.' },
      { km: 16, name: 'Hermannplatz', note: 'The far south-east corner. The course turns west here.' },
      { km: 23, name: 'Schöneberg Town Hall', note: 'Where Kennedy said “Ich bin ein Berliner.”' },
      { km: 28, name: 'Wilder Eber', note: 'A small square known for one of the biggest parties on the course.' },
      { km: 34, name: 'Kurfürstendamm', note: 'Berlin’s famous shopping boulevard, packed with spectators.' },
      { km: 35, name: 'Memorial Church', note: 'Bombed in the war, and left standing as a reminder.' },
      { km: 38.5, name: 'Potsdamer Platz', note: 'Back in the centre, with under four kilometres to go.' },
      { km: 41, name: 'Unter den Linden', note: 'The last long straight. The gate is in sight.' },
      { km: 41.8, name: 'Brandenburg Gate', note: 'Through the gate, then about 400 metres to the finish.' },
    ],
  },
  {
    id: 'london',
    city: 'London',
    accent: '#ff6a5e',
    ...london,
    stops: [
      { km: 0, name: 'Blackheath', note: 'The start, on the high ground above Greenwich.' },
      { km: 4.5, name: 'Woolwich', note: 'The separate starts merge into one race.' },
      { km: 10.5, name: 'Cutty Sark', note: 'Around the old tea clipper in Greenwich.' },
      { km: 20.1, name: 'Tower Bridge', note: 'Over the Thames, just before halfway.' },
      { km: 22, name: 'Isle of Dogs', note: 'The long loop out east, following the bend of the river.' },
      { km: 29.5, name: 'Canary Wharf', note: 'Between the towers of the financial district.' },
      { km: 36.5, name: 'Tower of London', note: 'Back in the old city, with the river alongside.' },
      { km: 39, name: 'The Embankment', note: 'Along the Thames, with the London Eye across the water.' },
      { km: 40.7, name: 'Big Ben', note: 'A right turn at Parliament, towards the park.' },
      { km: 41.8, name: 'The Mall', note: 'Past Buckingham Palace to the finish.' },
    ],
  },
  {
    id: 'tokyo',
    city: 'Tokyo',
    accent: '#ff86b3',
    ...tokyo,
    stops: [
      { km: 0, name: 'Metropolitan Government Building', note: 'The start, under the twin towers of Shinjuku.' },
      { km: 1.5, name: 'Kabukicho', note: 'Under the railway and past the neon.' },
      { km: 7, name: 'Korakuen', note: 'Past the Tokyo Dome.' },
      { km: 10, name: 'Akihabara', note: 'Through Electric Town, to the first turnaround.' },
      { km: 13, name: 'Nihombashi', note: 'South along Chuo-dori, through the old merchant quarter.' },
      { km: 18, name: 'Asakusa', note: 'By the Kaminarimon gate, with Skytree across the river.' },
      { km: 20, name: 'Kuramae Bridge', note: 'The first of two crossings of the Sumida River.' },
      { km: 23.9, name: 'Tomioka Hachimangu', note: 'Turn around by the shrine and head back north.' },
      { km: 28, name: 'Kuramae Bridge', note: 'Over the Sumida again.' },
      { km: 33, name: 'Ginza', note: 'Down Tokyo’s grandest shopping street.' },
      { km: 36, name: 'Shiba Park', note: 'Tokyo Tower stands just behind the trees.' },
      { km: 37.5, name: 'Tamachi', note: 'The last turnaround. Everything from here is towards the finish.' },
      { km: 41, name: 'Hibiya', note: 'Beside the Imperial Palace grounds.' },
      { km: 42, name: 'Tokyo Station', note: 'The finish, on the avenue between the station and the palace.' },
    ],
  },
  {
    id: 'sydney',
    city: 'Sydney',
    accent: '#5fe3b0',
    ...sydney,
    stops: [
      { km: 0, name: 'Miller Street', note: 'The start in North Sydney, as in the 2000 Olympic marathon.' },
      { km: 1.9, name: 'Harbour Bridge', note: 'Over the water on the famous arch.' },
      { km: 5.5, name: 'Pyrmont', note: 'A loop out west, on the far side of Darling Harbour.' },
      { km: 10, name: 'Barangaroo', note: 'Along the waterfront on Hickson Road.' },
      { km: 11.9, name: 'The Rocks', note: 'Under the bridge, into the oldest part of the city.' },
      { km: 14, name: 'Hyde Park', note: 'At the top of Macquarie Street.' },
      { km: 15.4, name: 'Taylor Square', note: 'Through Darlinghurst, then south.' },
      { km: 23, name: 'Kingsford', note: 'The far end of Anzac Parade. Turn and come back.' },
      { km: 29, name: 'Sydney Cricket Ground', note: 'Along Driver Avenue, right past the stands.' },
      { km: 33.3, name: 'Centennial Park', note: 'A lap of Grand Drive, where the race maps mark “The Wall”.' },
      { km: 36.2, name: 'Taylor Square', note: 'The second time through, on the way home.' },
      { km: 39.2, name: 'Mrs Macquarie’s Chair', note: 'The harbour opens up, bridge and Opera House together.' },
      { km: 42, name: 'Sydney Opera House', note: 'The finish, on the forecourt.' },
    ],
  },
]

/** The course a tour runs on, from its title and location; undefined for races we have no map of. */
export const findCourse = ({ title, location }: { title: string; location: string }) =>
  COURSES.find(({ city }) => `${title} ${location}`.toLowerCase().includes(city.toLowerCase()))

/** The stretch of each course shown behind the account forms, in kilometres, and the landmark on it. */
export const STRETCHES: Record<CourseId, { from: number; to: number; place: string }> = {
  'new-york': { from: 0, to: 4, place: 'Verrazzano-Narrows Bridge' },
  berlin: { from: 38.6, to: 42.1, place: 'Brandenburg Gate' },
  london: { from: 17.6, to: 21.6, place: 'Tower Bridge' },
  tokyo: { from: 33.6, to: 37.2, place: 'Tokyo Tower' },
  sydney: { from: 0.2, to: 4.2, place: 'Harbour Bridge' },
}

export interface Flight {
  course: Course
  /** In kilometres along the course. */
  stretch: { from: number; to: number }
}

const FLIGHT_KM = 3.6

/** The next city to fly over: the race's own, or a random one other than the last for a race we have no map of. */
export function planFlight(own?: Course, previous?: Course): Flight {
  const others = COURSES.filter((c) => c !== previous)
  const course = own ?? others[Math.floor(Math.random() * others.length)]
  // The same city twice in a row carries on somewhere else along the course.
  const from = course === previous ? Math.random() * (MARATHON_KM - FLIGHT_KM) : STRETCHES[course.id].from
  return { course, stretch: { from, to: from + FLIGHT_KM } }
}
