import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { supabase } from '../lib/supabase'
import { AVATARS, CLASS_LEVELS } from '../lib/constants'
import Avatar from '../components/Avatar'
import { usernameOf } from '../lib/login'
import { getQuizTheme, QUIZ_THEMES, saveQuizTheme } from '../lib/quizThemes'
import { animationsEnabled, dailyQuestionGoal, highContrastEnabled, practiceFeedbackEnabled, readAloudEnabled, setAnimationsEnabled, setDailyQuestionGoal, setHighContrastEnabled, setPracticeFeedbackEnabled, setReadAloudEnabled, setTextSize, textSize } from '../lib/preferences'
import { setSoundMuted, setSoundVolume, soundMuted, soundVolume } from '../lib/sound'

export default function Settings() {
  const { profile, session, stats, refresh } = useAuth()
  const [schools, setSchools] = useState([])
  const [f, setF] = useState(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [rewards,setRewards]=useState(null)
  const [classModal,setClassModal]=useState(null)

  useEffect(() => {
    supabase.from('schools').select('id,name,state').eq('active', true).order('name').then(({ data }) => setSchools(data || []))
  }, [])
  useEffect(()=>{supabase.rpc('my_gamification').then(({data})=>setRewards(data))},[])
  useEffect(() => {
    if (profile) setF({ display_name: profile.display_name, school_id: profile.school_id || '', class_level: profile.class_level, class_category: profile.class_category || 'sciences', avatar: profile.avatar || 'a1', accessory: profile.avatar_accessory || 'none', quiz_theme: getQuizTheme(session?.user?.id).id, animations: animationsEnabled(), feedback: practiceFeedbackEnabled(), daily_goal: dailyQuestionGoal(), sound: !soundMuted(), volume: soundVolume(), text_size: textSize(), high_contrast: highContrastEnabled(), read_aloud: readAloudEnabled() })
  }, [profile, session?.user?.id])

  if (!f) return <p>LoadingÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦</p>
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  function toggleAnimations() {
    const next = !f.animations
    setF({ ...f, animations: next })
    setAnimationsEnabled(next)
  }
  function toggleFeedback() {
    const next = !f.feedback
    setF({ ...f, feedback: next })
    setPracticeFeedbackEnabled(next)
  }
  function toggleSound() {
    const next = !f.sound
    setF({ ...f, sound: next })
    setSoundMuted(!next)
  }
  function changeDailyGoal(e) {
    const next = Number(e.target.value)
    setF({ ...f, daily_goal: next })
    setDailyQuestionGoal(next)
  }
  function changeVolume(e) {
    const next = Number(e.target.value)
    setF({ ...f, volume: next, sound: next > 0 ? true : f.sound })
    setSoundVolume(next)
    if (next > 0 && !f.sound) setSoundMuted(false)
  }
  function changeTextSize(e) {
    const next = e.target.value
    setF({ ...f, text_size: next })
    setTextSize(next)
  }
  function toggleContrast() {
    const next = !f.high_contrast
    setF({ ...f, high_contrast: next })
    setHighContrastEnabled(next)
  }
  function toggleReadAloud() {
    const next = !f.read_aloud
    setF({ ...f, read_aloud: next })
    setReadAloudEnabled(next)
  }
  async function performSave() {
    setBusy(true); setMsg('')
    const oldClass=profile.class_level,changingClass=f.class_level!==oldClass
    const { error } = await supabase.rpc('update_my_profile', {
      p_display_name: f.display_name, p_school_id: f.school_id, p_class_level: f.class_level, p_avatar: f.avatar,
    })
    if(error){
      if(error.message.includes('INSUFFICIENT_POINTS')){const {data}=await supabase.from('user_stats').select('total_xp').eq('user_id',session.user.id).single();setClassModal({type:'insufficient',balance:data?.total_xp??stats?.total_xp??0})}
      else setMsg(error.message)
      setBusy(false);return
    }
    const categoryResult=await supabase.rpc('set_my_class_category',{p_category:f.class_level.startsWith('SS')?f.class_category:null})
    if(categoryResult.error){setMsg(categoryResult.error.message);setBusy(false);return}
    const accessoryResult=await supabase.rpc('set_my_avatar_accessory',{p_accessory:f.accessory})
    if(accessoryResult.error)setMsg(accessoryResult.error.message)
    else setMsg('Saved.')
    saveQuizTheme(session.user.id, f.quiz_theme)
    if(changingClass){
      const {data}=await supabase.from('user_stats').select('total_xp').eq('user_id',session.user.id).single()
      setClassModal({type:'success',from:oldClass,to:f.class_level,balance:data?.total_xp??Math.max(0,(stats?.total_xp||0)-500)})
    }
    await refresh()
    setBusy(false)
  }
  function save(e) {
    e.preventDefault()
    if(f.class_level!==profile.class_level){
      setClassModal({type:'confirm',from:profile.class_level,to:f.class_level,balance:stats?.total_xp||0})
      return
    }
    performSave()
  }

  // Keep the student's current school selectable even if the admin has since hidden it
  const options = schools.some((s) => s.id === profile.school_id) || !profile.school_id
    ? schools : [{ id: profile.school_id, name: profile.schools?.name || 'Your school' }, ...schools]

  return (
    <>
      <h1 className="text-3xl">Settings</h1>
      <form onSubmit={save} className="card mt-4 grid gap-3">
        <b>Choose your avatar</b>
        <div className="avatar-pick">
          {AVATARS.map((id) => (
            <button type="button" key={id} className={f.avatar === id ? 'on' : ''} onClick={() => setF({ ...f, avatar: id })} aria-label={`Avatar ${id}`} aria-pressed={f.avatar === id}>
              <Avatar id={id} name={f.display_name} accessory={f.accessory} size={52} />
            </button>
          ))}
        </div>
        {rewards&&<div className="accessory-pick"><b>Avatar accessory</b>{rewards.unlocks.filter((u)=>u.kind==='accessory').map((item)=><button type="button" key={item.item_id} className={f.accessory===item.item_id?'on':''} onClick={()=>setF({...f,accessory:item.item_id})}>{item.item_id==='none'?'None':item.item_id==='stars'?'★ Star frame':'♛ Crown'}</button>)}</div>}
        <fieldset className="theme-settings">
          <legend>Choose your quiz world</legend>
          <p>Your selected world will appear in practice quizzes, mock exams, and result summaries.</p>
          <div className="theme-pick">
            {QUIZ_THEMES.map((theme) => {const locked=rewards&&!rewards.unlocks.some((u)=>u.kind==='theme'&&u.item_id===theme.id);return <button type="button" key={theme.id} disabled={locked} className={(f.quiz_theme === theme.id ? 'on ' : '')+(locked?'locked':'')} onClick={() => !locked&&setF({ ...f, quiz_theme: theme.id })} aria-pressed={f.quiz_theme === theme.id}><img src={theme.image} alt="" /><span><b>{theme.name}</b><small>{locked?'Locked · earn it from quests or mastery':theme.description}</small></span></button>})}
          </div>
        </fieldset>        <fieldset className="experience-settings">
          <legend>Sound and motion</legend>
          <div className="setting-switch"><span><b>Background animation</b><small>Move scenery and animate XP counters throughout the app.</small></span><button type="button" className={f.animations ? 'switch on' : 'switch'} onClick={toggleAnimations} role="switch" aria-checked={f.animations}><i /></button></div><div className="setting-switch"><span><b>Learning feedback</b><small>Show the correct answer and explanation after each practice question. Turn off for challenge mode.</small></span><button type="button" className={f.feedback ? 'switch on' : 'switch'} onClick={toggleFeedback} role="switch" aria-checked={f.feedback}><i /></button></div><label className="daily-goal-setting"><span><b>Daily question goal</b><small>Choose a realistic target you can complete consistently.</small></span><select className="field" value={f.daily_goal} onChange={changeDailyGoal} aria-label="Daily question goal">{[5, 10, 20, 30].map((goal) => <option key={goal} value={goal}>{goal} questions</option>)}</select></label>
          <div className="setting-switch"><span><b>Quiz sound</b><small>Background music and quiz sound effects.</small></span><button type="button" className={f.sound ? 'switch on' : 'switch'} onClick={toggleSound} role="switch" aria-checked={f.sound}><i /></button></div>
          <label className="volume-setting"><span><b>Volume</b><output>{f.volume}%</output></span><input type="range" min="0" max="100" step="5" value={f.volume} onChange={changeVolume} disabled={!f.sound} aria-label="Quiz sound volume" /></label>
        </fieldset>
        <fieldset className="experience-settings">
          <legend>Accessibility</legend>
          <label className="daily-goal-setting"><span><b>Text size</b><small>Increase text throughout StudyQuest.</small></span><select className="field" value={f.text_size} onChange={changeTextSize} aria-label="Text size"><option value="normal">Normal</option><option value="large">Large</option><option value="extra-large">Extra large</option></select></label>
          <div className="setting-switch"><span><b>High contrast</b><small>Use stronger borders, colours and focus indicators.</small></span><button type="button" className={f.high_contrast ? 'switch on' : 'switch'} onClick={toggleContrast} role="switch" aria-checked={f.high_contrast} aria-label="High contrast"><i /></button></div>
          <div className="setting-switch"><span><b>Read quiz questions automatically</b><small>Uses your device voice to read the passage, question and options. A manual read button remains available.</small></span><button type="button" className={f.read_aloud ? 'switch on' : 'switch'} onClick={toggleReadAloud} role="switch" aria-checked={f.read_aloud} aria-label="Read quiz questions automatically"><i /></button></div>
        </fieldset>
        <label><b>Nickname</b>
          <input className="field" value={f.display_name} maxLength={20} required onChange={set('display_name')} />
        </label>
        <small>Everyone can see your nickname on the leaderboard. Don't use your full name.</small>
        <label><b>School</b>
          <select className="field" required value={f.school_id} onChange={set('school_id')}>
            <option value="">Choose your school</option>
            {options.map((s) => <option key={s.id} value={s.id}>{s.name}{s.state ? `, ${s.state}` : ''}</option>)}
          </select>
        </label>
        <label><b>Class</b>
          <select className="field" value={f.class_level} onChange={set('class_level')}>
            {CLASS_LEVELS.map((c) => <option key={c}>{c}</option>)}
          </select>
          <small className="class-change-note">Changing class costs 500 XP and may reduce your level. Current balance: {(stats?.total_xp || 0).toLocaleString()} XP.</small>
        </label>
        {f.class_level.startsWith('SS') && <label><b>Class category</b><select className="field" value={f.class_category} onChange={set('class_category')}><option value="sciences">Sciences</option><option value="arts">Arts</option><option value="commercial">Commercial</option></select><small>Uncategorised subjects will still be available to every student.</small></label>}
        {msg && <p role="status">{msg}</p>}
        <button className="btn" disabled={busy || !navigator.onLine}>Save changes</button>
      </form>
      <div className="card mt-4">
        <small>Your login</small>
        <div style={{ fontWeight: 800 }}>{usernameOf(session.user.email) || session.user.email}</div>
        {usernameOf(session.user.email) && <small>Forgot your password? Ask your teacher or an admin to reset it.</small>}
      </div>
      <div className="mt-4 grid gap-2">
        {['contributor', 'reviewer', 'admin'].includes(profile?.role) && <Link to="/admin" className="btn btn-ghost no-underline">Question bank</Link>}
        <button className="btn btn-ghost" onClick={() => supabase.auth.signOut()}>Log out</button>
      </div>
      {classModal&&<div className="class-modal-backdrop" role="presentation"><section className="class-change-modal" role="dialog" aria-modal="true" aria-labelledby="class-modal-title">
        {classModal.type==='confirm'&&<><span className="class-modal-icon warning">500</span><h2 id="class-modal-title">Change class?</h2><p>You are changing from <b>{classModal.from}</b> to <b>{classModal.to}</b>. This costs <b>500 XP</b> and can reduce your level.</p><div className="class-cost-breakdown"><span>Current XP <b>{classModal.balance.toLocaleString()}</b></span><span>After change <b>{Math.max(0,classModal.balance-500).toLocaleString()}</b></span></div><div className="class-modal-actions"><button className="btn btn-ghost" disabled={busy} onClick={()=>setClassModal(null)}>Cancel</button><button className="btn" disabled={busy} onClick={()=>{setClassModal(null);performSave()}}>{busy?'Changing…':'Pay 500 XP and change'}</button></div></>}
        {classModal.type==='insufficient'&&<><span className="class-modal-icon danger">!</span><h2 id="class-modal-title">Not enough XP</h2><p>A class change costs <b>500 XP</b>. You currently have <b>{classModal.balance.toLocaleString()} XP</b>, so your class was not changed.</p><button className="btn" onClick={()=>setClassModal(null)}>I understand</button></>}
        {classModal.type==='success'&&<><span className="class-modal-icon success">✓</span><h2 id="class-modal-title">Class changed</h2><p>Your class changed from <b>{classModal.from}</b> to <b>{classModal.to}</b>. <b>500 XP</b> was deducted successfully.</p><div className="class-cost-breakdown"><span>New XP balance <b>{classModal.balance.toLocaleString()}</b></span></div><button className="btn" onClick={()=>setClassModal(null)}>Continue</button></>}
      </section></div>}
    </>
  )
}



