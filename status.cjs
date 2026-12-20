const d=JSON.parse(require('fs').readFileSync(0,'utf8'))
const c=d.context_window
const parts=[d.model?.display_name]
if(c?.used_percentage!=null)parts.push('Ctx '+c.used_percentage+'% used')
for(const [key,label] of [['five_hour','5h'],['seven_day','Week']]){
 const v=d.rate_limits?.[key]
 if(v?.used_percentage!=null)parts.push(label+' '+Math.round(100-v.used_percentage)+'% left @'+v.resets_at)
}
console.log(parts.join(' · '))
