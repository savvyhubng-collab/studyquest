import { describe, expect, it } from 'vitest'
import { check, parseCsv, REQUIRED, TEMPLATE } from '../src/lib/csv'
const valid = { subject:'Mathematics',class_level:'SS1',term:'1',topic:'Equations',question:'Solve x + 2 = 5',option_a:'1',option_b:'2',option_c:'3',option_d:'4',correct:'C',status:'pending' }
describe('CSV parsing and validation', () => {
  it('parses quoted commas, escaped quotes and line breaks', () => {
    expect(parseCsv('question,explanation\r\n"One, two","He said ""yes"""\r\n"Line 1\nLine 2",ok')).toEqual([
      ['question','explanation'],['One, two','He said "yes"'],['Line 1\nLine 2','ok'],
    ])
  })
  it('removes a UTF-8 BOM and empty rows', () => {
    expect(parseCsv('\uFEFFa,b\n\n1,2\n')).toEqual([['a','b'],['1','2']])
  })
  it('accepts valid rows and rejects malformed fields', () => {
    expect(check(valid)).toBeUndefined()
    expect(check({ ...valid,class_level:'Primary 6' })).toMatch(/class_level/)
    expect(check({ ...valid,term:'4' })).toMatch(/term/)
    expect(check({ ...valid,correct:'E' })).toMatch(/correct/)
    expect(check({ ...valid,option_b:'',option_c:'',option_d:'' })).toMatch(/at least option_a/)
  })
  it('validates every advanced question type', () => {
    expect(check({ ...valid,question_type:'multiple_select',correct:'a|c' })).toBeUndefined()
    expect(check({ ...valid,question_type:'ordering',correct:'d|c|b|a' })).toBeUndefined()
    expect(check({ ...valid,question_type:'matching',match_a:'1',match_b:'2',match_c:'3',match_d:'4',correct:'ignored' })).toBeUndefined()
    expect(check({ ...valid,question_type:'image_labeling',match_a:'1',match_b:'2',match_c:'3',match_d:'4',image_url:'https://example.com/diagram.png',image_alt:'A labelled diagram',correct:'ignored' })).toBeUndefined()
    expect(check({ ...valid,question_type:'image_labeling',match_a:'1',match_b:'2',match_c:'3',match_d:'4',image_url:'https://example.com/diagram.png',correct:'ignored' })).toMatch(/image_alt/)
    expect(check({ ...valid,question_type:'image_labeling',match_a:'1',match_b:'2',match_c:'3',match_d:'4',correct:'ignored' })).toMatch(/image_url/)
    expect(check({ ...valid,question_type:'numeric',correct:'12.5',numeric_tolerance:'0.1',option_a:'',option_b:'',option_c:'',option_d:'' })).toBeUndefined()
  })
  it('limits educational topic metadata', () => {
    expect(check({ ...valid,topic_summary:'x'.repeat(4001) })).toMatch(/4,000/)
    expect(check({ ...valid,learning_objectives:Array(11).fill('Goal').join('|') })).toMatch(/at most 10/)
  })
  it('keeps the template compatible with required columns', () => {
    const [header, sample]=parseCsv(TEMPLATE)
    expect(REQUIRED.every((column)=>header.includes(column))).toBe(true)
    expect(check(Object.fromEntries(header.map((column, index) => [column, sample[index] || ''])))).toBeUndefined()
  })
})
