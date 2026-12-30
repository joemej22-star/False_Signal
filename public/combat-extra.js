import { firearms } from './arsenal.js'
// Original GoldSrc-inspired spray profiles: initial vertical rise, mid-burst
// crossover and sustained lateral oscillation. Shared by ballistic rays and HUD.
// Radians; not the original Counter-Strike recoil tables or proprietary assets.
const profiles={
  ak47:[.0061,.047,.91,1],m4a1:[.0047,.032,.76,-1],galil:[.0053,.040,.89,1],
  famas:[.0043,.030,.72,-1],aug:[.0042,.027,.69,1],sg552:[.0049,.036,.81,-1],
  smg:[.0038,.026,.70,1],tmp:[.0031,.024,.85,-1],mac10:[.0047,.040,.96,1],
  ump45:[.0044,.031,.83,-1],p90:[.0035,.034,.92,1],m249:[.0057,.054,1.05,-1],
  xm1014:[.0032,.016,.65,1],
}
const horizontal=[0,0,.04,.12,.25,.65,1,.76,.30,-.26,-.76,-1,-.65,-.16,.48,1,.72,.18,-.38]
export function sprayFor(id,index){
  if(!firearms[id]?.automatic||index<=0)return {yaw:0,pitch:0}
  const [climb,sway,rate,side]=profiles[id]||[.0038,.029,.8,1]
  const n=Math.min(28,index), phase=Math.min(horizontal.length-1,n*rate), lo=Math.floor(phase)
  const drift=horizontal[lo]+((horizontal[Math.min(lo+1,horizontal.length-1)]||0)-horizontal[lo])*(phase-lo)
  const sustain=n>18?Math.sin((n-18)*.72)*sway*.27:0
  return {pitch:Math.min(.13,climb*Math.min(n,12)+climb*.36*Math.max(0,n-12)),yaw:side*(drift*sway*Math.min(1,n/6)+sustain)}
}
export function sprayIndex(id,previous,at,now,count){
  return id===previous&&now-at<=Math.max(420,(firearms[id]?.interval||0)*1.6)?Math.min(28,(count||0)+1):0
}
