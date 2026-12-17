// DSH browser module. Keep both UIs mounted so switching never discards a job or a draft.
window.__ModuleLoader__.load({
  id:'dsh-yumechat',
  factory:()=>({
    inject:[],
    apply(ctx){
      ctx.effect(()=>{
        const desktop=location.protocol==='dsh-app:'
        const root=document.documentElement
        const body=document.body
        const style=document.createElement('style')
        style.textContent=`
/* Host-only CSS. The navigation itself lives in a shadow root and reuses app.css. */
body[data-yumechat-theme] {
  --yc-line:color-mix(in srgb,var(--yc-accent) 24%,transparent);
  --yc-fill:linear-gradient(145deg,color-mix(in srgb,var(--yc-accent),white 10%),var(--yc-accent));
}
body[data-yumechat-theme=neon] {
  --yc-ink:#342336;--yc-muted:#735966;--yc-accent:#a53d69;--yc-on:#fff;
  --yc-paper:#fff9f1;--yc-side:#fff0e0;--yc-card:#fffdf9;
  --yc-band:linear-gradient(108deg,#fff3de,#ffe3eb 36%,#eeedff);
}
body[data-yumechat-theme=sakura] {
  --yc-ink:#432734;--yc-muted:#875465;--yc-accent:#ac345c;--yc-on:#fff;
  --yc-paper:#fff7fa;--yc-side:#fde8ef;--yc-card:#fffdfd;
  --yc-band:linear-gradient(100deg,#fdebf3,#ffd6e2 55%,#fff1ed);
}
body[data-yumechat-theme=mint] {
  --yc-ink:#173a34;--yc-muted:#4a6c61;--yc-accent:#116e57;--yc-on:#fff;
  --yc-paper:#f6fef9;--yc-side:#e2f6ed;--yc-card:#fcfffd;
  --yc-band:linear-gradient(113deg,#eafbf5,#cdf1e4 50%,#f7fbdc);
}
body[data-yumechat-theme=violet] {
  --yc-ink:#332948;--yc-muted:#6a6080;--yc-accent:#6849ac;--yc-on:#fff;
  --yc-paper:#faf8ff;--yc-side:#ede8fa;--yc-card:#fefdff;
  --yc-band:linear-gradient(117deg,#f4edff,#e2dafb,#ffe8f3);
}
body[data-yumechat-theme=ember] {
  --yc-ink:#4d301e;--yc-muted:#865a3e;--yc-accent:#a94714;--yc-on:#fff;
  --yc-paper:#fffbf1;--yc-side:#ffeed8;--yc-card:#fffefa;
  --yc-band:linear-gradient(112deg,#ffeedb,#ffdfb8 46%,#fff3c9);
}
body[data-yumechat-theme=greenhouse] {
  --yc-ink:#392f24;--yc-muted:#705440;--yc-accent:#406134;--yc-on:#fffefa;
  --yc-paper:#f8fcfb;--yc-side:#f2ddc4;--yc-card:#fffdf6;
  --yc-fill:linear-gradient(152deg,#66844e,#395d32);
  --yc-band:repeating-linear-gradient(86deg,transparent 0 4px,#83502907 6px,transparent 9px 19px),
    linear-gradient(105deg,#fff7eb,#f2dec5 41%,#f6e4cc 69%,#e5ebd7);
}
body[data-yumechat-theme=yuru] {
  --yc-ink:#462e1e;--yc-muted:#7b543c;--yc-accent:#9b421d;--yc-on:#fff9ee;
  --yc-paper:#fffaf0;--yc-side:#f5e6c8;--yc-card:#fffef7;
  --yc-band:linear-gradient(122deg,#fff1da,#f3e2c2 55%,#d8e7d1);
}
body[data-yumechat-theme=aqua] {
  --yc-ink:#103960;--yc-muted:#42667d;--yc-accent:#066884;--yc-on:#fff;
  --yc-paper:#f1fbff;--yc-side:#d5f2fb;--yc-card:#fbffff;
  --yc-band:radial-gradient(ellipse at 79% 0%,#ffffffb3,transparent 37%),linear-gradient(110deg,#def6ff,#c5ebfb,#b2eaea);
}
body[data-yumechat-theme=letter] {
  --yc-ink:#43291a;--yc-muted:#735340;--yc-accent:#862f28;--yc-on:#fff6dc;
  --yc-paper:#fbefd6;--yc-side:#ead2ae;--yc-card:#fff7e8;
  --yc-band:linear-gradient(#ad753a80,#ad753a80) 0 97%/100% 1px no-repeat,linear-gradient(97deg,#f8e7c4,#ecd2ae,#fae4b4);
}
body[data-yumechat-theme=cyber] {
  --yc-ink:#d8f7ff;--yc-muted:#97bfce;--yc-accent:#7de7fb;--yc-on:#061b28;
  --yc-paper:#0a192a;--yc-side:#0e2435;--yc-card:#132d41;
  --yc-band:repeating-linear-gradient(111deg,#56e5ff0b 0 1px,transparent 1px 22px),linear-gradient(100deg,#102b3c,#071723,#133348);
}

/* The Windows preload samples these two tokens on a hidden, body-level span.
   Let the band's actual gradient show through the native caption. Scope the
   override to the sampler so dialogs, menus and the sidebar keep their fills. */
html[data-windows-titlebar] body[data-yumechat-theme] > span[style*="--dsw-specific-sidebar-fill"][style*="--dsw-alias-label-primary"] {
  --dsw-specific-sidebar-fill:transparent;
  --dsw-alias-label-primary:var(--yc-caption-ink,var(--yc-ink));
}
#yumechat-band,#yumechat-bar,#yumechat-workspace {position:fixed;inset:0;box-sizing:border-box}
#yumechat-band {
  pointer-events:none;z-index:25;height:var(--yc-top);background:var(--yc-band,transparent);
  box-shadow:inset 0 -1px var(--yc-line,transparent)
}
#yumechat-workspace {
  top:var(--yc-top);z-index:1000;background:var(--yc-paper,#edf6f6);
  isolation:isolate;overflow:hidden;-webkit-app-region:no-drag
}
#yumechat-workspace iframe {display:block;position:absolute;inset:0;width:100%;height:100%;border:none;background:transparent;visibility:hidden}
#yumechat-bar {
  left:var(--yc-left);right:var(--yc-right);height:var(--yc-top);pointer-events:none;
  z-index:1001;-webkit-app-region:drag;container:ym-bar / inline-size;user-select:none;
}
#yumechat-bar [hidden]{display:none!important}
#yumechat-actions {
  display:flex;align-items:center;justify-content:center;gap:10px;height:100%;
  color:var(--yc-ink,inherit);font:600 12px/1.3 system-ui,"Microsoft YaHei UI",sans-serif;
  --yc-action-bg:var(--yc-card,light-dark(#fff,#2c2f35));
  --yc-action-edge:var(--yc-line,#89909050);
}
#yumechat-actions :is(button,[role=group]) {
  border-radius:9px;border:1px solid var(--yc-action-edge);
  display:flex;align-items:center;justify-content:center;box-sizing:border-box;
  background:var(--yc-action-bg);height:29px;box-shadow:0 1px 2px #0000000a;
}
#yumechat-actions button {
  -webkit-app-region:no-drag;pointer-events:auto;padding:0 12px;gap:6px;cursor:pointer;
  font:inherit;white-space:nowrap;color:inherit;
}
#yumechat-actions button:focus-visible {outline:2px solid var(--yc-accent,currentColor);outline-offset:1px}
#yumechat-actions [role=group] {padding:2px;gap:2px}
#yumechat-actions [role=group] button {height:23px;box-shadow:none;border:none;background:none;border-radius:6px}
#yumechat-actions button:hover {background:color-mix(in srgb,currentColor 10%,var(--yc-action-bg))}
#yumechat-actions button[aria-pressed=true] {
  background:var(--yc-fill,light-dark(#24313b,#c6d1d9));color:var(--yc-on,light-dark(white,#11181d))
}
@container ym-bar (max-width:365px) {
  #yumechat-actions {gap:5px}
  #yumechat-actions button {padding:0 7px;font-size:11px}
  #yumechat-actions button span {display:none}
}
@container ym-bar (max-width:202px) {
  #yumechat-actions {justify-content:flex-start}
  #yumechat-actions button {padding:0 4px;gap:0}
  #yumechat-actions button[aria-pressed=true],#yumechat-actions b {display:none}
}

/* Change only host design tokens while the user explicitly follows the workspace.
   The native DOM, menu handlers, drafts, permissions and session tree stay intact. */
body[data-yumechat-agent=follow] #root [class*="_frame"] {
  --dsw-alias-bg-base:var(--yc-paper);
  --dsw-alias-bg-layer-1:var(--yc-card);
  --dsw-alias-bg-layer-2:var(--yc-card);
  --dsw-alias-bg-layer-3:var(--yc-card);
  --dsw-alias-bg-module-platform:var(--yc-side);
  --dsw-alias-label-primary:var(--yc-ink);
  --dsw-alias-label-primary-inverted:var(--yc-card);
  --dsw-alias-label-primary-dimmed:var(--yc-ink);
  --dsw-alias-label-secondary:var(--yc-muted);
  --dsw-alias-label-tertiary:var(--yc-muted);
  --dsw-alias-label-caption:var(--yc-muted);
  --dsw-alias-brand-primary:var(--yc-ink);
  --dsw-alias-button-primary-fill:var(--yc-accent);
  --dsw-alias-label-on-color:var(--yc-on);
  --dsw-alias-button-elevated-fill:var(--yc-card);
  --dsw-alias-button-floating-fill:var(--yc-card);
  --dsw-alias-link:var(--yc-accent);
  --dsw-alias-card-fill:var(--yc-card);
  --dsw-alias-border-l1:var(--yc-line);
  --dsw-alias-border-l2:var(--yc-line);
  --dsw-alias-border-l3:var(--yc-line);
  --dsw-alias-border-l4:var(--yc-line);
  --dsw-alias-interactive-bg-hover:color-mix(in srgb,var(--yc-accent) 9%,transparent);
  --dsw-alias-interactive-bg-active:color-mix(in srgb,var(--yc-accent) 16%,transparent);
  --dsw-specific-sidebar-fill:var(--yc-side);
  --dsw-specific-sidebar-nav-item-active:var(--dsw-alias-interactive-bg-active);
  --dsw-specific-input-major:var(--yc-card);
  --dsw-specific-selector:var(--yc-side);
  --dsw-specific-bubble:color-mix(in srgb,var(--yc-card),var(--yc-accent) 11%);
  color:var(--yc-ink);
}
body[data-yumechat-agent=follow] #root [class*="_mainPanel"] [class*="_root"]:has(> [class*="_header"]) {
  background-image:radial-gradient(ellipse at 50% 58%,color-mix(in srgb,var(--yc-accent) 7%,transparent),transparent 75%);
}
body[data-yumechat-agent=follow] #root [class*="_composerHero"] [class*="_card"] {
  background-color:var(--yc-card);border-color:var(--yc-line);
  box-shadow:0 10px 32px color-mix(in srgb,var(--yc-accent) 10%,transparent),0 1px var(--yc-line);
}
body[data-yumechat-agent=follow] #root [class*="_titleGroup"] {color:var(--yc-accent)}
body[data-yumechat-theme=cyber] [data-windows-menu],
body[data-yumechat-theme=cyber] #root [class*="_iconButton"][class*="_toggle"] {color:var(--yc-ink);--dsw-alias-label-secondary:var(--yc-muted)}
/* The menu draws its labels in a separate, native-controlled shadow tree. */
@media (prefers-color-scheme:light) {
  body[data-yumechat-theme=cyber] [data-windows-menu] {filter:brightness(2.3)}
}
@media (prefers-color-scheme:dark) {
  body[data-yumechat-theme]:not([data-yumechat-theme=cyber]) [data-windows-menu] {filter:brightness(.38)}
}
`
        document.head.append(style)
        function element(tag,id){
          const node=document.createElement(tag)
          if(id)node.id=id
          return node
        }
        function button(id,text,title){
          const node=element('button',id)
          node.type='button'
          node.textContent=text
          node.title=title
          node.setAttribute('aria-label',title)
          return node
        }
        const mount=element('div','yumechat-workspace')
        const frame=element('iframe')
        frame.title='YumeChat'
        frame.src=new URL('/yumechat/index.html',location.href).href
        const escape=button('yumechat-start-agent','进入原生 Agent','进入原生 Agent')
        escape.style.cssText='position:absolute;top:14px;right:24px;padding:10px 18px;border:1px solid #a9c7cc;border-radius:20px;background:#fff;color:#21424f;cursor:pointer'
        const hint=element('div')
        hint.style.cssText='position:absolute;inset:0;display:grid;place-items:center;font:600 18px system-ui;letter-spacing:2px;color:#39505e'
        hint.textContent='YumeChat · 正在载入工作台'
        mount.append(hint,frame,escape)

        const band=element('div','yumechat-band')
        const bar=element('div','yumechat-bar')
        const nav=element('div','yumechat-navigation')
        const shadow=nav.attachShadow({mode:'open'})
        const sheet=element('link')
        sheet.rel='stylesheet'
        sheet.href=new URL('app.css',frame.src).href
        shadow.append(sheet)
        const actions=element('div','yumechat-actions')
        const back=button('yumechat-return','← ','返回 YumeChat  ·  Ctrl + Alt + Y')
        const caption=element('b')
        caption.textContent='返回'
        const brand=element('span')
        brand.textContent='YumeChat'
        back.append(caption,brand)
        const skins=element('div')
        skins.setAttribute('role','group')
        skins.setAttribute('aria-label','Agent 外观')
        const follow=button('yumechat-follow','跟随','跟随 YumeChat 当前主题')
        const label=element('span')
        label.textContent='主题'
        follow.append(label)
        const native=button('yumechat-native','原生','使用 Harness 原生外观')
        skins.append(follow,native)
        actions.append(back,skins)
        bar.append(nav,actions)

        let agent=false,skin='follow',theme='greenhouse',ready=false
        const preference='yumechat/agent-skin'
        try{if(localStorage.getItem(preference)==='native')skin='native'}catch{}
        function applySkin(){
          if(agent)body.dataset.yumechatAgent=skin
          else delete body.dataset.yumechatAgent
          if(ready&&(!agent||skin==='follow'))body.dataset.yumechatTheme=theme
          else delete body.dataset.yumechatTheme
          // Harness observes inline body styles for palette changes, not our data attributes.
          // Refresh on theme and Agent changes only, never on animation frames or resize.
          if(desktop&&root.hasAttribute('data-windows-titlebar')){
            const ink=body.dataset.yumechatTheme?getComputedStyle(body).getPropertyValue('--yc-ink').trim():''
            if(ink)body.style.setProperty('--yc-caption-ink',ink)
            else body.style.removeProperty('--yc-caption-ink')
          }
          native.setAttribute('aria-pressed',String(skin==='native'))
          follow.setAttribute('aria-pressed',String(skin==='follow'))
        }
        function choose(value){
          skin=value
          try{localStorage.setItem(preference,value)}catch{}
          applySkin()
        }
        function syncTop(){
          // Harness supplies this height in CSS pixels, including display scaling.
          // Use the actual menu edge, since its labels can have different widths by locale.
          const windows=desktop&&root.hasAttribute('data-windows-titlebar')
          const menu=windows?document.querySelector('[data-windows-menu]')?.getBoundingClientRect():null
          const area=navigator.windowControlsOverlay?.getTitlebarAreaRect?.()
          // The host inserts a new-session control one render after entering drawer mode.
          // Reserve its width immediately so its menu cannot overlap the first tab.
          const left=windows?Math.max(innerWidth<=830?182:146,Math.ceil(menu?.right||0))+8:desktop?88:10
          const controls=area?.width&&innerWidth-area.right
          const right=windows?(controls>=100&&controls<=210?Math.ceil(controls)+8:148):12
          body.style.setProperty('--yc-left',left+'px')
          body.style.setProperty('--yc-right',right+'px')
          body.style.setProperty('--yc-top',windows?'var(--dsh-windows-titlebar-height,40px)':'40px')
        }
        function show(value){
          agent=value
          mount.style.display=value?'none':'block'
          nav.hidden=value
          actions.hidden=!value
          applySkin()
          if(value)frame.blur()
          else {syncTop();frame.focus()}
          frame.contentWindow?.postMessage({type:'yumechat/visible',visible:!value},location.origin)
        }
        function receive(e){
          if(e.source!==frame.contentWindow||e.origin!==location.origin)return
          if(e.data?.type==='yumechat/agent')show(true)
          if(e.data?.type==='yumechat/ready'){
            if(typeof e.data.theme==='string'&&/^[a-z]{3,16}$/.test(e.data.theme))theme=e.data.theme
            if(!ready){
              ready=true
              hint.remove();escape.remove()
              frame.style.visibility='visible'
              syncTop()
            }
            applySkin()
          }
        }
        function hotkey(e){
          if(e.ctrlKey&&e.altKey&&e.code==='KeyY'&&!e.repeat){e.preventDefault();show(!agent)}
        }
        const observer=new ResizeObserver(syncTop)
        const menu=document.querySelector('[data-windows-menu]')
        if(menu)observer.observe(menu)
        observer.observe(root)
        window.addEventListener('message',receive)
        window.addEventListener('keydown',hotkey)
        window.addEventListener('resize',syncTop)
        back.onclick=()=>show(false)
        escape.onclick=()=>show(true)
        native.onclick=()=>choose('native')
        follow.onclick=()=>choose('follow')
        actions.hidden=true
        syncTop()
        body.append(band,bar,mount)
        const delay=setTimeout(()=>{hint.textContent='首次加载时间较长，可先进入原生 Agent。'},25000)
        return ()=>{
          clearTimeout(delay)
          observer.disconnect()
          window.removeEventListener('message',receive)
          window.removeEventListener('keydown',hotkey)
          window.removeEventListener('resize',syncTop)
          delete body.dataset.yumechatAgent
          delete body.dataset.yumechatTheme
          for(const prop of ['--yc-left','--yc-right','--yc-top','--yc-caption-ink'])body.style.removeProperty(prop)
          mount.remove();bar.remove();band.remove();style.remove()
        }
      },'YumeChat / Agent')
    }
  }),
  meta:()=>({})
})
