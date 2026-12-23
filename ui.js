const $=s=>document.querySelector(s), names=['Claude','Grok','Antigravity','GPT · Codex','Gemini','PowerShell']
const ws=new WebSocket(location.origin.replace('http','ws')+'/'+location.hash.slice(1))
history.replaceState(null,'','/')
const tabs=new Map(), add=$('#add'), input=$('#prompt-input'), target=$('#target'), mainEl=$('main')
let serial=0,current,grid=true,trueFullscreen=false
const activeJobs=new Map()
function fitVisible(){
 requestAnimationFrame(()=>{
  for(const t of tabs.values())if(!t.box.hidden)try{t.fit.fit()}catch{}
  tabs.get(current)?.term.focus()
 })
}
function setTrueFullscreen(on){
 trueFullscreen=!!on
 document.body.classList.toggle('true-fullscreen',trueFullscreen)
 $('#fullscreen-btn').classList.toggle('active',trueFullscreen)
 if(trueFullscreen&&!document.fullscreenElement){
  document.documentElement.requestFullscreen?.().catch(()=>{})
 }else if(!trueFullscreen&&document.fullscreenElement){
  document.exitFullscreen?.().catch(()=>{})
 }
 fitVisible()
}
document.addEventListener('fullscreenchange',()=>{
 if(!document.fullscreenElement&&trueFullscreen){
  trueFullscreen=false
  document.body.classList.remove('true-fullscreen')
  $('#fullscreen-btn').classList.remove('active')
  fitVisible()
 }
})
$('#fullscreen-btn').onclick=()=>setTrueFullscreen(!trueFullscreen)
$('#fs-exit').onclick=()=>setTrueFullscreen(false)
window.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&trueFullscreen){e.preventDefault();setTrueFullscreen(false)}
 if(e.key==='F11'){e.preventDefault();setTrueFullscreen(!trueFullscreen)}
})
$('#reset-layout').onclick=()=>{
 for(const t of tabs.values()){
  t.box.classList.remove('custom-size')
  t.box.style.width='';t.box.style.height=''
 }
 fitVisible()
}
names.forEach(n=>add.add(new Option('＋ '+n)))
add.onchange=()=>{if(add.selectedIndex)create(add.selectedIndex-1);add.selectedIndex=0}
function show(id,multi){
 current=id;grid=multi
 mainEl.classList.toggle('single',!grid)
 $('#grid').classList.toggle('active',grid)
 for(const t of tabs.values()){
  t.box.hidden=!grid&&id!==t.id
  t.box.classList.toggle('selected',id===t.id)
  t.button.classList.toggle('active',id===t.id)
 }
 target.options[0].text=tabs.get(id)?.button.lastChild.textContent||'Selected'
 renderQueue()
 fitVisible()
}
$('#grid').onclick=()=>show(current,true)
function create(start){
 const id=++serial,box=document.createElement('article'),button=document.createElement('button')
 button.textContent=names[start]+'  ·  '+id
 box.innerHTML='<section><span></span><button title="Read latest reply aloud">🔊</button><button title="Quick snapshot (save PNG to screenshots folder)">📸</button><button title="Download terminal snapshot as PNG">⬇</button><button title="Copy selection or visible output">Copy</button><button title="True fullscreen this window">⛶</button><button title="Close terminal">×</button></section><div class=surface></div><div class=win-resizer title="Drag to resize window"></div>'
 const label=box.querySelector('span')
 label.textContent='●  '+button.textContent
 $('nav').append(button);mainEl.append(box)
 const term=new Terminal({fontSize:14,fontFamily:'Consolas, monospace',scrollback:15000,theme:{background:'#16171b',cursor:'#ff917c'}})
 const fit=new FitAddon.FitAddon()
 term.loadAddon(fit);term.open(box.querySelector('.surface'))
 const send=m=>{if(ws.readyState===1)ws.send(JSON.stringify({id,...m}))}
 const t={id,box,button,term,fit,send,label,lastActivity:0,lastPrompt:'',wasRunning:false,lastReadHash:''}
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
 const [readBtn,quickSnapBtn,dlSnapBtn,copy,zoom,close]=box.querySelectorAll('section button')
 readBtn.onclick=e=>{e.stopPropagation();readTabReply(t)}
 quickSnapBtn.onclick=e=>{e.stopPropagation();quickTerminalSnapshot(t,quickSnapBtn)}
 dlSnapBtn.onclick=e=>{e.stopPropagation();downloadTerminalSnapshot(t,dlSnapBtn)}
 copy.onclick=async()=>{
  const b=term.buffer.active
  await navigator.clipboard.writeText(term.getSelection()||Array.from({length:term.rows},(_,i)=>b.getLine(b.viewportY+i)?.translateToString(true)).join('\n'))
  copy.textContent='Copied';setTimeout(()=>copy.textContent='Copy',1200)
 }
 zoom.onclick=()=>{
  if(!grid&&current===id&&trueFullscreen){setTrueFullscreen(false);show(id,true)}
  else{show(id,false);setTrueFullscreen(true)}
 }
 close.onclick=()=>{
  if(!t.done&&!confirm('End '+button.textContent+' and its running work?'))return
  send({close:true});tabs.delete(id);term.dispose();box.remove();button.remove()
  show(tabs.keys().next().value,grid)
 }
 const resizer=box.querySelector('.win-resizer')
 resizer.addEventListener('pointerdown',e=>{
  if(!grid)return
  e.preventDefault();e.stopPropagation()
  const rect=box.getBoundingClientRect()
  const startX=e.clientX,startY=e.clientY,startW=rect.width,startH=rect.height
  box.classList.add('custom-size')
  box.style.width=startW+'px';box.style.height=startH+'px'
  const onMove=ev=>{
   box.style.width=Math.max(260,startW+(ev.clientX-startX))+'px'
   box.style.height=Math.max(200,startH+(ev.clientY-startY))+'px'
   try{fit.fit()}catch{}
  }
  const onUp=()=>{window.removeEventListener('pointermove',onMove);window.removeEventListener('pointerup',onUp);fitVisible()}
  window.addEventListener('pointermove',onMove)
  window.addEventListener('pointerup',onUp)
 })
 renderQueue()
}
const maistroPending=new Map()
let maistroReq=0
function maistroCall(payload){
 return new Promise(resolve=>{
  if(ws.readyState!==1)return resolve({ok:false,error:'Disconnected from Grapefruit server'})
  const reqId=++maistroReq
  maistroPending.set(reqId,resolve)
  ws.send(JSON.stringify({maistro:{reqId,...payload}}))
 })
}
ws.onmessage=e=>{
 const m=JSON.parse(e.data)
 if(m.models){populateModels(m.models);return}
 if(m.dictate){handleDictate(m.dictate);return}
 if(m.autocorrect){handleAutocorrect(m.autocorrect);return}
 if(m.shotInfo){
  const fn=shotPending.get(m.shotInfo.reqId)
  if(fn){shotPending.delete(m.shotInfo.reqId);fn(m.shotInfo)}
  return
 }
 if(m.shotCapture){
  const fn=shotPending.get(m.shotCapture.reqId)
  if(fn){shotPending.delete(m.shotCapture.reqId);fn(m.shotCapture)}
  return
 }
 if(m.maistro){
  const fn=maistroPending.get(m.maistro.reqId)
  if(fn){maistroPending.delete(m.maistro.reqId);fn(m.maistro)}
  return
 }
 if(m.cwd){$('small').textContent=m.cwd;ws.send(JSON.stringify({listModels:true}));[0,1,2,3].forEach(create);show(1,true);return}
 const t=tabs.get(m.id)
 if(!t)return
 if(m.usage){t.usage=m.usage;paint(t);return}
 if(m.data){
  t.term.write(m.data)
  t.lastActivity=Date.now()
  t.wasRunning=true
 }
 if(m.exit!==undefined){t.done=true;t.label.textContent=t.button.lastChild.textContent+' · exited '+m.exit;renderQueue()}
}
ws.onclose=()=>{$('small').textContent='Disconnected · run grapefruit again';input.disabled=true}
window.onresize=()=>show(current,grid)
$('#submit').onclick=async()=>{
 if(!input.value)return
 if(target.value==='maistro'){
  const cmd=input.value
  input.value='';target.selectedIndex=0
  if(!mDialog.open){await loadMaistro();mDialog.showModal()}
  mOut.textContent='Running: '+cmd+' …'
  const res=await maistroCall({action:'run',text:cmd})
  showMaistroResult(res)
  return
 }
 const list=[...tabs.values()].filter(t=>!t.done&&(target.selectedIndex||t.id===current))
 if(!list.length)return
 if(target.selectedIndex&&!confirm('Send to '+list.map(t=>t.button.lastChild.textContent).join(', ')+'?'))return
 for(const t of list){t.lastPrompt=input.value;t.lastActivity=Date.now();t.wasRunning=true;t.term.paste(input.value);setTimeout(()=>t.send({data:'\r'}),100)}
 input.value='';target.selectedIndex=0;renderQueue()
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

const dialog=$('#usage-dialog')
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


const mDialog=$('#maistro-dialog'), mOut=$('#m-out'), mPlugins=$('#m-plugins'), mWindows=$('#m-windows')
const mPreview=$('#m-preview'), mImgPath=$('#m-img-path'), mSendImg=$('#m-send-img'), mPasteImg=$('#m-paste-img')
let lastCapturePath=''

function showMaistroResult(res){
 mOut.textContent=res.ok?(res.reply||JSON.stringify(res,null,2)):('Error: '+(res.error||'Unknown error'))
 if(res.filename&&res.path){
  lastCapturePath=res.path
  mImgPath.textContent=res.path
  mPreview.src='/maistro-capture/'+encodeURIComponent(res.filename)+'?t='+Date.now()
  mPreview.hidden=false
  mSendImg.disabled=false
  mPasteImg.disabled=false
 }
}

async function loadMaistro(){
 const res=await maistroCall({action:'status'})
 if(!res.ok){mOut.textContent='Error: '+res.error;return}
 mPlugins.replaceChildren()
 for(const p of res.plugins){
  const card=document.createElement('div')
  card.className='m-card'
  const row=document.createElement('div')
  row.className='m-row'
  row.style.justifyContent='space-between'
  const title=document.createElement('strong')
  title.style.fontSize='14px'
  title.textContent=p.name
  const btn=document.createElement('button')
  btn.textContent=p.enabled?'Enabled · Disable':'Disabled · Enable'
  if(p.enabled)btn.className='m-on'
  btn.onclick=async()=>{
   const r=await maistroCall({action:'toggle',key:p.key,value:!p.enabled})
   if(r.ok)loadMaistro()
   else mOut.textContent='Error: '+r.error
  }
  row.append(title,btn)
  const desc=document.createElement('div')
  desc.style.fontSize='12px'
  desc.style.color='#abaeb9'
  desc.textContent=p.description
  card.append(row,desc)
  mPlugins.append(card)
 }
}

async function refreshWindows(){
 mOut.textContent='Listing visible windows…'
 const res=await maistroCall({action:'windows'})
 if(!res.ok){mOut.textContent='Error: '+res.error;return}
 mOut.textContent=`Found ${res.windows.length} visible window(s).`
 mWindows.replaceChildren()
 for(const title of res.windows){
  const row=document.createElement('div')
  row.className='m-win'
  const span=document.createElement('span')
  span.textContent=title
  span.title=title
  row.append(span)
  for(const [label,cmd] of [['Focus','focus'],['Min','minimize'],['Max','maximize'],['Restore','restore']]){
   const b=document.createElement('button')
   b.textContent=label
   b.onclick=async()=>{
    mOut.textContent=`Running ${cmd} ${title}…`
    showMaistroResult(await maistroCall({action:'run',text:`${cmd} ${title}`}))
   }
   row.append(b)
  }
  const use=document.createElement('button')
  use.textContent='Input'
  use.onclick=()=>{$('#m-win-title').value=title;$('#m-x').focus()}
  row.append(use)
  mWindows.append(row)
 }
}

$('#maistro-btn').onclick=async()=>{await loadMaistro();mDialog.showModal()}
$('#m-close').onclick=()=>mDialog.close()
$('#m-refresh').onclick=loadMaistro
$('#m-list-win').onclick=refreshWindows
$('#m-launch').onclick=async()=>{showMaistroResult(await maistroCall({action:'launch'}))}
$('#m-capture').onclick=async()=>{
 mOut.textContent='Capturing primary screen…'
 showMaistroResult(await maistroCall({action:'capture'}))
}
mPasteImg.onclick=()=>{
 const t=tabs.get(current)
 if(!t||t.done||!lastCapturePath)return
 t.term.paste(lastCapturePath)
 mDialog.close()
 t.term.focus()
}
mSendImg.onclick=()=>{
 const t=tabs.get(current)
 if(!t||t.done||!lastCapturePath)return
 t.term.paste(`Inspect this local screenshot: ${lastCapturePath}\nWhat do you see on my screen?`)
 setTimeout(()=>t.send({data:'\r'}),100)
 mDialog.close()
 t.term.focus()
}
$('#m-input-run').onclick=async()=>{
 const title=$('#m-win-title').value.trim(), x=$('#m-x').value.trim(), y=$('#m-y').value.trim(), text=$('#m-text').value
 if(!title||!x||!y){mOut.textContent='Enter exact window title, X, and Y.';return}
 const cmd=text?`Input fill ${title} at ${x} ${y} : ${text}`:`Input click ${title} at ${x} ${y}`
 mOut.textContent='Running: '+cmd+' …'
 showMaistroResult(await maistroCall({action:'run',text:cmd}))
}

const dictateBtn=$('#dictate'), fixBtn=$('#autocorrect'), enhanceBtn=$('#enhance'), modelSel=$('#local-model')
let dictating=false, dictateBase='', fixReq=0

function populateModels(models){
 const saved=localStorage.getItem('gf_local_model')||modelSel.value||'auto'
 modelSel.replaceChildren(new Option('Model: Auto','auto'))
 for(const m of models)modelSel.add(new Option(m.label,m.id))
 modelSel.add(new Option('↻ Refresh models','__refresh__'))
 if([...modelSel.options].some(o=>o.value===saved))modelSel.value=saved
 else modelSel.value='auto'
}
modelSel.onchange=()=>{
 if(modelSel.value==='__refresh__'){
  modelSel.value=localStorage.getItem('gf_local_model')||'auto'
  if(ws.readyState===1)ws.send(JSON.stringify({listModels:true}))
  return
 }
 localStorage.setItem('gf_local_model',modelSel.value)
}

function handleDictate(d){
 if(d.partial){
  input.value=(dictateBase?dictateBase+' ':'')+d.partial
 }
 if(d.final){
  input.value=(dictateBase?dictateBase+' ':'')+d.final
  dictateBase=input.value
  input.focus()
 }
 if(d.error){
  dictateBtn.title='Dictation error: '+d.error
  input.placeholder='Dictation error: '+d.error
 }
 if(d.done){
  dictating=false
  activeJobs.delete('dictate')
  dictateBtn.textContent='🎤 Dictate'
  dictateBtn.classList.remove('active')
  renderQueue()
 }
}

dictateBtn.onclick=()=>{
 if(ws.readyState!==1)return
 if(dictating){
  ws.send(JSON.stringify({dictate:'stop'}))
  return
 }
 dictating=true
 dictateBase=input.value.trim()
 dictateBtn.textContent='⏹ Listening…'
 dictateBtn.classList.add('active')
 activeJobs.set('dictate',{name:'Dictation',detail:'Listening via Maistro mic…'})
 renderQueue()
 ws.send(JSON.stringify({dictate:'start'}))
}

function handleAutocorrect(res){
 const isEnhance=res.mode==='enhance'
 const btn=isEnhance?enhanceBtn:fixBtn
 const idleLabel=isEnhance?'⚡ Enhance':'✨ Fix'
 btn.disabled=false
 activeJobs.delete(isEnhance?'enhance':'fix')
 renderQueue()
 if(res.ok&&res.text){
  input.value=res.text
  input.focus()
  btn.textContent=isEnhance?'✓ Enhanced':'✓ Fixed'
  btn.title=(isEnhance?'Enhanced by ':'Corrected by ')+(res.provider||'local model')
  setTimeout(()=>{btn.textContent=idleLabel},1600)
 }else{
  btn.textContent='⚠ No local LLM'
  btn.title=res.error||'Local model unavailable'
  setTimeout(()=>{btn.textContent=idleLabel},2800)
 }
}

function runLocalTextTool(mode){
 if(ws.readyState!==1||!input.value.trim())return
 const isEnhance=mode==='enhance'
 const btn=isEnhance?enhanceBtn:fixBtn
 btn.disabled=true
 btn.textContent=isEnhance?'⏳ Enhancing…':'⏳ Fixing…'
 const chosenModel=modelSel.value==='__refresh__'?'auto':modelSel.value
 activeJobs.set(mode,{name:isEnhance?'Enhance Prompt':'Auto-Fix Draft',detail:modelSel.options[modelSel.selectedIndex]?.text||'Auto'})
 renderQueue()
 ws.send(JSON.stringify({autocorrect:{reqId:++fixReq,text:input.value,mode,model:chosenModel}}))
}
fixBtn.onclick=()=>runLocalTextTool('fix')
enhanceBtn.onclick=()=>runLocalTextTool('enhance')

// --- Right-side Queue Panel & Resizer ---
const queuePanel=$('#queue-panel'), queueResizer=$('#queue-resizer'), queueToggle=$('#queue-toggle')
const qSummary=$('#q-summary'), qAgents=$('#queue-agents'), qJobs=$('#queue-jobs'), qJobsWrap=$('#queue-jobs-wrap')

function setQueueOpen(open){
 queuePanel.classList.toggle('collapsed',!open)
 queueResizer.hidden=!open
 queueToggle.classList.toggle('active',open)
 fitVisible()
}
queueToggle.onclick=()=>setQueueOpen(queuePanel.classList.contains('collapsed'))
$('#q-close').onclick=()=>setQueueOpen(false)

queueResizer.addEventListener('pointerdown',e=>{
 e.preventDefault()
 queueResizer.classList.add('dragging')
 const startX=e.clientX, startW=queuePanel.getBoundingClientRect().width
 const onMove=ev=>{
  const next=Math.min(540,Math.max(190,startW-(ev.clientX-startX)))
  queuePanel.style.width=next+'px'
  fitVisible()
 }
 const onUp=()=>{
  queueResizer.classList.remove('dragging')
  window.removeEventListener('pointermove',onMove)
  window.removeEventListener('pointerup',onUp)
 }
 window.addEventListener('pointermove',onMove)
 window.addEventListener('pointerup',onUp)
})

function isTabRunning(t,now){
 return !t.done&&t.lastActivity&&(now-t.lastActivity)<4000
}

function lastNonEmptyLine(t){
 const b=t.term.buffer.active
 const end=b.baseY+t.term.rows-1
 for(let i=end;i>=Math.max(0,end-25);i--){
  const s=b.getLine(i)?.translateToString(true).trim()
  if(s&&!/^[─━═│┃┌┐└┘├┤┬┴┼\s]+$/.test(s))return s
 }
 return ''
}

function renderQueue(){
 const now=Date.now()
 let running=0, idle=0
 qAgents.replaceChildren()
 for(const t of tabs.values()){
  const run=isTabRunning(t,now)
  if(!t.done){if(run)running++;else idle++}
  const card=document.createElement('div')
  card.className='q-card '+(t.done?'exited':run?'running':'idle')+(t.id===current?' selected':'')
  const name=t.button.lastChild.textContent
  const badge=t.done?'<span class="q-badge exit">Exited</span>':run?'<span class="q-badge run">● Running</span>':'<span class="q-badge idle">○ Idle</span>'
  const job=t.lastPrompt?('❯ '+t.lastPrompt):(lastNonEmptyLine(t)||'Waiting for input')
  const ago=t.lastActivity?Math.max(0,Math.floor((now-t.lastActivity)/1000))+'s ago':'—'
  card.innerHTML=`<div class=q-row><span class=q-name></span>${badge}</div><div class=q-job></div><div class=q-meta><span></span><span>${ago}</span></div>`
  card.querySelector('.q-name').textContent=name
  card.querySelector('.q-job').textContent=job
  card.querySelector('.q-job').title=job
  card.querySelector('.q-meta span').textContent=t.model||'Terminal'
  card.onclick=()=>show(t.id,grid)
  qAgents.append(card)
 }
 qSummary.innerHTML=`<span><i class="q-dot run"></i>${running} running</span><span><i class="q-dot idle"></i>${idle} idle</span>`
 if(activeJobs.size){
  qJobsWrap.hidden=false
  qJobs.replaceChildren()
  for(const job of activeJobs.values()){
   const c=document.createElement('div')
   c.className='q-card running'
   c.innerHTML='<div class=q-row><span class=q-name></span><span class="q-badge run">● Active</span></div><div class=q-job></div>'
   c.querySelector('.q-name').textContent=job.name
   c.querySelector('.q-job').textContent=job.detail
   qJobs.append(c)
  }
 }else qJobsWrap.hidden=true
}

// --- Read for Me + Top-Right Popup ---
const readPopup=$('#read-popup'), rpTitle=$('#rp-title'), rpText=$('#rp-text'), rpOrb=$('#rp-orb')
const rpPause=$('#rp-pause'), rpStop=$('#rp-stop'), rpClose=$('#rp-close'), rpReplay=$('#rp-replay'), autoReadChk=$('#auto-read')
let lastSpoken={title:'',text:''}

function stopReading(hidePopup){
 try{window.speechSynthesis?.cancel()}catch{}
 activeJobs.delete('read')
 rpOrb.classList.add('paused')
 rpPause.textContent='Pause'
 if(hidePopup)readPopup.hidden=true
 renderQueue()
}

function speakWithPopup(title,text){
 const clean=String(text||'').replace(/\s+/g,' ').trim()
 if(!clean){
  rpTitle.textContent=title
  rpText.textContent='Nothing to read yet.'
  rpOrb.classList.add('paused')
  readPopup.hidden=false
  return
 }
 lastSpoken={title,text:clean}
 rpTitle.textContent=title
 rpText.textContent=clean
 rpOrb.classList.remove('paused')
 rpPause.textContent='Pause'
 readPopup.hidden=false
 if(!('speechSynthesis' in window)){
  rpTitle.textContent=title+' (Speech unavailable)'
  rpOrb.classList.add('paused')
  return
 }
 try{
  window.speechSynthesis.cancel()
  const u=new SpeechSynthesisUtterance(clean.slice(0,2500))
  u.rate=1.05
  activeJobs.set('read',{name:'Reading Aloud',detail:title})
  renderQueue()
  u.onend=()=>{activeJobs.delete('read');rpOrb.classList.add('paused');renderQueue()}
  u.onerror=()=>{activeJobs.delete('read');rpOrb.classList.add('paused');renderQueue()}
  window.speechSynthesis.speak(u)
 }catch{
  rpOrb.classList.add('paused')
 }
}

function extractLatestReply(t){
 const b=t.term.buffer.active
 const end=b.baseY+t.term.rows-1
 const start=Math.max(0,end-45)
 const lines=[]
 for(let i=start;i<=end;i++){
  const s=b.getLine(i)?.translateToString(true).trim()
  if(!s)continue
  if(/^[─━═│┃┌┐└┘├┤┬┴┼\s]+$/.test(s))continue
  if(/^(?:❯|>|\$|PS\s+[A-Z]:\\)/.test(s)&&s.length<80)continue
  lines.push(s)
 }
 return lines.slice(-14).join(' ')
}

function readTabReply(t){
 if(!t)return
 const name=t.button.lastChild.textContent
 const text=extractLatestReply(t)
 speakWithPopup('🔊 '+name,text||'No recent output in '+name)
}

$('#read-box').onclick=()=>{
 const text=input.value.trim()
 speakWithPopup('🔊 Your Box',text||'Your input box is empty.')
}
$('#read-cli').onclick=()=>{
 const t=tabs.get(current)
 if(t)readTabReply(t)
}
rpPause.onclick=()=>{
 if(!('speechSynthesis' in window))return
 if(window.speechSynthesis.paused){
  window.speechSynthesis.resume()
  rpPause.textContent='Pause'
  rpOrb.classList.remove('paused')
 }else if(window.speechSynthesis.speaking){
  window.speechSynthesis.pause()
  rpPause.textContent='Resume'
  rpOrb.classList.add('paused')
 }
}
rpStop.onclick=()=>stopReading(false)
rpClose.onclick=()=>stopReading(true)
rpReplay.onclick=()=>{if(lastSpoken.text)speakWithPopup(lastSpoken.title,lastSpoken.text)}

setInterval(()=>{
 const now=Date.now()
 for(const t of tabs.values()){
  if(t.wasRunning&&!isTabRunning(t,now)){
   t.wasRunning=false
   if(autoReadChk.checked&&t.id===current){
    const reply=extractLatestReply(t)
    if(reply&&reply!==t.lastReadHash){
     t.lastReadHash=reply
     speakWithPopup('🔊 '+t.button.lastChild.textContent,reply)
    }
   }
  }
 }
 renderQueue()
},1000)

// --- Screenshots (Selected CLI, All CLIs, Selected Windows) + Git Commit & Upload ---
const shotPending=new Map()
let shotReq=0
function shotCall(type,payload={}){
 return new Promise(resolve=>{
  if(ws.readyState!==1)return resolve({ok:false,error:'Disconnected from Grapefruit server'})
  const reqId=++shotReq
  shotPending.set(reqId,resolve)
  ws.send(JSON.stringify({[type]:{reqId,...payload}}))
 })
}

const sDialog=$('#shot-dialog'), sRepo=$('#s-repo'), sCliWrap=$('#s-cli-wrap'), sWinWrap=$('#s-win-wrap')
const sCliList=$('#s-cli-list'), sWinList=$('#s-win-list'), sSubdir=$('#s-subdir'), sMsg=$('#s-msg')
const sCommit=$('#s-commit'), sPush=$('#s-push'), sRun=$('#s-run'), sOut=$('#s-out'), sThumbs=$('#s-thumbs')
const sModeBtns={sel:$('#s-mode-sel'),all:$('#s-mode-all'),win:$('#s-mode-win'),custom:$('#s-mode-custom')}
let sMode='sel', cachedWindows=[]

const ANSI16=['#16171b','#ff6b6b','#79edcd','#f0b86e','#6ea8fe','#d386f2','#59c8d8','#d8dce6','#6d7180','#ff8a8a','#94dfc2','#ffd580','#91c0ff','#e3a6ff','#8de9ef','#ffffff']
function ansiColor(idx){
 if(idx<16)return ANSI16[idx]||'#eeeeee'
 if(idx<232){
  const n=idx-16, r=Math.floor(n/36), g=Math.floor((n%36)/6), b=n%6
  const v=x=>x?55+x*40:0
  return `rgb(${v(r)},${v(g)},${v(b)})`
 }
 const gray=8+(idx-232)*10
 return `rgb(${gray},${gray},${gray})`
}
function cellFgColor(cell){
 if(!cell)return '#eeeeee'
 if(cell.isFgRGB?.()){
  const c=cell.getFgColor()
  return `rgb(${(c>>16)&255},${(c>>8)&255},${c&255})`
 }
 if(cell.isFgPalette?.())return ansiColor(cell.getFgColor())
 return '#eeeeee'
}
function renderTerminalPng(t){
 const cols=Math.max(40,t.term.cols||80), rows=Math.max(12,t.term.rows||24)
 const fontSize=14, lineH=19, charW=8.45, padX=14, padY=12, headH=36
 const width=Math.ceil(cols*charW+padX*2), height=headH+rows*lineH+padY*2
 const canvas=document.createElement('canvas')
 canvas.width=width; canvas.height=height
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='#16171b'; ctx.fillRect(0,0,width,height)
 ctx.fillStyle='#202126'; ctx.fillRect(0,0,width,headH)
 ctx.strokeStyle='#33353b'; ctx.beginPath(); ctx.moveTo(0,headH+.5); ctx.lineTo(width,headH+.5); ctx.stroke()
 ctx.fillStyle='#ff917c'; ctx.font='600 13px "Segoe UI", sans-serif'
 const title=t.button.lastChild.textContent+(t.model?'  ·  '+t.model:'')
 ctx.fillText('●  '+title,padX,22)
 const stamp=new Date().toLocaleString()
 ctx.fillStyle='#8b8f9e'; ctx.font='12px Consolas, monospace'
 const sw=ctx.measureText(stamp).width
 ctx.fillText(stamp,width-padX-sw,22)
 ctx.font=`${fontSize}px Consolas, monospace`
 ctx.textBaseline='top'
 const buf=t.term.buffer.active
 const reusable=buf.getNullCell?buf.getNullCell():null
 for(let r=0;r<rows;r++){
  const line=buf.getLine(buf.viewportY+r)
  if(!line)continue
  const y=headH+padY+r*lineH
  if(reusable&&line.getCell){
   let runText='', runColor='#eeeeee', runX=padX
   for(let c=0;c<cols;c++){
    const cell=line.getCell(c,reusable)
    if(!cell)continue
    const ch=cell.getChars()||' '
    const fg=cellFgColor(cell)
    if(fg!==runColor){
     if(runText.trim()){ctx.fillStyle=runColor;ctx.fillText(runText,runX,y)}
     runColor=fg; runText=ch; runX=padX+c*charW
    }else{
     runText+=ch
    }
   }
   if(runText.trim()){ctx.fillStyle=runColor;ctx.fillText(runText,runX,y)}
  }else{
   ctx.fillStyle='#eeeeee'
   ctx.fillText(line.translateToString(true),padX,y)
  }
 }
 return canvas.toDataURL('image/png')
}

function snapshotFilename(t){
 const slug=(t.button.lastChild.textContent||'terminal').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'terminal'
 const d=new Date(), p=n=>String(n).padStart(2,'0')
 const stamp=`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
 return `${slug}_${stamp}.png`
}

function downloadTerminalSnapshot(t,btn){
 const orig=btn.textContent, origTitle=btn.title
 try{
  const dataUrl=renderTerminalPng(t)
  const a=document.createElement('a')
  a.href=dataUrl
  a.download=snapshotFilename(t)
  document.body.append(a)
  a.click()
  a.remove()
  btn.textContent='✓'
  btn.title='Downloaded '+a.download
 }catch(err){
  btn.textContent='✗'
  btn.title='Download failed: '+(err?.message||err)
 }
 setTimeout(()=>{btn.textContent=orig;btn.title=origTitle},1400)
}

async function quickTerminalSnapshot(t,btn){
 if(btn.disabled)return
 const orig=btn.textContent, origTitle=btn.title
 btn.disabled=true
 btn.textContent='…'
 try{
  const dataUrl=renderTerminalPng(t)
  const res=await shotCall('shotCapture',{
   images:[{name:t.button.lastChild.textContent,dataUrl}],
   windows:[],
   subdir:sSubdir.value.trim()||'screenshots',
   commit:false,
   push:false
  })
  if(res.ok&&res.saved?.length){
   btn.textContent='✓'
   btn.title='Saved: '+(res.saved[0].relPath||res.saved[0].absPath)
  }else{
   btn.textContent='✗'
   btn.title='Snapshot failed: '+(res.error||'Unknown error')
  }
 }catch(err){
  btn.textContent='✗'
  btn.title='Snapshot failed: '+(err?.message||err)
 }finally{
  btn.disabled=false
  setTimeout(()=>{btn.textContent=orig;btn.title=origTitle},1600)
 }
}

function updateShotBtnLabel(){
 sPush.disabled=!sCommit.checked
 if(!sCommit.checked)sRun.textContent='📸 Capture Screenshots'
 else if(sPush.checked)sRun.textContent='📸 Capture, Commit & Upload'
 else sRun.textContent='📸 Capture & Commit'
}
sCommit.onchange=updateShotBtnLabel
sPush.onchange=updateShotBtnLabel

function renderShotCliList(){
 sCliList.replaceChildren()
 for(const t of tabs.values()){
  const lbl=document.createElement('label')
  lbl.className='s-item'
  const chk=document.createElement('input')
  chk.type='checkbox'
  chk.dataset.tabId=String(t.id)
  chk.checked=sMode==='all'||(sMode==='sel'&&t.id===current)||(sMode==='custom'&&t.id===current)
  const sp=document.createElement('span')
  sp.textContent=t.button.lastChild.textContent+(t.done?' (exited)':'')
  const sm=document.createElement('small')
  sm.textContent=t.model||(t.id===current?'selected':'')
  lbl.append(chk,sp,sm)
  sCliList.append(lbl)
 }
}

function renderShotWinList(){
 sWinList.replaceChildren()
 if(!cachedWindows.length){
  const d=document.createElement('div')
  d.style.cssText='font:12px Consolas;color:#8b8f9e;padding:6px'
  d.textContent='No visible desktop windows found. Click Refresh Windows.'
  sWinList.append(d)
  return
 }
 for(const w of cachedWindows){
  const lbl=document.createElement('label')
  lbl.className='s-item'
  const chk=document.createElement('input')
  chk.type='checkbox'
  chk.dataset.hwnd=String(w.hwnd)
  chk.dataset.title=w.title
  const sp=document.createElement('span')
  sp.textContent=w.title
  sp.title=w.title
  const sm=document.createElement('small')
  sm.textContent=`${w.width}×${w.height}`+(w.minimized?' · min':'')
  lbl.append(chk,sp,sm)
  sWinList.append(lbl)
 }
}

function setShotMode(mode){
 sMode=mode
 for(const [k,b] of Object.entries(sModeBtns))b.classList.toggle('active',k===mode)
 sCliWrap.hidden=mode==='win'
 sWinWrap.hidden=mode==='sel'||mode==='all'
 for(const chk of sCliList.querySelectorAll('input[type=checkbox]')){
  const id=Number(chk.dataset.tabId)
  if(mode==='sel')chk.checked=id===current
  else if(mode==='all')chk.checked=true
  else if(mode==='win')chk.checked=false
 }
 if(mode==='sel'||mode==='all'){
  for(const chk of sWinList.querySelectorAll('input[type=checkbox]'))chk.checked=false
 }
}
for(const [k,b] of Object.entries(sModeBtns))b.onclick=()=>setShotMode(k)
$('#s-cli-all').onclick=()=>{for(const c of sCliList.querySelectorAll('input'))c.checked=true}
$('#s-cli-none').onclick=()=>{for(const c of sCliList.querySelectorAll('input'))c.checked=false}
$('#s-win-none').onclick=()=>{for(const c of sWinList.querySelectorAll('input'))c.checked=false}

async function refreshShotInfo(){
 sRepo.textContent='Checking Git repo & desktop windows…'
 const res=await shotCall('shotInfo')
 if(res.git?.ok){
  sRepo.textContent=`Git: ${res.git.root} (${res.git.branch||'HEAD'})`
  sRepo.title=res.git.remote||res.git.root
 }else{
  sRepo.textContent='Git: '+(res.git?.error||'No git repository found')
 }
 cachedWindows=res.windows||[]
 renderShotWinList()
 if(res.winError)sOut.textContent='Window list warning: '+res.winError
}

$('#shot-btn').onclick=async()=>{
 renderShotCliList()
 setShotMode('sel')
 updateShotBtnLabel()
 sThumbs.replaceChildren()
 sOut.textContent='Choose Selected CLI, All CLIs, Selected Windows, or Custom Mix.'
 sDialog.showModal()
 await refreshShotInfo()
}
$('#s-close').onclick=()=>sDialog.close()
$('#s-win-refresh').onclick=refreshShotInfo

sRun.onclick=async()=>{
 const cliIds=[...sCliList.querySelectorAll('input:checked')].map(c=>Number(c.dataset.tabId))
 const winSel=[...sWinList.querySelectorAll('input:checked')].map(c=>({hwnd:c.dataset.hwnd,title:c.dataset.title}))
 if(!cliIds.length&&!winSel.length){
  sOut.textContent='Select at least one CLI tab or desktop window first.'
  return
 }
 sRun.disabled=true
 sOut.textContent=`Capturing ${cliIds.length} CLI tab(s) and ${winSel.length} window(s)…`
 sThumbs.replaceChildren()
 activeJobs.set('shot',{name:'Screenshots & Git',detail:`${cliIds.length} CLI · ${winSel.length} win`})
 renderQueue()
 try{
  const images=[]
  for(const id of cliIds){
   const t=tabs.get(id)
   if(!t)continue
   images.push({name:t.button.lastChild.textContent,dataUrl:renderTerminalPng(t)})
  }
  const res=await shotCall('shotCapture',{
   images,
   windows:winSel,
   subdir:sSubdir.value.trim()||'screenshots',
   commit:sCommit.checked,
   push:sCommit.checked&&sPush.checked,
   commitMessage:sMsg.value.trim()
  })
  if(!res.ok){
   sOut.textContent='Error: '+(res.error||'Capture failed')
  }else{
   const lines=[`Saved ${res.saved.length} screenshot(s):`,...res.saved.map(s=>'  • '+s.relPath)]
   if(res.errors?.length)lines.push('Warnings: '+res.errors.join('; '))
   if(sCommit.checked){
    if(res.git?.committed){
     lines.push(`Git commit: ${res.git.hash} on ${res.git.branch||'HEAD'}`)
     if(sPush.checked){
      lines.push(res.git.pushed?'Git push: uploaded to remote ✓':('Git push error: '+res.git.error))
     }
    }else{
     lines.push('Git error: '+(res.git?.error||'Commit failed'))
    }
   }
   sOut.textContent=lines.join('\n')
   for(const s of res.saved){
    const card=document.createElement('div')
    card.className='s-thumb'
    const img=document.createElement('img')
    img.src=s.previewUrl
    img.alt=s.label
    const cap=document.createElement('div')
    cap.textContent=s.filename
    cap.title=s.absPath
    card.append(img,cap)
    sThumbs.append(card)
   }
  }
 }finally{
  sRun.disabled=false
  activeJobs.delete('shot')
  renderQueue()
 }
}
