import { describe, expect, it } from 'vitest'
import { levelFor, levelStart, titleFor, XP_PER_LEVEL } from '../src/auth'
describe('levels', () => {
  it('uses flat 1,000 XP boundaries', () => {
    expect(XP_PER_LEVEL).toBe(1000); expect(levelFor(0)).toBe(1); expect(levelFor(999)).toBe(1); expect(levelFor(1000)).toBe(2); expect(levelFor(9999)).toBe(10)
  })
  it('returns level starts', () => { expect(levelStart(1)).toBe(0); expect(levelStart(4)).toBe(3000) })
  it('caps titles at the highest title', () => { expect(titleFor(1)).toBe('Newcomer'); expect(titleFor(999)).toBe('Professor') })
})