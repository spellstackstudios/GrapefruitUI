const $=s=>document.querySelector(s), names=['Claude','Grok','Antigravity','GPT · Codex','Gemini','PowerShell']
const ws=new WebSocket(location.origin.replace('http','ws')+'/'+location.hash.slice(1))
history.replaceState(null,'','/')
const tabs=new Map(), add=$('#add'), input=$('input'), target=$('#target')
let serial=0,current,grid=true
names.forEach(n=>add.add(new Option('＋ '+n)))
add.onchange=()=>{if(add.selectedIndex)create(add.selectedIndex-1);add.selectedIndex=0}
function show(id,multi){
 current=id;grid=multi
 $('#grid').classList.toggle('active',grid)
 for(const t of tabs.values()){
  t.box.hidden=!grid&&id!==t.id
  t.box.classList.toggle('selected',id===t.id)
  t.button.classList.toggle('active',id===t.id)
 }
 target.options[0].text=tabs.get(id)?.button.lastChild.textContent||'Selected'
 requestAnimationFrame(()=>{for(const t of tabs.values())if(!t.box.hidden)t.fit.fit();tabs.get(current)?.term.focus()})
}
$('#grid').onclick=()=>show(current,true)
function create(start){
 const id=++serial,box=document.createElement('article'),button=document.createElement('button')
 button.textContent=names[start]+'  ·  '+id
 box.innerHTML='<section><span></span><button title="Copy selection or visible output">Copy</button><button title="Toggle full view">⛶</button><button title="Close terminal">×</button></section><div class=surface></div>'
 const label=box.querySelector('span')
 label.textContent='●  '+button.textContent
 $('nav').append(button);$('main').append(box)
 const term=new Terminal({fontSize:14,fontFamily:'Consolas, monospace',scrollback:15000,theme:{background:'#16171b',cursor:'#ff917c'}})
 const fit=new FitAddon.FitAddon()
 term.loadAddon(fit);term.open(box.lastChild)
 const send=m=>{if(ws.readyState===1)ws.send(JSON.stringify({id,...m}))}
 const t={id,box,button,term,fit,send,label}
 tabs.set(id,t)
 if(start!==5){
  const meters=[button,label].map(parent=>{const el=document.createElement('div');el.className='meter';parent.prepend(el);return el})
  Object.assign(t,{meters,start,report:{}})
  paint(t)
  term.onWriteParsed(()=>{if(!t.pending)t.pending=setTimeout(()=>{t.pending=null;if(tabs.has(id))readUsage(t)},250)})
 }
 show(id,grid);fit.fit()
 send({start,cols:term.cols,rows:term.rows})
 term.onData(data=>send({data}))
 term.onResize(({cols,rows})=>send({cols,rows}))
 term.onFocus?.(()=>{if(current!==id)show(id,grid)})
 box.addEventListener('pointerdown',()=>{if(current!==id)show(id,grid)})
 button.onclick=()=>show(id,false)
 const [copy,zoom,close]=box.querySelectorAll('button')
 copy.onclick=async()=>{
  const b=term.buffer.active
  await navigator.clipboard.writeText(term.getSelection()||Array.from({length:term.rows},(_,i)=>b.getLine(b.viewportY+i)?.translateToString(true)).join('\n'))
  copy.textContent='Copied';setTimeout(()=>copy.textContent='Copy',1200)
 }
 zoom.onclick=()=>show(id,!grid)
 close.onclick=()=>{
  if(!t.done&&!confirm('End '+button.textContent+' and its running work?'))return
  send({close:true});tabs.delete(id);term.dispose();box.remove();button.remove()
  show(tabs.keys().next().value,grid)
 }
}
ws.onmessage=e=>{
 const m=JSON.parse(e.data)
 if(m.cwd){$('small').textContent=m.cwd;[0,1,2,3].forEach(create);show(1,true);return}
 const t=tabs.get(m.id)
 if(!t)return
 if(m.usage){t.usage=m.usage;paint(t);return} if(m.data)t.term.write(m.data)
 if(m.exit!==undefined){t.done=true;t.label.textContent=t.button.lastChild.textContent+' · exited '+m.exit}
}
ws.onclose=()=>{$('small').textContent='Disconnected · run grapefruit again';input.disabled=true}
window.onresize=()=>show(current,grid)
$('#submit').onclick=()=>{
 const list=[...tabs.values()].filter(t=>!t.done&&(target.selectedIndex||t.id===current))
 if(!input.value||!list.length)return
 if(target.selectedIndex&&!confirm('Send to '+list.map(t=>t.button.lastChild.textContent).join(', ')+'?'))return
 for(const t of list){t.term.paste(input.value);setTimeout(()=>t.send({data:'\r'}),100)}
 input.value='';target.selectedIndex=0
}
input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('#submit').click()}
window.onbeforeunload=e=>{if(ws.readyState===1&&[...tabs.values()].some(t=>!t.done))e.preventDefault()}

