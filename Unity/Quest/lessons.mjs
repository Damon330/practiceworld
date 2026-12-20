import {mkdirSync,writeFileSync} from 'node:fs'
import {visits} from '../../dist/field-visit.js'
import {facilityStops} from '../../dist/advanced-facility.js'
const dir=process.argv[2]
const topics=visits.map(([id,title,target,pattern,lesson])=>{
 const s=facilityStops.find(stop=>stop.id===target)
 if(!s && target!=='rack') throw Error(target)
 return {
   id,title,target,pattern:pattern.source,lesson,
   x:s?-s.stand[0]:0,z:s?.stand[1]??0,
   pointX:s?-(s.pointX??s.x):0,pointY:s?.height??1.3,pointZ:s?.z??0
 }
})
mkdirSync(dir,{recursive:true})
writeFileSync(dir+'/SiteVisit.json', JSON.stringify({topics}))
