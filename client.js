// DSH browser module. Keep the native tree mounted so ongoing jobs and drafts survive.
window.__ModuleLoader__.load({
  id: 'dsh-yumechat',
  factory: () => ({
    inject: [],
    apply(ctx) {
      ctx.effect(() => {
        const mount = document.createElement('div')
        mount.id='yumechat-workspace'
        const frame=document.createElement('iframe')
        frame.setAttribute('title','YumeChat')
        frame.src=new URL('/yumechat/index.html', location.href).href
        const desktop=location.protocol==='dsh-app:'
        const key='yumechat/agent'
        const back=document.createElement('button')
        back.type='button'
        back.id='yumechat-return'
        back.title='返回 YumeChat  ·  Ctrl + Alt + Y'
        back.textContent='←  返回 YumeChat'
        const escape=document.createElement('button')
        escape.type='button'
        escape.textContent='进入原生 Agent'
        escape.style.cssText='position:absolute;top:14px;right:24px;padding:10px 18px;border:1px solid #a9c7cc;border-radius:20px;background:#fff;color:#21424f;cursor:pointer'
        const hint=document.createElement('div')
        hint.style.cssText='position:absolute;inset:0;display:grid;place-items:center;font:600 18px system-ui;letter-spacing:2px;color:#39505e'
        hint.textContent='YumeChat · 正在载入工作台'
        mount.style.cssText='position:fixed;z-index:2147483600;inset:0;background:#edf6f6;color:#26424a;isolation:isolate;overflow:hidden;-webkit-app-region:no-drag'
        frame.style.cssText='display:block;position:absolute;inset:0;width:100%;height:100%;border:none;background:transparent;visibility:hidden'
        back.style.cssText='display:none;position:fixed;z-index:2147483601;top:5px;left:50%;transform:translateX(-50%);border:1px solid #80939b66;background:light-dark(#fff,#272a32);color:light-dark(#254552,#def5ff);border-radius:18px;box-shadow:0 2px 9px #14395114;font:600 12px system-ui;padding:5px 14px;cursor:pointer;-webkit-app-region:no-drag'
        const syncTop=()=>{
          if(!desktop)return
          const chrome=Array.from(document.querySelectorAll('header, [class*="titlebar" i], [class*="app-region" i], [class*="windowbar" i]'))
            .map(n=>n.getBoundingClientRect()).find(r=>r.top<2&&r.top>=0&&r.height>=25&&r.height<68&&r.width>innerWidth*.6)
          mount.style.top=(chrome?chrome.bottom:38)+'px'
        }
        let agent=false
        function show(value){
          agent=value
          mount.style.display=value?'none':'block'
          back.style.display=value?'block':'none'
          if(value)frame.blur()
          else {syncTop();frame.focus()}
          frame.contentWindow?.postMessage({type:'yumechat/visible',visible:!value},location.origin)
        }
        const receive=e=>{
          if(e.source!==frame.contentWindow||e.origin!==location.origin)return
          if(e.data?.type===key)show(true)
          if(e.data?.type==='yumechat/ready'){
            hint.remove();escape.remove();frame.style.visibility='visible';syncTop()
          }
        }
        const hotkey=e=>{
          if(e.ctrlKey&&e.altKey&&e.code==='KeyY'){e.preventDefault();show(!agent)}
        }
        window.addEventListener('message',receive)
        window.addEventListener('keydown',hotkey)
        window.addEventListener('resize',syncTop)
        back.onclick=()=>show(false)
        escape.onclick=()=>show(true)
        mount.append(hint,frame,escape)
        document.body.append(mount,back)
        syncTop()
        const delay=setTimeout(()=>{hint.textContent='首次加载时间较长，可先进入原生 Agent。'},25000)
        return ()=>{
          clearTimeout(delay)
          window.removeEventListener('message',receive)
          window.removeEventListener('keydown',hotkey)
          window.removeEventListener('resize',syncTop)
          mount.remove();back.remove()
        }
      },'YumeChat / Agent')
    }
  }),
  meta: () => ({})
})