function resetTime(s){
 const match=s.match(/(\d{1,2}):(\d{2})\s*(am|pm)?(?:\s+(?:(\d{1,2})\s+([a-z]{3})|([a-z]{3})\s+(\d{1,2})))?/i)
 if(!match)return
 const [,h,m,ap,day,mon,month,date]=match
 const d=new Date()
 if(day||date){
  const n=Date.parse((mon||month)+' '+(day||date)+', '+d.getFullYear())
  if(!Number.isFinite(n))return
  d.setTime(n)
 }
 d.setHours(ap?h%12+(/pm/i.test(ap)?12:0):+h,+m,0,0)
 if(d<Date.now()){if(day||date)d.setFullYear(d.getFullYear()+1);else d.setDate(d.getDate()+1)}
 return +d
}
function readUsage(t){
 const b=t.term.buffer.active
 const rows=Array.from({length:t.term.rows},(_,i)=>b.getLine(b.baseY+i)?.translateToString(true).trim()||'')
 const models=[/((?:Opus|Haiku|Sonnet) [\d.]+)/i,/grok[- \w.]*?\d[\w.-]*/i,/(?:Gemini|Orchestrator|Claude|GPT)[ -]+(?:\(?Neon|Carbon|Helium|Hydrogen|Opus|Sonnet|[\d.]+)[\w. -]{0,12}/i,/\bgpt-[\w.-]+/i,/\bgemini-[\w.-]+/i]
 for(const [i,line] of rows.entries()){
  const footer=i>=rows.length-4
  if(footer||/^[│┃| ]*(?:model\s*:|[✻✳●])/i.test(line)||i<5&&line.includes('·')){
   const model=line.match(models[t.start])?.[0]?.trim()
   if(model&&t.model!==model){t.model=model;t.ctx=''}
  }
  if(!footer&&!/^[│┃| ]*(?:ctx|context|5h|weekly|usage|current|plan|daily|[█░])/i.test(line)&&!line.includes(" · Ctx"))continue
  const c=line.match(/(?:ctx|context(?: window)?)\s*:?\s*(\d+(?:\.\d+)?)%\s*(left|used|remaining)?|(\d+(?:\.\d+)?)%\s+context\s*(left|used|remaining)/i)
  const tokens=line.match(/[\d,.]+[km]?\s*\/\s*[\d,.]+[km]?\s*(?:tokens?|context)/i)
  if(c||tokens){
   const pct=c?Number(c[1]||c[3]):0
   t.ctx=[c?'Ctx '+Math.round(/left|remaining/i.test(c[2]||c[4])?100-pct:pct)+'% used':'',tokens?.[0]].filter(Boolean).join(' · ')
  }
  for(const part of line.split(" · ")){
  const q=part.match(/(5h|5.hour|week(?:ly)?|current session|current week|daily|plan|usage)\b[^%]{0,45}?(\d+(?:\.\d+)?)%\s*(left|used|remaining)/i)
  if(q){
   const name=/week/i.test(q[1])?'Week':/5|session/i.test(q[1])?'5h':q[1]
   const raw=(part+' '+(rows[i+1]||'')).split(/resets?\s*(?:at|in|:)?\s*|@/i)[1]
   const reset=raw?.match(/^\d{10}/)?Number(raw.slice(0,10))*1000:raw&&resetTime(raw)
   t.report[name]={name,left:/used/i.test(q[3])?100-q[2]:+q[2],reset}
  }
 }}
 paint(t)
}
function paint(t){
 const now=Date.now()
 let limits=t.usage?.limits||[]
 if(t.start===2&&t.model){
  const group=/gemini|orchestrator/i.test(t.model)?'Gemini':'Claude/GPT'
  limits=limits.filter(x=>x.group===group)
 }
 const items=[t.model,t.ctx,t.start===3&&limits.length?"Shared":"",...(limits.length?limits:Object.values(t.report)).map(x=>{
  return (x.group&&!t.model?x.group+' ':'')+x.name+' '+quota(x)
 })].filter(Boolean)
 if(!limits.length&&!Object.keys(t.report).length)items.push([' /usage','/usage','Quota —','/status','/stats'][t.start])
 const text=items.join('  ·  ')
 const tip=(t.start===3?'Shared Codex plan · ':'')+'↻ Time until reset'+(t.usage?.stamp?' · Reported '+new Date(t.usage.stamp).toLocaleString():'')
 for(const el of t.meters){el.textContent=text;el.title=text+'\n'+tip}
}
setInterval(()=>{for(const t of tabs.values())if(t.meters&&!t.done)paint(t)},15000)


function quota(x){const now=Date.now()
  const min=Math.ceil((x.reset-now)/60000)
  const timer=min>=1440?Math.floor(min/1440)+'d '+Math.floor(min%1440/60)+'h':(min>=60?Math.floor(min/60)+'h ':'')+min%60+'m'
  return x.reset&&min<=0?'refresh due':(x.raw!=null?x.raw+'%':Math.round(x.left)+'% left')+(x.reset?' ↻ '+timer:'')
}

const dialog=$('dialog')
$('#usage').onclick=()=>{details();dialog.showModal()}
dialog.querySelector('button').onclick=()=>dialog.close()
function details(){
 const list=dialog.querySelector('div')
 list.replaceChildren()
 for(const t of tabs.values()){
  if(!t.meters)continue
  const card=document.createElement('div')
  const title=document.createElement('strong')
  title.textContent=t.button.lastChild.textContent+(t.done?' · exited':'')+'  '+(t.usage?.plan||'')
  card.append(title)
  const lines=[t.model||'Model not reported',t.ctx||'Context not reported']
  const limits=t.usage?.limits?.length?t.usage.limits:Object.values(t.report)
  if(!limits.length)lines.push('Limits not reported · '+['/usage','/usage','agy usage','/status','/stats'][t.start])
  for(const x of limits){
   lines.push([x.group,x.name,quota(x),x.reset?'Reset '+new Date(x.reset).toLocaleString():'Reset unknown'].filter(Boolean).join('  ·  '))
  }
  lines.push(['Claude status line','Grok /usage · shared plan, percentage as displayed','Antigravity · shared model groups','Codex · shared plan, latest local log','Gemini terminal'][t.start]+(t.usage?.stamp?' · '+new Date(t.usage.stamp).toLocaleString():''))
  for(const line of lines){const p=document.createElement('p');p.textContent=line;card.append(p)}
  list.append(card)
 }
}
setInterval(()=>{if(dialog.open)details()},2000)

