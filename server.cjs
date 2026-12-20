const http=require('node:http'), fs=require('node:fs'), path=require('node:path')
const pty=require('node-pty'), {WebSocketServer}=require('ws')
const browser=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean)
 .flatMap(dir=>['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe'].map(file=>path.join(dir,file))).find(file=>fs.existsSync(file))
if(!browser)throw Error('Install Microsoft Edge or Google Chrome first.')
const check=process.argv.includes('--check')
const programs=['claude.exe','grok.exe','agy.exe','codex.cmd','gemini.cmd','powershell.exe']
const assets={'/':'index.html','/ui.js':'ui.js','/x.js':'node_modules/@xterm/xterm/lib/xterm.js','/fit.js':'node_modules/@xterm/addon-fit/lib/addon-fit.js','/x.css':'node_modules/@xterm/xterm/css/xterm.css'}
const token=require('node:crypto').randomBytes(32).toString('hex')
let origin,connected=false
const server=http.createServer((req,res)=>{
 const file=Object.hasOwn(assets,req.url)&&assets[req.url]
 if(!file||'http://'+req.headers.host!==origin)return res.writeHead(404).end()
 res.writeHead(200,{'Content-Type':file.endsWith('js')?'application/javascript':file.endsWith('css')?'text/css':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; connect-src "+origin.replace('http','ws')})
 res.end(fs.readFileSync(path.join(__dirname,file)))
})
const sockets=new WebSocketServer({noServer:true})
server.on('upgrade',(req,socket,head)=>{
 if(connected||req.headers.origin!==origin||req.url!=='/'+token)return socket.destroy()
 sockets.handleUpgrade(req,socket,head,ws=>{
  connected=true
  const sessions=new Map()
  const send=m=>{if(ws.readyState===1)ws.send(JSON.stringify(m))}
  send({cwd:process.cwd()})
  ws.on('close',()=>{require('./usage.cjs').shutdown();for(const t of sessions.values())t.kill();setTimeout(()=>process.exit(),500)})
  ws.on('message',raw=>{
   const {id,start,data,cols,rows,close}=JSON.parse(raw)
   let t=sessions.get(id)
   try{
    if(Number.isInteger(start)&&programs[start]&&!t){
     const name=programs[start]
     const dirs=process.env.PATH.split(';').filter(p=>path.isAbsolute(p))
     const program=[name,name.replace(/\.cmd$/,'.exe')].flatMap(n=>dirs.map(p=>path.join(p,n))).find(p=>fs.existsSync(p))
     if(!program)throw Error('Missing '+name)
     const cmd=program.endsWith('.cmd')
     t=pty.spawn(cmd?process.env.ComSpec:program,cmd?['/d','/c','call',program]:start===0?['--settings',JSON.stringify({statusLine:{type:'command',command:'node '+JSON.stringify(path.join(__dirname,'status.cjs').replaceAll('\\','/'))}})]:[],{cwd:process.cwd(),cols,rows,env:{...process.env,TERM:'xterm-256color'}})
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
 }else require('node:child_process').spawn(browser,['--app='+origin+'/#'+token,'--start-maximized'],{stdio:'ignore'}).unref()
})





