import { beforeEach, describe, expect, it, vi } from 'vitest'
import { animationsEnabled,dailyQuestionGoal,highContrastEnabled,practiceFeedbackEnabled,readAloudEnabled,setAnimationsEnabled,setDailyQuestionGoal,setHighContrastEnabled,setPracticeFeedbackEnabled,setReadAloudEnabled,setTextSize,textSize } from '../src/lib/preferences'
const values=new Map()
beforeEach(() => {
  values.clear()
  globalThis.localStorage={getItem:vi.fn((key)=>values.get(key)??null),setItem:vi.fn((key,value)=>values.set(key,value))}
  globalThis.CustomEvent=class { constructor(type,options){this.type=type;this.detail=options?.detail} }
  globalThis.window={dispatchEvent:vi.fn()}
})
describe('learner preferences', () => {
  it('defaults animations and feedback to enabled', () => { expect(animationsEnabled()).toBe(true);expect(practiceFeedbackEnabled()).toBe(true) })
  it('persists switches and emits events', () => {
    setAnimationsEnabled(false);setPracticeFeedbackEnabled(false)
    expect(animationsEnabled()).toBe(false);expect(practiceFeedbackEnabled()).toBe(false);expect(window.dispatchEvent).toHaveBeenCalledTimes(2)
  })
  it('accepts only supported daily goals', () => {
    expect(dailyQuestionGoal()).toBe(10);setDailyQuestionGoal(20);expect(dailyQuestionGoal()).toBe(20);setDailyQuestionGoal(17);expect(dailyQuestionGoal()).toBe(10)
  })
  it('persists accessibility choices and rejects unsupported text sizes', () => {
    expect(textSize()).toBe('normal'); expect(highContrastEnabled()).toBe(false); expect(readAloudEnabled()).toBe(false)
    setTextSize('extra-large'); setHighContrastEnabled(true); setReadAloudEnabled(true)
    expect(textSize()).toBe('extra-large'); expect(highContrastEnabled()).toBe(true); expect(readAloudEnabled()).toBe(true)
    setTextSize('huge'); expect(textSize()).toBe('normal')
  })
})
