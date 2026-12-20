const http=require('node:http'), fs=require('node:fs'), path=require('node:path')
const {spawn,execFileSync}=require('node:child_process')
const pty=require('node-pty'), {WebSocketServer}=require('ws')
const MAISTRO_DIR=process.env.MAISTRO_DIR||'X:\\Skydive'
const MAISTRO_BRIDGE=path.join(MAISTRO_DIR,'maistro_bridge.py')
const MAISTRO_CAPTURES=path.join(MAISTRO_DIR,'ScreenCaptures')
const MAISTRO_EAR=path.join(MAISTRO_DIR,'maistro-ear.ps1')
const AUTOCORRECT_PROMPT='Fix spelling, grammar, and punctuation in the user text. Preserve the exact meaning, technical terms, and tone. Return ONLY the corrected text with no quotes, markdown, or explanation.\n\nText:\n'
const ENHANCE_PROMPT='Rewrite and enhance the user prompt so it is clearer, more specific, and better structured for an AI coding assistant. Preserve the user\'s exact intent, technical terms, and constraints. Return ONLY the enhanced prompt with no preamble, quotes, or explanation.\n\nPrompt:\n'
async function listLocalModels(){
 const found=[]
 try{
  const r=await fetch('http://127.0.0.1:18890/health',{signal:AbortSignal.timeout(1200)})
  if(r.ok||r.status===404||r.status===405)found.push({id:'freefall',label:'Freefall (Maistro Local)'})
 }catch{}
 try{
  const tags=await fetch('http://127.0.0.1:11434/api/tags',{signal:AbortSignal.timeout(2000)})
  if(tags.ok){
   const {models=[]}=await tags.json()
   for(const m of models.sort((a,b)=>(a.size||0)-(b.size||0))){
    if(m.name)found.push({id:'ollama:'+m.name,label:'Ollama · '+m.name})
   }
  }
 }catch{}
 try{
  const list=await fetch('http://127.0.0.1:1234/v1/models',{signal:AbortSignal.timeout(1800)})
  if(list.ok){
   const {data=[]}=await list.json()
   for(const m of data){
    if(m.id)found.push({id:'lmstudio:'+m.id,label:'LM Studio · '+m.id})
   }
  }
 }catch{}
 return found
}
async function runFreefall(prompt){
 const r=await fetch('http://127.0.0.1:18890/local',{method:'POST',headers:{'Content-Type':'application/json','Origin':'http://127.0.0.1:18890'},body:JSON.stringify({mode:'freefall',text:prompt}),signal:AbortSignal.timeout(25000)})
 if(r.ok){
  const d=await r.json()
  if(d.text)return {ok:true,text:d.text.trim(),provider:'Freefall'}
 }
 return null
}
async function runOllama(prompt,specificModel){
 let chosen=specificModel||process.env.GRAPEFRUIT_AUTOCORRECT_MODEL
 if(!chosen){
  const tags=await fetch('http://127.0.0.1:11434/api/tags',{signal:AbortSignal.timeout(2500)})
  if(tags.ok){
   const {models=[]}=await tags.json()
   chosen=models.sort((a,b)=>(a.size||0)-(b.size||0))[0]?.name
  }
 }
 if(!chosen)return null
 const r=await fetch('http://127.0.0.1:11434/api/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:chosen,prompt,stream:false,options:{temperature:0.2}}),signal:AbortSignal.timeout(35000)})
 if(r.ok){
  const d=await r.json()
  if(d.response)return {ok:true,text:d.response.trim(),provider:'Ollama ('+chosen+')'}
 }
 return null
}
async function runLmStudio(prompt,specificModel){
 let model=specificModel
 if(!model){
  const list=await fetch('http://127.0.0.1:1234/v1/models',{signal:AbortSignal.timeout(2000)})
  if(list.ok){
   const {data=[]}=await list.json()
   model=data[0]?.id
  }
 }
 if(!model)return null
 const r=await fetch('http://127.0.0.1:1234/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,temperature:0.2,messages:[{role:'user',content:prompt}]}),signal:AbortSignal.timeout(35000)})
 if(r.ok){
  const d=await r.json()
  const out=d.choices?.[0]?.message?.content?.trim()
  if(out)return {ok:true,text:out,provider:'LM Studio ('+model+')'}
 }
 return null
}
async function localAutocorrect(text,mode='fix',selectedModel='auto'){
 const prompt=(mode==='enhance'?ENHANCE_PROMPT:AUTOCORRECT_PROMPT)+text
 const sel=String(selectedModel||'auto')
 if(sel==='freefall'){
  try{const res=await runFreefall(prompt);if(res)return res}catch{}
  return {ok:false,error:'Freefall local server not reachable on 127.0.0.1:18890.'}
 }
 if(sel.startsWith('ollama:')){
  const m=sel.slice(7)
  try{const res=await runOllama(prompt,m);if(res)return res}catch{}
  return {ok:false,error:'Ollama model '+m+' did not respond.'}
 }
 if(sel.startsWith('lmstudio:')){
  const m=sel.slice(9)
  try{const res=await runLmStudio(prompt,m);if(res)return res}catch{}
  return {ok:false,error:'LM Studio model '+m+' did not respond.'}
 }
 // Auto fallback: Freefall -> Ollama -> LM Studio
 try{const res=await runFreefall(prompt);if(res)return res}catch{}
 try{const res=await runOllama(prompt);if(res)return res}catch{}
 try{const res=await runLmStudio(prompt);if(res)return res}catch{}
 return {ok:false,error:'No local model server reachable. Start Ollama, LM Studio, or X:\\GPT MAISTRO\\Start Maistro Local.cmd.'}
}
function callMaistro(payload){
 return new Promise(resolve=>{
  if(!fs.existsSync(MAISTRO_BRIDGE))return resolve({ok:false,error:'Maistro bridge not found at '+MAISTRO_BRIDGE})
  const proc=spawn('python',['-B','-X','utf8',MAISTRO_BRIDGE],{cwd:MAISTRO_DIR,windowsHide:true})
  let out='',err=''
  const timer=setTimeout(()=>{try{proc.kill()}catch{};resolve({ok:false,error:'Maistro command timed out'})},20000)
  proc.stdout.on('data',d=>out+=d.toString('utf8'))
  proc.stderr.on('data',d=>err+=d.toString('utf8'))
  proc.on('error',e=>{clearTimeout(timer);resolve({ok:false,error:'Python launch failed: '+e.message})})
  proc.on('close',()=>{
   clearTimeout(timer)
   try{resolve(JSON.parse(out.trim()))}
   catch{resolve({ok:false,error:(err||out||'Invalid response from Maistro bridge').trim()})}
  })
  proc.stdin.end(JSON.stringify(payload))
 })
}
function findCodex(dirs){
 for(const name of ['codex.cmd','codex.exe']){
  const file=dirs.map(dir=>path.join(dir,name)).find(file=>fs.existsSync(file))
  if(file)return file
 }
 try{
  const shell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
  const root=require('node:child_process').execFileSync(shell,['-NoProfile','-NonInteractive','-Command','(Get-AppxPackage OpenAI.Codex | Select-Object -First 1).InstallLocation'],{encoding:'utf8',timeout:5000,windowsHide:true}).trim()
  const file=path.join(root,'app/resources/codex.exe')
  if(path.isAbsolute(root)&&fs.existsSync(file))return file
 }catch{}
 throw Error('Codex unavailable. If npm is updating, wait for it to finish and open a new GPT tab. Otherwise install Codex and restart Grapefruit.')
}
function runGit(args,timeout=8000){
 return execFileSync('git',args,{cwd:__dirname,encoding:'utf8',timeout,windowsHide:true,stdio:['ignore','pipe','pipe']}).trim()
}
function runCliUpdate(silent=false){
 if(!fs.existsSync(path.join(__dirname,'.git'))){
  if(!silent)console.error('Grapefruit update requires a Git install (.git folder not found in '+__dirname+').')
  return {updated:false,ok:false}
 }
 try{
  const before=runGit(['rev-parse','HEAD'],4000)
  if(silent){
   if(runGit(['status','--porcelain'],4000))return {updated:false,ok:true}
   runGit(['fetch','origin','--quiet'],4500)
   const behind=parseInt(runGit(['rev-list','--count','HEAD..@{u}'],4000)||'0',10)
   if(!behind)return {updated:false,ok:true}
   console.log('Grapefruit update available ('+behind+' commit'+(behind===1?'':'s')+' behind). Updating...')
  }else{
   console.log('Checking for Grapefruit updates...')
  }
  const pullOut=runGit(['pull','--ff-only'],15000)
  const after=runGit(['rev-parse','HEAD'],4000)
  if(before===after){
   if(!silent)console.log('Grapefruit is already up to date ('+after.slice(0,7)+').')
   return {updated:false,ok:true}
  }
  const changed=runGit(['diff','--name-only',before,after],4000)
  if(/(^|\n)package(-lock)?\.json(\r?$|\n)/.test(changed)){
   console.log('Dependencies changed. Running npm ci...')
   execFileSync(process.platform==='win32'?'npm.cmd':'npm',['ci','--ignore-scripts','--no-audit','--no-fund'],{cwd:__dirname,stdio:silent?'ignore':'inherit',timeout:60000,windowsHide:true})
  }
  console.log('Updated Grapefruit '+before.slice(0,7)+' -> '+after.slice(0,7)+(pullOut?'\n'+pullOut:''))
  return {updated:true,ok:true}
 }catch(e){
  if(!silent)console.error('Grapefruit update failed: '+(e.stderr||e.message||e).toString().trim())
  return {updated:false,ok:false}
 }
}
const cliArgs=process.argv.slice(2)
const wantUpdate=cliArgs.includes('update')||cliArgs.includes('--update')
const noAutoUpdate=cliArgs.includes('--no-update')||process.env.GRAPEFRUIT_NO_AUTO_UPDATE==='1'
const check=cliArgs.includes('--check')
if(wantUpdate){
 const res=runCliUpdate(false)
 process.exit(res.ok?0:1)
}
if(!check&&!noAutoUpdate){
 const res=runCliUpdate(true)
 if(res.updated){
  const child=spawn(process.execPath,[__filename,'--no-update',...cliArgs],{cwd:process.cwd(),stdio:'inherit'})
  child.on('exit',code=>process.exit(code??0))
  return
 }
}
const programs=['claude.exe','grok.exe','agy.exe','codex.cmd','gemini.cmd','powershell.exe']
const assets={'/':'index.html','/ui.js':'ui.js','/x.js':'node_modules/@xterm/xterm/lib/xterm.js','/fit.js':'node_modules/@xterm/addon-fit/lib/addon-fit.js','/x.css':'node_modules/@xterm/xterm/css/xterm.css'}
const token=require('node:crypto').randomBytes(32).toString('hex')
let origin,connected=false
const server=http.createServer((req,res)=>{
 if('http://'+req.headers.host!==origin)return res.writeHead(404).end()
 const cap=req.url.match(/^\/maistro-capture\/([a-f0-9]+\.png)$/i)
 if(cap){
  const img=path.join(MAISTRO_CAPTURES,cap[1])
  if(!fs.existsSync(img))return res.writeHead(404).end()
  res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'})
  return res.end(fs.readFileSync(img))
 }
 const file=Object.hasOwn(assets,req.url)&&assets[req.url]
 if(!file)return res.writeHead(404).end()
 res.writeHead(200,{'Content-Type':file.endsWith('js')?'application/javascript':file.endsWith('css')?'text/css':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; connect-src "+origin.replace('http','ws')})
 res.end(fs.readFileSync(path.join(__dirname,file)))
})
const sockets=new WebSocketServer({noServer:true})
server.on('upgrade',(req,socket,head)=>{
 if(connected||req.headers.origin!==origin||req.url!=='/'+token)return socket.destroy()
 sockets.handleUpgrade(req,socket,head,ws=>{
  connected=true
  const sessions=new Map()
  let ear=null
  const stopEar=()=>{if(ear){try{ear.kill()}catch{};ear=null}}
  const send=m=>{if(ws.readyState===1)ws.send(JSON.stringify(m))}
  send({cwd:process.cwd()})
  ws.on('close',()=>{stopEar();require('./usage.cjs').shutdown();for(const t of sessions.values())t.kill();setTimeout(()=>process.exit(),500)})
  ws.on('message',raw=>{
   const msg=JSON.parse(raw)
   if(msg.dictate){
    if(msg.dictate==='stop'){stopEar();return send({dictate:{done:true}})}
    if(msg.dictate==='start'){
     stopEar()
     if(!fs.existsSync(MAISTRO_EAR))return send({dictate:{error:'maistro-ear.ps1 not found',done:true}})
     const ps=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
     ear=spawn(ps,['-NoProfile','-NonInteractive','-File',MAISTRO_EAR,'dictate'],{cwd:MAISTRO_DIR,windowsHide:true})
     let buf='',gotFinal=false
     ear.stdout.on('data',chunk=>{
      buf+=chunk.toString('utf8')
      const lines=buf.split(/\r?\n/);buf=lines.pop()
      for(const line of lines){
       if(line.startsWith('~'))send({dictate:{partial:line.slice(1).trim()}})
       else if(line.startsWith('=')){gotFinal=true;send({dictate:{final:line.slice(1).trim()}})}
      }
     })
     let err=''
     ear.stderr.on('data',d=>err+=d.toString('utf8'))
     ear.on('close',code=>{
      ear=null
      if(!gotFinal&&code&&code!==2&&err.trim())send({dictate:{error:err.trim(),done:true}})
      else send({dictate:{done:true}})
     })
    }
    return
   }
   if(msg.listModels){
    listLocalModels().then(models=>send({models}))
    return
   }
   if(msg.autocorrect){
    const {reqId,text,mode,model}=msg.autocorrect
    localAutocorrect(String(text||''),mode||'fix',model||'auto').then(res=>send({autocorrect:{reqId,mode:mode||'fix',...res}}))
    return
   }
   if(msg.maistro){
    const {reqId,...payload}=msg.maistro
    if(payload.action==='launch'){
     const cmd=path.join(MAISTRO_DIR,'Maistro.cmd')
     if(!fs.existsSync(cmd))return send({maistro:{reqId,ok:false,error:'Maistro.cmd not found'}})
     spawn(process.env.ComSpec||['cmd.exe'][0],['/d','/c','start','',cmd],{cwd:MAISTRO_DIR,stdio:'ignore',detached:true}).unref()
     return send({maistro:{reqId,ok:true,reply:'Launched Maistro.cmd'}})
    }
    callMaistro(payload).then(res=>send({maistro:{reqId,...res}}))
    return
   }
   const {id,start,data,cols,rows,close}=msg
   let t=sessions.get(id)
   try{
    if(Number.isInteger(start)&&programs[start]&&!t){
     const name=programs[start]
     const dirs=process.env.PATH.split(';').filter(p=>path.isAbsolute(p))
     const program=start===3?findCodex(dirs):dirs.map(p=>path.join(p,name)).find(p=>fs.existsSync(p))
     if(!program)throw Error('Missing '+name)
     const cmd=program.endsWith('.cmd')
     t=pty.spawn(cmd?process.env.ComSpec:program,cmd?['/d','/c','call',program]:start===0?['--settings',path.join(__dirname,'claude-status.json')]:[],{cwd:process.cwd(),cols,rows,env:{...process.env,TERM:'xterm-256color'}})
     sessions.set(id,t)
     const timer=require('./usage.cjs').watch(start,program,usage=>send({id,usage}))
     t.onData(data=>send({id,data}))
     t.onExit(({exitCode})=>{clearInterval(timer);sessions.delete(id);send({id,exit:exitCode})})
    }else if(close)t?.kill()
    else if(data)t?.write(data)
    else if(cols)t?.resize(cols,rows)
   }catch(e){send({id,data:'\r\n'+e.message,exit:-1})}
  })
 })
})
server.listen(0,'127.0.0.1',async()=>{
 origin='http://127.0.0.1:'+server.address().port
 setTimeout(()=>{if(!connected)process.exit(1)},60000).unref()
 if(check){
  for(const asset of Object.keys(assets))if(!(await fetch(origin+asset)).ok)throw Error(asset)
  const client=new (require('ws'))(origin.replace('http','ws')+'/'+token,{origin})
  const send=m=>client.send(JSON.stringify({id:1,...m}))
  setTimeout(()=>process.exit(2),12000).unref()
  client.on('open',()=>send({start:5,cols:100,rows:25}))
  let out='',sent=false
  client.on('message',raw=>{
   out+=JSON.parse(raw).data||''
   if(!sent&&out.includes('>')){sent=true;send({cols:110,rows:30});send({data:"Write-Output (12345+6789); exit\r"})}
   if(JSON.parse(raw).exit===0&&out.includes('19134')){console.log('Assets and terminal OK',process.cwd());client.close()}
  })
 }else require('node:child_process').spawn(path.join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe'),['--app='+origin+'/#'+token,'--start-maximized'],{stdio:'ignore'}).unref()
})



