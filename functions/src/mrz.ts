/** Fields read from a passport's machine-readable zone (ICAO 9303 TD3: two lines of 44 characters). */
export interface MrzPassport {
  number: string
  surname: string
  givenNames: string
  nationality: string
  /** YYYY-MM-DD */
  birthDate: string
  /** YYYY-MM-DD */
  expiryDate: string
  sex: string
}

const charValue = (c: string) => (c === '<' ? 0 : /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 55)

const checkDigit = (field: string) => String([...field].reduce((sum, c, i) => sum + charValue(c) * [7, 3, 1][i % 3], 0) % 10)

// OCR often reads digits as look-alike letters; only safe in all-digit fields.
const digits = (s: string) => s.replace(/O|Q|D/g, '0').replace(/I|L/g, '1').replace(/Z/g, '2').replace(/S/g, '5').replace(/B/g, '8')

function isoDate(yymmdd: string, century: (yy: number) => number) {
  const yy = Number(yymmdd.slice(0, 2))
  return `${century(yy)}${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`
}

/** Finds the MRZ in OCR'd text; null unless the number, birth date and expiry check digits all pass. */
export function parseMrz(text: string): MrzPassport | null {
  const lines = text
    .toUpperCase()
    .split('\n')
    .map((line) => line.replace(/\s/g, '').replace(/«/g, '<<'))
  for (let i = 0; i < lines.length - 1; i++) {
    const line1 = lines[i]
    if (!line1.startsWith('P') || !line1.includes('<<') || line1.length < 30) continue
    // OCR can add or drop '<' fillers and put stray text between the lines; only the first 28 characters
    // are read and the check digits guard them, so try the next few lines of any plausible length.
    for (const next of lines.slice(i + 1, i + 4)) {
      if (next.length < 28) continue
      const passport = parseLine2(line1, next.slice(0, 44).padEnd(44, '<'))
      if (passport) return passport
    }
  }
  return null
}

function parseLine2(line1: string, line2: string): MrzPassport | null {
  const number = line2.slice(0, 9)
  const birth = digits(line2.slice(13, 19))
  const expiry = digits(line2.slice(21, 27))
  if (
    checkDigit(number) !== digits(line2[9]) ||
    checkDigit(birth) !== digits(line2[19]) ||
    checkDigit(expiry) !== digits(line2[27])
  )
    return null

  const [surname, given = ''] = line1.padEnd(44, '<').slice(5).split('<<')
  const thisYear = new Date().getFullYear() % 100
  return {
    number: number.replace(/</g, ''),
    surname: surname.replace(/</g, ' ').trim(),
    givenNames: given.replace(/</g, ' ').trim(),
    nationality: line2.slice(10, 13).replace(/</g, ''),
    birthDate: isoDate(birth, (yy) => (yy > thisYear ? 19 : 20)),
    expiryDate: isoDate(expiry, () => 20),
    sex: line2[20] === '<' ? '' : line2[20],
  }
}
