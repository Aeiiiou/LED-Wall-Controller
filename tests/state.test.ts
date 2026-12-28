import { describe, expect, it } from 'vitest'
import { applyDisplays, black, closeOutput, initialState, openOutput, restore, selectWall } from '../src/main/state'
import type { DisplayInfo } from '../src/shared/types'

const display = (id: number, isPrimary = false): DisplayInfo => ({
  id,
  label: `Display ${id}`,
  bounds: { x: id * 1920, y: 0, width: 1920, height: 1080 },
  scaleFactor: 1,
  isPrimary
})
const laptop = display(0, true)
const wall = display(1)
const projector = display(2)
const ready = applyDisplays(initialState, [laptop, wall])
const live = openOutput(ready)

describe('choosing the wall', () => {
  it('has no wall when only the laptop is connected', () => {
    const state = applyDisplays(initialState, [laptop])
    expect(state.wallId).toBeNull()
    expect(() => openOutput(state)).toThrow()
  })

  it('preselects a single external display without opening the output', () => {
    expect(ready).toMatchObject({ wallId: wall.id, mode: 'closed' })
  })

  it('asks the user when there are several external displays', () => {
    const state = applyDisplays(initialState, [laptop, wall, projector])
    expect(state.wallId).toBeNull()
    expect(selectWall(state, projector.id).wallId).toBe(projector.id)
  })

  it('keeps the chosen wall when another display is added', () => {
    expect(applyDisplays(ready, [laptop, wall, projector]).wallId).toBe(wall.id)
  })

  it('rejects the laptop, unknown displays, and changes while output is open', () => {
    expect(() => selectWall(ready, laptop.id)).toThrow()
    expect(() => selectWall(ready, 99)).toThrow()
    expect(() => selectWall(applyDisplays(live, [laptop, wall, projector]), projector.id)).toThrow()
  })
})

describe('output modes', () => {
  it('goes live, black, restored and closed', () => {
    expect(live.mode).toBe('live')
    expect(black(live).mode).toBe('black')
    expect(restore(black(live)).mode).toBe('live')
    expect(closeOutput(black(live)).mode).toBe('closed')
  })

  it('ignores black and restore while closed, and does not unblack on open', () => {
    expect(black(ready)).toBe(ready)
    expect(restore(ready)).toBe(ready)
    expect(openOutput(black(live)).mode).toBe('black')
  })
})

describe('display changes while live', () => {
  it('closes with a notice when the wall is unplugged', () => {
    const state = applyDisplays(live, [laptop])
    expect(state).toMatchObject({ wallId: null, mode: 'closed' })
    expect(state.notice).toBeTruthy()
  })

  it('does not go live on another display when the wall is unplugged', () => {
    const state = applyDisplays(applyDisplays(live, [laptop, wall, projector]), [laptop, projector])
    expect(state.mode).toBe('closed')
  })

  it('does not reopen when the wall is reconnected', () => {
    expect(applyDisplays(applyDisplays(live, [laptop]), [laptop, wall]).mode).toBe('closed')
  })

  it('closes if the wall becomes the primary display', () => {
    const state = applyDisplays(live, [{ ...laptop, isPrimary: false }, { ...wall, isPrimary: true }])
    expect(state.mode).toBe('closed')
  })

  it('stays live with new bounds when the resolution changes', () => {
    const resized = { ...wall, bounds: { ...wall.bounds, width: 1280, height: 720 } }
    const state = applyDisplays(live, [laptop, resized])
    expect(state.mode).toBe('live')
    expect(state.displays[1]!.bounds.width).toBe(1280)
  })
})
