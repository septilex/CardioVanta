// Replay the reviewed Stage 0 absolute cameras and cut planes on the production Explorer.
import {readFileSync, writeFileSync, mkdirSync} from "node:fs";
const {chromium} = (await import(process.env.PLAYWRIGHT ?? "playwright-core")).default;
const root = "docs/living-heart/";
const out = root + "stage-1/";
mkdirSync(out, {recursive:true});
const before = JSON.parse(readFileSync(root+"before/cameras.json"));
const base = process.argv[2]+"/explorer?review=1";
const browser = await chromium.launch({executablePath: process.env.BRAVE, headless:true,
  args:["--enable-gpu","--use-angle=d3d11","--force_high_performance_gpu","--disable-backgrounding-occluded-windows"]});
const probe = readFileSync("docs/explorer-performance/measure.mjs","utf8").match(/function probe\(\) \{[\s\S]*?\n\}/)[0];
const cameras = {};
async function open(width,height,dpr) {
  const p = await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr,reducedMotion:"reduce"});
  p.on("pageerror",e=>console.error(e.message));
  p.on("console",m=>{if(m.type()==="error")console.error(m.text().slice(0,1500))});
  await p.addInitScript({content:"("+probe+")()"});
  await p.goto(base,{waitUntil:"domcontentloaded"});
  await p.waitForFunction(()=>document.querySelector(".ux-viewport")?.dataset.viewerState==="ready",null,{timeout:90000});
  await p.waitForTimeout(2200);
  return p;
}
try {
  const p = await open(...before.viewport, before.dpr);
  await p.addStyleTag({content:".ha { display:none!important } .ux-stage-wrap > :not(.ux-viewport), .ux-viewport > :not(.ux-stage) { visibility:hidden !important }"});
  await p.evaluate(()=>window.__hxReview.select(null));
  for (const [name,view] of Object.entries(before.shots)) {
    if(process.argv[3] && !process.argv.slice(3).includes(name))continue;
    await p.evaluate(({cut,clip,group})=>{
      const e=window.__hxReview;
      if(cut){
        const f=e.frameOf(cut);
        f.normal=clip.slice(0,3).map(x=>-x);
        f.pointM=f.normal.map(x=>x*clip[3]);
      }
      e.setCut(cut??null);
      if(group){
        e.setGroup(group);
        for(const [id,part] of e.parts)part.group.traverse(o=>{if(o.isMesh)o.layers.set(group.includes(id)?0:30)});
      }
    },view);
    await p.waitForTimeout(450);
    await p.evaluate(({position,target})=>window.__hxReview.setCamera(target,position),view);
    await p.waitForTimeout(520);
    await p.waitForFunction(()=>document.querySelector(".ux-stage").dataset.camera==="rest");
    const data = await p.evaluate(async(sample)=>{
      const e=window.__hxReview,m=window.__m,k=m.frames.length;
      if(sample)for(let i=0;i<8;i++){e.turn(i%2?-.7:.7);await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)}
      return {position:e.camera.position.toArray(),target:e.controls.target.toArray(),fov:e.camera.fov,aspect:e.camera.aspect,
        clip:e.cut?.isActive?[...e.cut.plane.normal.toArray(),e.cut.plane.constant]:null,
        orbitWork:m.frames.slice(k).filter(f=>f[2]>0).map(f=>[f[2],Math.round(f[3])])};
    },!!view.orbitWork);
    for(const key of ["position","target","clip"])if(view[key]?.some((v,i)=>Math.abs(v-data[key][i])>1e-6))throw Error(name+" "+key+" "+JSON.stringify(data));
    await p.waitForTimeout(400);
    await p.locator(".ux-stage").screenshot({path:out+name+".png"});
    console.log(name,data.orbitWork[0]??"");
    cameras[name]=data;
  }
  await p.close();
  if(!process.argv[3])writeFileSync(out+"cameras.json",JSON.stringify(cameras,null,2)+"\n");
  if(!process.argv[3] || process.argv.slice(3).includes("selected-lv")){
    const q = await open(1920,1080,1);
    await q.locator('#ux-tree [data-structure-id="left-ventricle"]').first().click();
    await q.mouse.move(1580,745);
    await q.waitForTimeout(1400);
    if(await q.locator(".ha-later").isVisible())await q.locator(".ha-later").click();
    await q.mouse.move(1592,900);
    await q.waitForTimeout(650);
    await q.screenshot({path:out+"selected-lv.png"});
  }
} finally { await browser.close() }
