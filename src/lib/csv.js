import { CLASS_LEVELS } from './constants'

export const REQUIRED = ['subject', 'class_level', 'topic', 'question', 'option_a', 'option_b', 'option_c', 'option_d', 'correct']
export const TEMPLATE = 'subject,class_level,term,topic,topic_summary,learning_objectives,key_points,question,option_a,option_b,option_c,option_d,correct,explanation,status,image_url,image_alt\n' +
  'Mathematics,SS1,1,Simple equations,"A simple equation uses an equals sign to show that two expressions have the same value.","Identify the unknown|Use inverse operations|Check an answer by substitution","Keep both sides balanced|Undo addition with subtraction|Undo multiplication with division","Solve: $2x + 6 = 14$",$x = 3$,$x = 4$,$x = 5$,$x = 10$,B,"$2x = 8$, so $x = 4$.",pending,,\n'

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

const itemCount = (value = '') => value ? value.split('|').filter((x) => x.trim()).length : 0

// Returns a problem description, or undefined when the row is valid.
export function check(o) {
  if (!o.subject) return 'subject is empty'
  if (!CLASS_LEVELS.includes(o.class_level.toUpperCase())) return `class_level must be one of ${CLASS_LEVELS.join(', ')}`
  if (o.term && !['1', '2', '3'].includes(o.term)) return 'term must be 1, 2 or 3'
  if (!o.topic) return 'topic is empty'
  if (o.topic_summary?.length > 4000) return 'topic_summary must be 4,000 characters or fewer'
  if (itemCount(o.learning_objectives) > 10) return 'learning_objectives must contain at most 10 items separated by |'
  if (itemCount(o.key_points) > 10) return 'key_points must contain at most 10 items separated by |'
  if (!o.question) return 'question is empty'
  if (!o.option_a || !o.option_b || !o.option_c || !o.option_d) return 'all four options are required'
  if (!['a', 'b', 'c', 'd'].includes(o.correct.toLowerCase())) return 'correct must be A, B, C or D'
  if (o.status && !['draft', 'pending', 'published'].includes(o.status.toLowerCase())) return 'status must be draft, pending or published'
}
