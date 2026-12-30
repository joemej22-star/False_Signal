// New original layouts. Dense route loops, two-way cross passages, no copied BSPs.
export const communityMaps=[
  {name:'Signal Freight Depot',theme:0,area:'Intermodal yard • Twilight'},
  {name:'Meridian Annex',theme:1,area:'Office and research wing • Overcast'},
  {name:'Breakwater Station',theme:2,area:'Coastal maintenance facility • Daylight'},
]
export function communityLayout(index,variant){
  const boxes=[],decor=[],switches=[],props=[],loot=[],lights=[],labels=[],spawns=[],patrol=[]
  const mat=variant===0?'metal':variant===1?'plaster':'concrete', floor=variant===0?'concrete':variant===1?'oak':'cobble'
  const b=(x,y,z,w,h,d,m=mat,k='',solid=true)=>(solid?boxes:decor).push({x,y,z,w,h,d,m,k})
  const ctrl=(type,x,y,z,name,link='')=>switches.push({type,x,y,z,name,link,id:switches.length})
  const name=(x,y,z,text,angle=0)=>labels.push({x,y,z,text,angle,w:3.3})
  const cover=(x,z,w=2,d=1.2)=>{b(x,.65,z,w,1.3,d,variant===1?'oak':'metal');b(x,1.33,z,w+.1,.08,d+.1,'edge','',false)}
  const wall=(x,z,w,d)=>b(x,1.8,z,w,3.6,d)
  b(0,-.22,0,46,.44,40,floor)
  for(const s of [-1,1]){
    b(s*23,2.25,0,.55,4.5,40.5,mat)
    b(0,2.25,s*20,46.5,4.5,.55,mat)
    // Four wings, each with at least three escape routes.
    for(const t of [-1,1]){
      wall(s*9,t*14,.35,7.2);wall(s*15,t*9,7.2,.35)
      wall(s*4,t*11,1.2,3.4)
      cover(s*16,t*15,2.2,1.45);cover(s*11,t*4,1.5,2.1)
      if(variant===0){cover(s*18,t*5,2.8,2.8);b(s*15,2.8,t*16,5,.18,4,'metal','',false)}
      if(variant===1){cover(s*16,t*4,3.7,1.1);b(s*16,3.55,t*14,7,.18,5,'oak','',false)}
      if(variant===2){b(s*17,1.65,t*12,2,3.3,.75,'concrete');cover(s*14,t*1,3.1,1.1)}
      const room=variant===0?['Loading','Dispatch','Warehouse','Platform']:variant===1?['Records','Laboratory','Office','Service']:['Pump room','Communications','Maintenance','Stores']
      name(s*14,2.8,t*10,room[(s===1?2:0)+(t===1?1:0)])
      lights.push({x:s*13,y:3.4,z:t*13,c:t===1?'warm':'cyan'})
      for(const [x,z] of [[19,17],[18,10],[8,16],[14,6],[6,6]]){
        const xx=x*s,zz=z*t
        patrol.push([xx,0,zz]);if(x!==6)spawns.push([xx,0,zz])
      }
      loot.push([s*18,0,t*16],[s*8,0,t*7]);props.push([s*18,.55,t*13,'crate'])
    }
    wall(s*5,0,.4,5)
    // Narrow, offset, destructible inspection window.
    b(s*9,1.75,0,.1,1.7,2.4,'glass','glass'+s)
    b(s*9,.44,0,.32,.88,2.4,mat)
    cover(s*3,5,2,1.6)
    patrol.push([s*2,0,-5],[s*5.5,0,6],[s*16,0,0],[s*20,0,0])
  }
  // Central scanner and ordinary doors are visible, not single-route choke points.
  ctrl('test',0,.95,0,'Integrity tester')
  b(-1.45,1.35,0,.24,2.7,.38,'metal');b(1.45,1.35,0,.24,2.7,.38,'metal');b(0,2.75,0,3.2,.22,.4,'metal')
  name(0,2.8,.28,'INTEGRITY SCAN')
  for(const s of [-1,1]){
    b(0,1.5,s*12,2.4,3,.22,'metal','door'+s)
    ctrl('door',0,1.25,s*12,'Service door','door'+s)
    wall(s*3.1,s*12,3.5,.35)
    patrol.push([0,0,s*16],[0,0,s*8],[s*3.2,0,s*15])
  }
  // Hidden access is optional: both escape lanes remain open.
  b(0,1.55,-18.5,2.8,3.1,.25,'metal','hidden')
  ctrl('secret',0,1.2,-18.5,'Service panel','hidden')
  name(0,2.75,18,'OPERATIONS')
  patrol.push([0,0,5],[0,0,-5],[0,0,18],[0,0,-17])
  loot.push([0,0,8],[0,0,-8])
  spawns.unshift([0,0,16.4]); // 17 dispersed spawns; player cap remains 16.
  return {index,community:true,boxes,decor,switches,props,loot,lights,labels,spawns,patrol}
}
