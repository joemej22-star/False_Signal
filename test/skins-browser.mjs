// Optional real-browser smoke test of the Locker and model asset loading.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { createServer } from '../server.js'
import assert from 'node:assert/strict'
const {server,wss,rooms}=createServer()
server.listen(0,'127.0.0.1')
await once(server,'listening')
let browser
try {
  browser=await chromium.launch({
    ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}),
    headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist','--disable-dev-shm-usage','--no-sandbox']
  })
  const page=await browser.newPage({viewport:{width:1060,height:850}})
  if (process.env.NO_WEBGL === '1') await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') return null
      return original.call(this, type, ...args)
    }
  })
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE',e.message)})
  const origin='http://127.0.0.1:'+server.address().port
  await page.goto(origin,{waitUntil:'domcontentloaded'})
  await page.locator('nav [data-action=locker]').click({timeout:30000})
  assert.equal(await page.locator('[data-skin-card]').count(),31)
  await page.locator('#skinSearch').fill('banana')
  assert.equal(await page.locator('[data-skin-card]:visible').count(),1)
  if (process.env.NO_WEBGL === '1') await page.locator('[data-action="skin:banana"]').evaluate(el=>el.click())
  else await page.locator('[data-action="skin:banana"]').click({timeout:30000})
  console.log('selected',await page.locator('#skin').inputValue())
  assert.equal(await page.locator('#skin').inputValue(),'banana')
  const served=await page.request.get(origin+'/assets/skins/banana.glb')
  assert.equal(served.status(),200)
  assert.equal(served.headers()['content-type'],'model/gltf-binary')
  const result=await page.evaluate(async()=>{
    const m=await import('/models.js')
    await m.loadSkin('banana')
    const g=m.outfit('#333',0,false,true,'banana')
    return {loaded:m.skinReady('banana'), generated:g.userData.generatedSkin, grip:!!g.getObjectByName('RightGrip')}
  })
  assert.deepEqual(result,{loaded:true,generated:true,grip:true})
  assert.equal(errors.length,0,errors.join('\n'))
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('nav [data-action=locker]').click()
  assert.equal(await page.locator('#skin').inputValue(),'banana')
  console.log('Locker: 31 choices, search, GLB delivery, articulated model and persisted selection passed')
} finally {
  await browser?.close()
  for(const r of rooms.values())r.close()
  wss.close()
  server.closeAllConnections()
  server.close()
}
