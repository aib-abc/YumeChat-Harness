
type Payload={requestId:string, config:any,messages:{role:string;content:string}[]}
const active=new Map<string,AbortController>()
const taps=new Set<(event:any)=>void>()
function abort(id:string){active.get(id)?.abort()}
async function stream({requestId,config,messages}:Payload,write:(text:string)=>void){
  const controller=new AbortController()
  active.set(requestId,controller)
  try{
    const response=await fetch('/yumechat/chat',{
      method:'POST',signal:controller.signal,
      headers:{'content-type':'application/json','x-yumechat':'chat'},
      body:JSON.stringify({provider:config.provider,model:config.model,maxTokens:config.maxTokens,
        messages:messages.map(({role,content})=>({role,content}))})
    })
    if(!response.ok||!response.body){
      const reason=await response.text()
      throw Error(reason && reason.length<120 && !reason.includes('<')?reason:'请检查 Agent 中的模型和登录状态。')
    }
    const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer=''
    while(true){
      const {done,value}=await reader.read()
      if(done)throw Error('模型连接已断开，请重试。')
      const rows=(buffer+value).split('\n')
      buffer=rows.pop()!
      for(const row of rows){
        if(!row)continue
        const event=JSON.parse(row)
        if(event.error)throw Error(event.error)
        if(event.delta)write(event.delta)
        if(event.done)return
      }
    }
  }finally{active.delete(requestId)}
}
export const llm={
  abort,
  onEvent(fn:(event:any)=>void){taps.add(fn);return ()=>taps.delete(fn)},
  async chat(req:Payload){
    const emit=(type:string,data={})=>taps.forEach(fn=>fn({requestId:req.requestId,type,...data}))
    try{
      await stream(req,delta=>emit('delta',{delta}))
      emit('done')
      return {ok:true}
    }catch(error:any){
      const aborted=error.name==='AbortError'
      emit(aborted?'aborted':'error',{message:error.message})
      return {ok:false,aborted}
    }
  }
}
export const group={
  abort,invite:async()=>{},kick:async()=>{},
  async reply({requestId,config,members,history,user}:any){
    let answer=''
    await stream({requestId,config,messages:[
      {role:'system',content:'模拟群聊。只输出 JSON 数组，每项含 speaker（角色 id）和 text（台词）两个字段。每人最多一条。角色资料：'+JSON.stringify(members)},
      {role:'user',content:'上下文：'+JSON.stringify(history)+'\n请回应：'+user}
    ]},delta=>answer+=delta)
    const rows=JSON.parse(answer.slice(answer.indexOf('['),answer.lastIndexOf(']')+1))
    const turns=rows.filter((row:any)=>typeof row?.text==='string'&&row.text.trim()&&members.some((m:any)=>m.id===row.speaker)).slice(0,members.length)
    return {ok:!!turns.length,turns,source:'model'}
  }
}
