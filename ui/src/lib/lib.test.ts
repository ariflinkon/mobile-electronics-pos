import { expect, test } from 'vitest'
import { inside, read, spaced, valid } from './imei'
import { csv, fromCsv, xlsx } from './sheet'
import { dueDays, split } from './foresee'
import { heard } from './spoken'
import { paisa, taka } from './words'

test('an IMEI is checked, read from a screen and found inside a longer code', () => {
  expect(valid('356938035643809')).toBe(true)
  expect(valid('356938035643808')).toBe(false)
  expect(valid('000000000000000')).toBe(false)
  expect(read('IMEI1: 35693803 564380 9\nIMEI2: 49O154203237518')).toEqual(['356938035643809', '490154203237518'])
  expect(inside('(01)356938035643809')).toBe('356938035643809')
  expect(spaced('356938035643809').replace(/ /g, '')).toBe('356938035643809')
})

test('instalments add up to the contract and keep to the end of short months', () => {
  for (const [total, count] of [[1000000, 3], [1234567, 7], [999999, 12]]) expect(split(total, count).reduce((a, b) => a + b, 0)).toBe(total)
  expect(dueDays('2027-01-31', 3, 'month')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31'])
})

test('money is typed in Bangla or English and written the way it is here', () => {
  expect(paisa('১২,৫০০')).toBe(1250000)
  expect(paisa('12.5')).toBe(1250)
  expect(paisa('abc')).toBeNull()
  expect(taka(12345600)).toBe('৳ ১,২৩,৪৫৬')
})

test('a spoken line gives the name, how many and the price', () => {
  const line = heard('টাইপ সি চার্জার ১০ টা দাম ২৫০ টাকা')
  expect([line.qty, line.price]).toEqual([10, 25000])
  expect(line.name).toContain('চার্জার')
})

test('sheets keep an IMEI as text and never start a formula', async () => {
  expect(fromCsv('model,imei\r\n"Demo, X",356938035643809\r\n')).toEqual([['model', 'imei'], ['Demo, X', '356938035643809']])
  expect(await csv([['=1+1']]).text()).toContain("'=1+1")
  expect(xlsx([['IMEI'], ['356938035643809']]).size).toBeGreaterThan(500)
})
