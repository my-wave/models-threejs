// Browser acceptance checks + one screenshot set per delivery stage.
//   npm run build && npm i --no-save playwright && npx playwright install chromium
//   node tests/browser.cjs
const path = require("path");
const { chromium } = require("playwright");
const OUT = path.join(__dirname, "..", "docs", "stages");

async function acceptance(p, run) {
  // A. sights vs impacts, using the REAL front blade geometry
  const a = await p.evaluate(() => {
    const g = window.__mh, out = [];
    for (const [d, x] of [[10,-1.5],[25,0],[50,2.2]]) {
      g.weapon.state='ready'; g.weapon.chamber='live'; g.player.set(0,1.65,0); g.yaw = -Math.atan(x/d); g.pitch=0; g.aimHeld=true;
      for (let i=0;i<240;i++) g.step(1/60,1/60,false);
      g.view.group.updateMatrixWorld(true);
      const top = (name) => { let best=null; g.view.rifle.parts[name].traverse(m => { if (!m.isMesh) return; const q=m.geometry.attributes.position; for (let i=0;i<q.count;i++){ const v=g.camera.position.clone().fromBufferAttribute(q,i); const w=v.clone().applyMatrix4(m.matrixWorld); const local=g.view.root.worldToLocal(w.clone()); if (!best||local.y>best.y+1e-6) best={y:local.y,w}; } }); const n=best.w.clone().project(g.camera); return [ +(n.x*640).toFixed(2), +(n.y*360).toFixed(2) ]; };
      const blade = top('GEO_Front_Sight_Post');
      g.fire(); out.push({d, bladeTopPixelsFromCentre: blade, hit: g.lastHit});
    }
    g.aimHeld=false; return out;
  });
  console.log(JSON.stringify(a));
  // B. near plane at several aspect ratios through aim, fire, reload
  for (const [w,h] of [[500,1000],[1024,768],[1280,720],[2560,720]]) {
    await p.setViewportSize({width:w,height:h});
    await p.waitForTimeout(300);
    const m = await p.evaluate(() => {
      const g=window.__mh; let min=Infinity, n=0; g.camera.aspect = innerWidth/innerHeight;
      g.weapon.state='ready'; g.weapon.chamber='live';
      const tick=(k,every=2)=>{ for(let i=0;i<k;i++){ g.step(1/60,1/60,false); if(i%every===0){ min=Math.min(min,g.closestVisibleDepth()); n++; } } };
      for (const aim of [false,true]) { g.aimHeld=aim; tick(30); g.fire(); tick(30,1); g.key('KeyR'); tick(150); }
      g.aimHeld=false; return [innerWidth, innerHeight, +(min*100).toFixed(2), n];
    });
    console.log('aspect', JSON.stringify(m), 'min visible depth cm (near = 1 cm)');
  }
  await p.setViewportSize({width:1280,height:720}); await p.waitForTimeout(300);
  // C. 60 full cycles in the real game loop while running, turning and aiming
  const c = await p.evaluate(() => {
    const g=window.__mh; let seed=3; const r=()=>(seed=(seed*16807)%2147483647)/2147483647;
    g.weapon.refill(); g.weapon.state='ready'; g.weapon.chamber='live';
    const start=g.weapon.fired; const base=g.weapon.total-g.weapon.accounted(); let bad=0, frames=0, stuck=0, cpu=0, lost=0, inRifle=0, samples=0;
    const inv = g.view.root.quaternion.clone(), wp=g.player.clone(), wq=g.view.root.quaternion.clone(), sc=g.player.clone();
    for (let n=0;n<60;n++) {
      let t=0; g.fire();
      while (g.weapon.state!=='ready' && t<900) {
        if (t%9===0) { g.keys.clear(); g.keys.add(['KeyW','KeyA','KeyS','KeyD'][Math.floor(r()*4)]); g.aimHeld = r()<0.4; }
        if (t%5===0) { g.yaw += (r()-0.5)*2.2; g.pitch=(r()-0.5)*2.4; }
        if (g.weapon.state==='spent'||g.weapon.state==='open') g.key('KeyR');
        const a=performance.now(); g.step(1/60,1/60,false); cpu+=performance.now()-a; frames++; t++;
        g.view.root.matrixWorld.decompose(wp,wq,sc); inv.copy(wq).invert();
        for (const k of g.sim.casings) { samples++; const q=k.pos; if (q.y<-0.001||Math.abs(q.x)>7.001||q.z>6.001||q.z<-56.001) bad++; if (g.sim.rifleHit(q.clone().sub(wp).applyQuaternion(inv), -0.002)) inRifle++; }
        if (g.weapon.accounted()+base!==g.weapon.total) lost++;
      }
      if (t>=900) stuck++;
    }
    g.keys.clear(); g.aimHeld=false;
    return {cycles:g.weapon.fired-start, stuck, lost, casingOutOfBounds:bad, casingInRifle:inRifle+'/'+samples, guardBounces:g.sim.guardHits, cpuMsPerFrameNoDraw:+(cpu/frames).toFixed(2)};
  });
  console.log(JSON.stringify(c));
}

async function stages(p, run) {
  const shot = (n) => p.screenshot({ path: path.join(OUT, n + ".jpg"), type: "jpeg", quality: 80 });
  const game = (fn) => p.evaluate(fn);
  const reset = () => game(() => { const g = window.__mh; g.player.set(0, 1.65, 0); g.yaw = g.pitch = 0; g.fx.list.length = 0; g.aimHeld = false; g.weapon.refill(); g.weapon.state = "ready"; g.weapon.chamber = "live"; g.weapon.lever = 0; g.weapon.cocked = 1; g.lastHit = ""; for (const c of [...g.sim.casings]) g.sim.remove(c); });
  await reset(); await run(1.2); await shot("1-rig-hip");
  await game(() => (window.__mh.aimHeld = true)); await run(0.6); await shot("3-aim-sights");
  await game(() => window.__mh.fire()); await run(1.4); await shot("4-smoke-aimed");
  await reset(); await run(1); await game(() => window.__mh.fire()); await run(1 / 60); await shot("4-muzzle-flash");
  await run(1.2); await game(() => window.__mh.keys.add("KeyD")); await run(0.8); await game(() => { window.__mh.keys.clear(); window.__mh.yaw = 0.45; }); await run(0.1); await shot("4-smoke-world-space");
  await game(() => { const g = window.__mh; g.yaw = 0; g.fx.list.length = 0; g.player.set(0, 1.65, 0); g.key("KeyR"); });
  await run(0.3); await shot("2-lever-down"); await run(0.17); await shot("5-case-ejecting"); await run(0.53); await shot("2-insert-round"); await run(0.2); await shot("2-seat-round");
  await reset(); await game(() => { const g = window.__mh; g.weapon.state = "spent"; g.weapon.chamber = "spent"; g.key("KeyC"); g.key("KeyR"); }); await run(0.47); await shot("5-colliders");
}

(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
  await p.goto("file://" + path.join(__dirname, "..", "dist", "index.html"));
  await p.waitForFunction(() => window.__mh, null, { timeout: 120000 });
  await p.evaluate(() => {
    const g = window.__mh;
    g.manual = true;
    g.locked = true;
    g.pushHud();
    window.run = (s) => { for (let i = 0; i < Math.round(s * 60); i++) g.step(1 / 60, 1 / 60, false); g.step(0.0001, 0.2, true); };
  });
  const run = (s) => p.evaluate((s) => window.run(s), s);
  await acceptance(p, run);
  await stages(p, run);
  console.log("page errors:", errors);
  await browser.close();
})();
