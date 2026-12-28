import { describe, expect, it } from 'vitest'
import { parseRange } from '../src/main/range'
import { parseAddress, parseRect, parseReport, parseSettings, parseSiteAction, parseTarget } from '../src/main/validate'

describe('parseAddress', () => {
  it.each([
    ['example.com', 'https://example.com/'],
    ['  http://example.com/a?b=1 ', 'http://example.com/a?b=1'],
    ['localhost:3000', 'https://localhost:3000/'],
    ['HTTPS://Example.com', 'https://example.com/']
  ])('accepts %s', (input, expected) => expect(parseAddress(input)).toBe(expected))

  it.each(['', '   ', 'file:///C:/secret.txt', 'javascript:alert(1)', 'wallcontrol://app/control/index.html', 'not a url', 42, null])(
    'rejects %s',
    (input) => expect(() => parseAddress(input)).toThrow()
  )
})

describe('IPC input', () => {
  it('accepts valid values', () => {
    expect(parseSettings({ loop: true, volume: 0.5, fit: 'cover' })).toEqual({ loop: true, volume: 0.5, fit: 'cover' })
    expect(parseReport({ itemId: 'a', pageCount: 2 })).toEqual({ itemId: 'a', pageCount: 2 })
    expect(parseRect({ x: 0, y: -5, width: 10, height: 10 })).toEqual({ x: 0, y: -5, width: 10, height: 10 })
    expect(parseRect(null)).toBeNull()
  })

  it('rejects everything else', () => {
    for (const bad of [null, [], { volume: NaN }, { volume: '1' }, { fit: 'huge' }, { toString: 1 }, { extra: 1 }]) {
      expect(() => parseSettings(bad)).toThrow()
    }
    for (const bad of [null, {}, { itemId: 'a', pageCount: 0 }, { itemId: 'a', error: 5 }]) expect(() => parseReport(bad)).toThrow()
    for (const bad of [{}, { x: 0, y: 0, width: 0, height: 5 }, { x: Infinity, y: 0, width: 1, height: 1 }]) expect(() => parseRect(bad)).toThrow()
    expect(() => parseTarget('mode')).toThrow()
    expect(() => parseSiteAction('close')).toThrow()
  })
})

describe('parseRange', () => {
  it.each([
    [null, null],
    ['bytes=0-', { start: 0, end: 99 }],
    ['bytes=10-19', { start: 10, end: 19 }],
    ['bytes=90-500', { start: 90, end: 99 }],
    ['bytes=-20', { start: 80, end: 99 }],
    ['bytes=100-', 'invalid'],
    ['bytes=-', null],
    ['bytes=0-1,5-6', null]
  ])('reads %s', (header, expected) => expect(parseRange(header, 100)).toEqual(expected))
})
