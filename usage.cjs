const fs=require('fs'),path=require('path'),os=require('os')
const {execFile}=require('child_process')
function codex(){
 const root=path.join(process.env.CODEX_HOME||path.join(os.homedir(),'.codex'),'sessions')
 const files=[]
 for(let i=-1;i<=2;i++){
  const folder=path.join(root,...new Date(Date.now()-86400000*i).toISOString().slice(0,10).split('-'))
  if(fs.existsSync(folder))for(const f of fs.readdirSync(folder)){
   if(!/^rollout-.*\.jsonl$/.test(f))continue
   const file=path.join(folder,f)
   files.push({file,...fs.statSync(file)})
  }
 }
 let best=0,limits=[]
 for(const {file,size} of files.sort((a,b)=>b.mtimeMs-a.mtimeMs).slice(0,8)){
  const buf=Buffer.alloc(Math.min(size,262144)),fd=fs.openSync(file,'r')
  try{fs.readSync(fd,buf,0,buf.length,size-buf.length)}finally{fs.closeSync(fd)}
  for(const line of buf.toString().split('\n').reverse()){
   if(!line.includes('"type":"token_count"'))continue
   let e
   try{e=JSON.parse(line)}catch{continue}
   const r=e.payload?.rate_limits
   if(r?.limit_id!=='codex'||!r.primary)continue
   if(Date.parse(e.timestamp)>best){
    best=Date.parse(e.timestamp)
    limits=[r.primary,r.secondary].filter(Boolean).map(x=>({
     name:x.window_minutes===10080?'Week':x.window_minutes/60+'h',
     left:100-x.used_percent,reset:x.resets_at*1000
    }))
   }
   break
  }
 }
 return {limits,stamp:best}
}
function watch(start,program,send){
 if(start!==1&&start!==2&&start!==3)return
 const read=()=>{
  if(start===1){grok(program).then(v=>{if(v)send(v)}).catch(()=>{});return}
  if(start===3){try{send(codex())}catch{};return}
  execFile(program,['usage','--json'],{windowsHide:true,timeout:15000},(err,out)=>{
   if(err)return
   try{
    const groups=JSON.parse(out).command.data.groups
    send({stamp:Date.now(),limits:groups.flatMap(g=>g.buckets.filter(b=>!b.disabled).map(b=>({
     group:g.name.startsWith('Gemini')?'Gemini':'Claude/GPT',name:b.window==='weekly'?'Week':b.window,
     left:b.remaining_fraction*100,reset:Date.parse(b.reset_time)
    })))})
   }catch{}
  })
 }
 read()
 return setInterval(read,start===1?300000:start===2?120000:30000)
}
module.exports={watch,codex}

let pending,cache,helper
function grok(program){
 if(cache&&Date.now()-cache.stamp<240000)return Promise.resolve(cache)
 if(pending)return pending
 pending=new Promise(resolve=>{
  const fresh=!helper;const p=helper??=require('node-pty').spawn(program,[],{cwd:process.cwd(),cols:120,rows:40})
  if(fresh)p.onExit(()=>{if(helper===p)helper=null});let text='',closed=false
  const later=(fn,ms)=>setTimeout(()=>{if(!closed)fn()},ms)
  const exit=p.onExit(()=>{closed=true;helper=null;data.dispose();resolve(cache)})
  const data=p.onData(data=>{
   text=(text+data).slice(-24000)
   const plain=text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'')
   const m=plain.match(/Weekly limit\s*(\([^)]*\))?[^%]{0,220}?(\d+(?:\.\d+)?)%[^%]{0,140}?Resets:\s*([A-Za-z]+ \d{1,2}), (\d\d?:\d\d)/i)
   if(!m)return
   const d=new Date(m[3]+', '+new Date().getFullYear()+' '+m[4])
   if(+d<Date.now()-86400000)d.setFullYear(d.getFullYear()+1)
   cache={stamp:Date.now(),plan:m[1],limits:[{name:'Weekly limit',raw:+m[2],reset:+d}]}
  })
  later(()=>p.write('/usage'),3500)
  later(()=>p.write('\r'),3950)
  later(()=>p.write('\x1b'),7900)
  later(()=>{data.dispose();exit.dispose();resolve(cache)},8300)
  
 }).finally(()=>{pending=null})
 return pending
}



module.exports.shutdown=()=>{if(helper){helper.write('\x1b');setTimeout(()=>helper?.write('/exit\r'),150)}}
