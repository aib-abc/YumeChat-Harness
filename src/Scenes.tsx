import React,{useState} from 'react'
export default function Scenes(){
  const [file,setFile]=useState('slope-letter')
  const [page,read]=useState('')
  return <section className="glass center-col ym-scenes">
    <header className="panel-head">
      <select aria-label="选择漫步场景" value={file} onChange={e=>setFile(e.target.value)}>
        <option value="slope-letter">坂道来信 · 三维漫步</option>
        <option value="sunshower-harbor">晴雨港</option>
        {page&&<option value="local">我的 HTML</option>}
      </select>
      <span className="spacer"/>
      <label className="btn sm">打开单文件 HTML<input hidden type="file" accept=".html,.htm" onChange={async e=>{
        const f=e.target.files?.[0];e.target.value=''
        if(!f)return
        if(f.size>32*1024**2){alert('请选择小于 32 MB 的单文件页面');return}
        read('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; media-src data: blob:; script-src \'unsafe-inline\' blob:; style-src \'unsafe-inline\'; form-action \'none\'">'+await f.text());setFile('local')
      }}/></label>
    </header>
    <iframe key={file} title="HTML 漫步" sandbox="allow-scripts allow-pointer-lock"
      srcDoc={file==='local'?page:undefined} src={file==='local'?undefined:'/yumechat/runtime/scenes/'+file+'.html'}/>
  </section>
}
