import { CLASS_LEVELS } from './constants'

export const REQUIRED = ['subject', 'class_level', 'topic', 'question', 'option_a', 'option_b', 'option_c', 'option_d', 'correct']
export const TEMPLATE = 'subject,class_level,term,topic,question,option_a,option_b,option_c,option_d,correct,explanation,status,image_url,image_alt\n' +
  'Mathematics,SS1,1,Simple equations,"Solve: $2x + 6 = 14$",$x = 3$,$x = 4$,$x = 5$,$x = 10$,B,"$2x = 8$, so $x = 4$.",pending,,\n'

// Small CSV parser: handles quotes, commas and line breaks inside quotes.
export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '')
  const rows = []; let row = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c
    } else if (c === '"') q = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((x) => x.trim()))
}

// Returns a problem description, or undefined when the row is valid.
export function check(o) {
  if (!o.subject) return 'subject is empty'
  if (!CLASS_LEVELS.includes(o.class_level.toUpperCase())) return `class_level must be one of ${CLASS_LEVELS.join(', ')}`
  if (o.term && !['1', '2', '3'].includes(o.term)) return 'term must be 1, 2 or 3'
  if (!o.topic) return 'topic is empty'
  if (!o.question) return 'question is empty'
  if (!o.option_a || !o.option_b || !o.option_c || !o.option_d) return 'all four options are required'
  if (!['a', 'b', 'c', 'd'].includes(o.correct.toLowerCase())) return 'correct must be A, B, C or D'
  if (o.status && !['draft', 'pending', 'published'].includes(o.status.toLowerCase())) return 'status must be draft, pending or published'
}
