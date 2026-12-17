function P(t){let{id:n,title:e,script:r,status:o,updatedAt:a,targetModel:i}=t;return{id:n,title:e,script:r,status:o,updatedAt:a,targetModel:i,shotCount:t.shots.length,promptCount:t.prompts.length}}function m(t){return t.trim().replace(/<br\s*\/?>/gi,`
`).replace(/^(\*\*|__|`)([\s\S]+)\1$/,"$2").trim()}function g(t){let n=/^(\d+(?:\.\d+)?)\s*(ms|毫秒|秒钟?|s|secs?|seconds?)?$/i.exec(t);if(n)return Number(n[1])/(/^(ms|毫秒)$/i.test(n[2])?1e3:1);let e=/^(\d+)分(?:(\d+(?:\.\d+)?)秒)?$/.exec(t);if(e)return Number(e[1])*60+Number(e[2]||0);let r=/^(?:(\d+):)?(\d{1,2}):([0-5]?\d(?:\.\d+)?)$/.exec(t);return!r||r[1]&&Number(r[2])>=60?null:Number(r[1]||0)*3600+Number(r[2])*60+Number(r[3])}function z(t,n){let e=n.normalize("NFKC").replace(/\s+/g,"").replace(/^(?:约为?|≈|~)/,"").replace(/左右$/,""),r=e.split(/(?:-->|→|[-~–—至])/),o=g(e);if(r.length===2){let i=g(r[0]),l=g(r[1]);if(i==null||l==null||l<=i||i!==0&&!e.includes(":")&&!/时间|时码|起止|time|in\s*\/\s*out/i.test(t))return null;o=l-i}if(o==null)return null;let a=Math.round(o*1e3);return Number.isSafeInteger(a)&&a>0?a:null}function f(t){if(t==null||!Number.isFinite(t)||t<0)return"\u2014";let n=Math.round(t*1e3),e=a=>String(a).padStart(2,"0"),r=Math.floor(n/36e5),o=n%1e3?"."+String(n%1e3).padStart(3,"0").replace(/0+$/,""):"";return(r?e(r)+":":"")+e(Math.floor(n/6e4)%60)+":"+e(Math.floor(n/1e3)%60)+o}function F(t,n,e){let r=m(t.no),o=Object.entries(t.cells).map(([s,u])=>({label:m(s),value:m(u)})).filter(({value:s},u)=>!!s&&!/^[-—–]+$/.test(s)&&!(u===0&&s===r)),a=s=>{let u=o.findIndex(({label:C})=>s.test(C));return u<0?"":o.splice(u,1)[0].value},i=o.find(({label:s})=>/时长|持续|秒数|秒\)?$|时间|时码|起止|duration|^time|^in\s*\/\s*out/i.test(s));i&&o.splice(o.indexOf(i),1);let l=i?z(i.label,i.value):null,p=a(/景别|机位|构图|^镜头$|framing|shot\s*(size|type)|angle/i),y=a(/运镜|镜头运动|摄影机|camera|movement/i),S=a(/台词|对白|对话|旁白|独白|dialog|voice.?over/i),w=a(/声音|音效|音乐|声效|配乐|环境音|音响|audio|sound|sfx|bgm/i),j=a(/归入|归属|第几[段条]|分组|^段落|^条目|group|clip|sequence/i),k=a(/表演|动作|画面|内容|描述|招式|action|visual|description/i);return{no:r||String(n+1),framing:p,camera:y,duration:i?.value||"",action:k,dialogue:S,sound:w,group:j,extras:o,seconds:l==null?null:l/1e3,start:e==null?null:e/1e3,end:e==null||l==null?null:(e+l)/1e3}}function x(t){let n=0,e=0,r=t.shots.map((o,a)=>{let i=F(o,a,e);return i.seconds!=null&&n++,e=i.end==null?null:Math.round(i.end*1e3),i});return{shots:r,totalSeconds:r[r.length-1]?.end??null,durationCount:n}}function h(t,n){let e=n.shots.length,r=n.totalSeconds==null?n.durationCount?n.durationCount+" \u955C\u5DF2\u6807\u65F6\u957F":"":"\u9884\u8BA1 "+f(n.totalSeconds);return[t.targetModel,t.ratio,e?e+" \u4E2A\u955C\u5934":"",r].filter(Boolean).join("   /   ")}function b(t){return t.end==null?"":f(t.start)+" \u2013 "+f(t.end)}function v(t){return[{label:"\u5BF9\u767D",value:t.dialogue},{label:"\u58F0\u97F3",value:t.sound},{label:"\u5206\u7EC4",value:t.group},...t.extras].filter(({value:n})=>!!n)}function c(t){return t.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/[\\`*_\[\]~|#]/g,"\\$&").replace(/\r?\n/g,`  
`)}function M(t){let n=[t.framing,t.camera,t.duration].filter(Boolean).map(c);return["### \u955C\u53F7 "+c(t.no)+(b(t)?" \xB7 "+b(t):""),n.join(" \xB7 "),c(t.action),...v(t).map(({label:e,value:r})=>"**"+c(e)+"**\u3000"+c(r))].filter(Boolean).join(`

`)}function A(t){let n=x(t);return["# "+c(t.title||"\u672A\u547D\u540D\u5206\u955C"),c(h(t,n)),n.shots.length?n.shots.map(M).join(`

---

`):c(t.output||t.script)].filter(Boolean).join(`

`)+`
`}function d(t){return t.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}var $=`
  :root { --ink:#1d2330; --muted:#586473; --rule:#cdd1d7; --accent:#4646a1 }
  * { box-sizing:border-box }
  body { margin:0; color:var(--ink); background:#ececeb; font:15px/1.75 "PingFang SC","Microsoft YaHei",system-ui,sans-serif }
  main { margin:3vw auto; max-width:970px; padding:clamp(20px,5vw,68px); background:#fffefa; overflow-wrap:anywhere }
  header { border-top:3px solid var(--ink); padding:16px 0 24px; break-after:avoid }
  header div,aside,footer { font:600 12px/1.5 ui-monospace,Consolas,monospace; font-variant-numeric:tabular-nums }
  header div,footer { display:flex; justify-content:space-between; color:var(--accent); letter-spacing:.12em }
  h1 { margin:20px 0 10px; font:700 clamp(26px,4vw,40px)/1.32 "Songti SC",SimSun,serif }
  p { margin:0; white-space:pre-wrap }
  header p { font-size:13px; color:var(--muted); font-variant-numeric:tabular-nums }
  article { border-top:1px solid var(--rule); display:grid; grid-template-columns:minmax(146px,21%) minmax(0,1fr); gap:20px; padding:23px 0; break-inside:avoid }
  aside { color:var(--muted); font-weight:400 }
  svg { display:block; width:116px; height:4px; margin-top:12px; color:var(--accent) }
  h2 { font:600 23px/1.18 ui-monospace,Consolas,monospace; margin:0 0 8px; color:var(--accent) }
  h2 small { font-size:11px; vertical-align:middle; letter-spacing:.07em }
  strong { font-size:14px; display:block; margin:0 0 5px; white-space:pre-wrap }
  dl { margin:0; font-size:14px }
  dl div { display:grid; grid-template-columns:5.5em minmax(0,1fr); gap:12px; margin-top:10px }
  dt { color:var(--muted); font-size:.92em }
  dd { margin:0; white-space:pre-wrap }
  .voice dd { color:var(--accent); font-weight:600 }
  footer { border-top:1px solid var(--ink); padding-top:13px; color:var(--muted); margin-top:16px }
  @media screen and (max-width:560px) {
    main { margin:0 }
    article { grid-template-columns:1fr; gap:10px }
    aside { display:flex; align-items:center; justify-content:space-between; gap:10px }
    svg { display:none }
    h2 { margin:0 }
  }
  @page { size:A4; margin:16mm 17mm }
  @media print {
    body,main { margin:0; padding:0; max-width:none; background:white; font-size:10.5pt; line-height:1.58 }
    header { padding:8pt 0 11pt }
    h1 { margin:10pt 0 5pt; font-size:23pt }
    article { padding:10pt 0; grid-template-columns:38mm minmax(0,1fr); gap:5mm }
    article:last-of-type { break-after:avoid }
    aside { font-size:8pt }
    dl,strong { font-size:10pt }
    dl div { margin-top:4pt }
    p,dd { widows:2; orphans:2 }
  }
`;function N(t,n){if(t.start==null||t.seconds==null||!n)return"";let e=(t.start/n*100).toFixed(3),r=(t.seconds/n*100).toFixed(3);return'<svg aria-hidden="true"><rect width="100%" height="4" fill="#e8e9ef"/><rect x="'+e+'%" width="'+r+'%" height="4" fill="currentColor"/></svg>'}function B(t){let n=x(t),e=d(t.title||"\u672A\u547D\u540D\u5206\u955C"),r=n.shots.map(o=>{let a=[o.framing,o.camera,o.duration].filter(Boolean).join("   \xB7   "),i=v(o).map(({label:l,value:p})=>(l==="\u5BF9\u767D"?'<div class="voice">':"<div>")+"<dt>"+d(l)+"</dt><dd>"+d(p)+"</dd></div>").join("");return"<article><aside><h2><small>CUT</small> "+d(o.no)+"</h2>"+b(o)+N(o,n.totalSeconds)+"</aside><section>"+(a?"<strong>"+d(a)+"</strong>":"")+(o.action?"<p>"+d(o.action)+"</p>":"")+(i?"<dl>"+i+"</dl>":"")+"</section></article>"});return['<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`,'<meta name="viewport" content="width=device-width, initial-scale=1">',"<title>"+e+" \xB7 \u5206\u955C\u7A3F</title><style>"+$+"</style></head><body><main>","<header><div><span>YUMECHAT</span><span>STORYBOARD</span></div><h1>"+e+"</h1>","<p>"+d(h(t,n))+"</p></header>",r.length?r.join(`
`):"<p>"+d(t.output||t.script)+"</p>","<footer><span>\u5206\u955C\u7A3F</span><span>YUMECHAT</span></footer></main></body></html>"].join(`
`)}export{P as a,f as b,x as c,M as d,A as e,B as f};
