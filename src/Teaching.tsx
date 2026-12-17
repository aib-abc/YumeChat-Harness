import React,{useState,useEffect} from 'react'
import LessonView from '../../src/renderer/src/components/LessonView'

export default function Teaching(){
  const [question,edit]=useState<string|null>(null)
  const [running,busy]=useState(false),[note,show]=useState('')
  const [recent,setRecent]=useState<any[]>([])
  const teach=window.yuki.teach
  useEffect(()=>{void teach.list().then(xs=>setRecent(xs.filter(x=>x.segments.length).sort((a,b)=>b.updatedAt-a.updatedAt)))},[running])
  async function create(){
    if(!question?.trim()||running)return
    busy(true);show('')
    try{
      const draft=await teach.create(question)
      const result=await teach.generate(draft.id)
      show(result.ok?result.project!.segments.map(s=>s.narration).join('\n\n'):result.error||'请检查模型设置')
    }catch{show('无法生成讲解，请重试。')}finally{busy(false)}
  }
  return <>
    <LessonView onCreate={q=>{edit(q);show('')}}/>
    {question!==null&&<div className="ym-scrim"><section className="glass ym-lesson" role="dialog" aria-label="制作讲解">
      <header className="panel-head">分步讲解<span className="spacer"/>
        {!!recent.length&&<select value="" onChange={e=>{
          const s=recent.find(x=>x.id===e.target.value)
          if(s){edit(s.question);show(s.segments.map((p:any)=>p.narration).join('\n\n'))}
        }} disabled={running}><option value="">历史讲解</option>{recent.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select>}
        <button className="btn sm" disabled={running} onClick={()=>edit(null)}>关闭</button>
      </header>
      <textarea aria-label="题目" value={question} rows={4} placeholder="输入题目或想弄懂的一步…" onChange={e=>edit(e.target.value)} disabled={running}/>
      <div>{running?<button className="btn" onClick={()=>void teach.cancel()}>正在讲解 · 停止</button>:
        <button className="btn primary" disabled={!question.trim()} onClick={create}>生成讲解</button>}</div>
      {note&&<article>{note}</article>}
    </section></div>}
  </>
}
