// Run after `npm --prefix functions run build`: node scripts/check-mrz.mjs
// The passport scan only keeps an MRZ whose check digits pass.
import assert from 'node:assert/strict'

const { parseMrz } = await import('../functions/lib/mrz.js')

// ICAO 9303 specimen, with OCR noise around it and spaces inside the lines.
const specimen = 'PASSPORT\nUtopia\nP<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C36UTO7408122F1204159ZE184226B<<<<<10\n'
assert.deepEqual(parseMrz(specimen), {
  number: 'L898902C3',
  surname: 'ERIKSSON',
  givenNames: 'ANNA MARIA',
  nationality: 'UTO',
  birthDate: '1974-08-12',
  expiryDate: '2012-04-15',
  sex: 'F',
})
assert.equal(parseMrz(specimen.replace('L898902C3 ', 'L898902C3').replace('L898902C36', 'L898902C3 6'))?.number, 'L898902C3')
// An O read in place of a 0 in a date still parses.
assert.equal(parseMrz(specimen.replace('7408122', '74O8122'))?.birthDate, '1974-08-12')
// A misread passport number fails its check digit.
assert.equal(parseMrz(specimen.replace('L898902C3', 'L898902C8')), null)
assert.equal(parseMrz('no passport here'), null)

console.log('mrz ok')
