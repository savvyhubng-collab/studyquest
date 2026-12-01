import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, ClipboardCheck, Target } from 'lucide-react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import RichText from '../components/RichText'
import QImage from '../components/QImage'

export default function Diagnostic() {
  const [assessment,setAssessment]=useState(null),[index,setIndex]=useState(0),[answers,setAnswers]=useState({})
  const [result,setResult]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  useEffect(()=>{ supabase.rpc('start_diagnostic').then(({data,error})=>{ if(error)setError(error.message);else setAssessment(data) }) },[])
  if(error&&!assessment)return <div className="card" role="alert"><h1>Diagnostic unavailable</h1><p>{error}</p><Link className="btn btn-ghost no-underline" to="/">Back to dashboard</Link></div>
  if(!assessment)return <p>Preparing your assessment…</p>
  if(result)return <><header className="diagnostic-head"><CheckCircle2/><div><small>Assessment complete</small><h1>Your starting point</h1><p>Your Learning Path and readiness report now use this baseline.</p></div></header><div className="diagnostic-results mt-4">{result.results.map((row)=><article className="card" key={row.subject_id}><span className={row.strength}><Target/></span><div><b>{row.subject_name}</b><small>{row.strength==='strong'?'Current strength':'Recommended focus'}</small></div><strong>{row.percent}%</strong></article>)}</div><div className="flex flex-wrap gap-2 mt-4"><Link className="btn no-underline" to="/learning-path">View my Learning Path <ArrowRight size={18}/></Link><Link className="btn btn-ghost no-underline" to="/readiness">View readiness</Link></div></>
  const questions=assessment.questions||[],q=questions[index],selected=answers[q.id],last=index===questions.length-1
  async function finish(){setBusy(true);setError('');const payload=questions.map((question)=>({question_id:question.id,selected_id:answers[question.id]}));const {data,error}=await supabase.rpc('submit_diagnostic',{p_run:assessment.run_id,p_answers:payload});setBusy(false);if(error)setError(error.message);else setResult(data)}
  return <div className="diagnostic-page"><header className="diagnostic-head"><ClipboardCheck/><div><small>{assessment.kind==='initial'?'Initial assessment':'90-day reassessment'}</small><h1>Find your starting point</h1><p>This does not award XP. Answer independently so recommendations match what you need.</p></div></header><div className="diagnostic-progress"><span>Question {index+1} of {questions.length}</span><i style={{width:`${((index+1)/questions.length)*100}%`}}/></div><main className="card diagnostic-question"><small>{q.subject_name} · {q.topic_title}</small><h2><RichText text={q.body}/></h2><QImage q={q}/><div className="diagnostic-options">{q.options.map((option)=><button type="button" key={option.id} className={selected===option.id?'selected':''} aria-pressed={selected===option.id} onClick={()=>setAnswers({...answers,[q.id]:option.id})}><RichText text={option.text}/></button>)}</div>{error&&<p role="alert">{error}</p>}<div className="diagnostic-actions">{index>0&&<button className="btn btn-ghost" onClick={()=>setIndex(index-1)}>Previous</button>}{last?<button className="btn" disabled={!selected||busy} onClick={finish}>{busy?'Scoring…':'Finish assessment'}</button>:<button className="btn" disabled={!selected} onClick={()=>setIndex(index+1)}>Next <ArrowRight size={18}/></button>}</div></main></div>
}
