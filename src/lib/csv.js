import { CLASS_LEVELS } from './constants'

export const REQUIRED = ['subject', 'class_level', 'topic', 'question', 'correct']
export const QUESTION_TYPES = ['single', 'true_false', 'multiple_select', 'fill_blank', 'numeric', 'matching', 'ordering', 'image_labeling']
export const TEMPLATE = 'subject,class_level,term,topic,topic_summary,learning_objectives,key_points,question_type,question,option_a,option_b,option_c,option_d,match_a,match_b,match_c,match_d,correct,acceptable_answers,numeric_tolerance,passage_text,passage_group,explanation,status,image_url,image_alt\n' +
  'Mathematics,SS1,1,Simple equations,Learn how equations stay balanced,Identify the unknown|Use inverse operations,Keep both sides balanced|Check your answer,single,Solve 2x + 6 = 14,x = 3,x = 4,x = 5,x = 10,,,,,b,,,,,2x = 8 so x = 4,pending,,\n'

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
  if (o.question.length > 2000) return 'question must be 2,000 characters or fewer'
  const type = (o.question_type || 'single').toLowerCase()
  if (!QUESTION_TYPES.includes(type)) return `question_type must be one of ${QUESTION_TYPES.join(', ')}`
  const optionKeys = ['option_a', 'option_b', 'option_c', 'option_d'].filter((key) => o[key])
  if (['single', 'multiple_select', 'ordering', 'matching', 'image_labeling'].includes(type) && optionKeys.length < 2) return 'at least option_a and option_b are required'
  if (type === 'true_false' && optionKeys.length && (o.option_a.toLowerCase() !== 'true' || o.option_b.toLowerCase() !== 'false')) return 'true_false options must be True and False (or leave them empty)'
  if (type === 'single' && !['a', 'b', 'c', 'd'].includes(o.correct.toLowerCase())) return 'correct must be A, B, C or D'
  if (type === 'true_false' && !['a', 'b', 'true', 'false'].includes(o.correct.toLowerCase())) return 'correct must be A/B or True/False'
  if (type === 'multiple_select' && o.correct.split(/[|,]/).filter(Boolean).length < 2) return 'multiple_select correct must contain at least two option IDs separated by |'
  if (type === 'ordering' && o.correct.split(/[|,]/).filter(Boolean).length !== optionKeys.length) return 'ordering correct must list every option ID in order, separated by |'
  if (['matching', 'image_labeling'].includes(type) && optionKeys.some((_, i) => !o['match_' + String.fromCharCode(97 + i)])) return type + ' requires a match value for every option'
  if (type === 'image_labeling' && !o.image_url) return 'image_labeling requires image_url'
  if (['fill_blank', 'numeric'].includes(type) && !o.correct) return 'correct answer is empty'
  if (type === 'numeric' && (!Number.isFinite(Number(o.correct)) || (o.numeric_tolerance && (!Number.isFinite(Number(o.numeric_tolerance)) || Number(o.numeric_tolerance) < 0)))) return 'numeric answer or tolerance is invalid'
  if (o.status && !['draft', 'pending', 'published'].includes(o.status.toLowerCase())) return 'status must be draft, pending or published'
  if (o.image_url && !/^https:\/\//i.test(o.image_url)) return 'image_url must be a secure https link'
  if (o.image_url && !o.image_alt) return 'image_alt is required when image_url is present'
}
