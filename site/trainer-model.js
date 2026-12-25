(() => {
  "use strict";
  const total = 12, seconds = 10;
  const version = "paired-search-v1";
  const inputMapping = "raw-camera-v1";
  const games = Object.freeze({
    valorant: Object.freeze({label: "VALORANT", example: "0.35", yaw: 0.07}),
    cs2: Object.freeze({label: "CS2", example: "1.2", yaw: 0.022})
  });
  function physicalSettings(game, dpi, sens) {
    if (!Object.hasOwn(games, game) || !Number.isSafeInteger(dpi) || dpi <= 0 || !Number.isFinite(sens) || sens <= 0) return null;
    const edpi = dpi * sens;
    return {edpi, cm360: 360 * 2.54 / (edpi * games[game].yaw)};
  }
  const SCENARIOS = Object.freeze(["flick", "micro", "track"]);
  const finite = Number.isFinite;
  const clip = (x, a, b) => Math.max(a, Math.min(b, x));
  const mean = list => list.reduce((a,b)=>a+b,0)/list.length;
  const round = n => Math.round(n*10)/10;
  const validBase = b => !!b && b.inputMapping===inputMapping && !b.device && Object.hasOwn(games,b.game)
    && Number.isSafeInteger(b.dpi) && b.dpi>0 && b.dpi<=100000 && finite(b.sens) && b.sens>=0.001 && b.sens<=100;

  // Equal relative changes have equal distances in log space. Clamp to the
  // form's limits and round proposed settings before they ever reach the arena.
  function initial(base) {
    const width=Math.log(base.fine?1.14:1.60);
    return {lo:Math.max(Math.log(0.001/base.sens),-width),hi:Math.min(Math.log(100/base.sens),width),center:0,direction:0};
  }
  function numberAt(base,x) {
    if(Math.abs(x)<1e-10)return base.sens;
    const raw=clip(base.sens*Math.exp(x),0.001,100);
    const digits=Math.max(base.game==="valorant"?3:4, 3-Math.floor(Math.log10(base.sens))-1);
    return clip(Number(raw.toFixed(digits)),0.001,100);
  }
  function interval(base,bounds=initial(base)) {
    return [numberAt(base,bounds.lo),numberAt(base,bounds.hi)];
  }
  function trialIssue(s,m) {
    if(!SCENARIOS.includes(s) || !m || m.inputMode!=="locked" || m.inputMapping!==inputMapping)
      return "请用鼠标重新开始。";
    if(!finite(m.activeMs) || m.activeMs<seconds*1000-2 || m.activeMs>seconds*1000+2)
      return "本轮计时不完整。";
    if(!Number.isSafeInteger(m.moves) || m.moves<1 || !finite(m.movementPx) || m.movementPx<=0)
      return "请移动鼠标瞄准。";
    if(s==="track"){
      if(m.moves<3 || m.movementPx<30 || !finite(m.onTargetMs) || m.onTargetMs<=0 || m.onTargetMs>m.activeMs+1)
        return "请让准星跟住圆靶。";
    }else if(!Number.isSafeInteger(m.shots) || !Number.isSafeInteger(m.hits) || m.hits<1 || m.shots<2 || m.hits>m.shots){
      return "至少点击两次，命中一次。";
    }
    return "";
  }
  function quality(r) {
    const m=r.metrics;
    return r.scenario==="track"?m.onTargetMs/m.activeMs:m.hits/m.shots*m.hits*1000/m.activeMs;
  }
  function sparse(r) {
    const m=r.metrics;
    return r.scenario==="track"?m.onTargetMs<250 || m.movementPx<80:m.hits<2 || m.shots<4;
  }
  // Compare only matched runs. A 1–5 comfort rating contributes up to 60 points.
  function compare(a,b) {
    const best=Math.max(quality(a),quality(b));
    return [a,b].map(r=>{
      const performance=quality(r)/best*100;
      return {sens:r.sens,comfort:r.comfort,performance,score:15*(r.comfort-1)+0.4*performance};
    });
  }
  function hint(r) {
    if(r.bias!=null)return r.bias;
    const {shortShots=0,longShots=0,firstShots=0}=r.metrics;
    if(r.scenario==="track" || firstShots<3 || Math.abs(shortShots-longShots)<Math.max(2,firstShots*.30))return 0;
    return Math.sign(shortShots-longShots);
  }
  function trim(bounds,anchor,share,lean) {
    const span=(bounds.hi-bounds.lo)*share;
    const lo=clip(anchor-span*(0.5-0.29*lean),bounds.lo,bounds.hi-span);
    return {lo,hi:lo+span,center:anchor,direction:lean};
  }
  // The first run tells us which side to probe. Prefer direct feedback,
  // otherwise follow systematic first-shot misses or the less explored side.
  function probe(base,bounds,a,coin) {
    const sign=hint(a);
    const x=Math.log(a.sens/base.sens);
    const updated=trim(bounds,x,sign?0.83:0.95,sign);
    const left=x-updated.lo,right=updated.hi-x;
    const fallback=Math.abs(right-left)<1e-7?coin:Math.sign(right-left);
    let dir=sign || bounds.direction || fallback;
    if((dir>0?right:left)<(left+right)*0.18)dir=fallback;
    const reach=dir>0?right:left;
    // A comfortable accurate run needs a smaller change than a poor one.
    const accuracy=a.scenario==="track"?quality(a):a.metrics.hits/a.metrics.shots;
    const confidence=0.6*(a.comfort-1)/4+0.4*accuracy;
    const distance=reach*(a.bias===0?0.42:0.70-0.20*confidence);
    let next=numberAt(base,x+dir*distance);
    if(next===a.sens)next=numberAt(base,right>=left?updated.hi:updated.lo);
    return {bounds:updated,next};
  }
  function narrow(base,bounds,a,b) {
    const [sa,sb]=compare(a,b);
    const delta=sb.score-sa.score;
    const dir=Math.sign(b.sens-a.sens);
    const both=hint(a)&&hint(a)===hint(b)?hint(a):0;
    const favorsB=both===dir || (b.bias===0 && hint(a)===dir);
    const winner=(delta>2 || (Math.abs(delta)<=2 && favorsB))?b:a;
    const x=Math.log(winner.sens/base.sens);
    const straddled=hint(a)===dir && hint(b)===-dir;
    const lean=straddled?(winner===a?dir:-dir):both || hint(winner)
      || (Math.abs(delta)<=2?0:delta>0?dir:-dir);
    const next=trim(bounds,x,straddled?0.48:0.65,lean);
    // On a close call also explore the untested side on the following pair.
    if(!lean)next.direction=-dir;
    return next;
  }
  function finalists(base,bounds,a,b) {
    const anchor=numberAt(base,bounds.center);
    const {lo,hi,center}=bounds;
    const direction=bounds.direction || Math.sign(hi+lo-2*center) || 1;
    const previous=a.sens===anchor?b:a;
    const reverse=hint(a) && hint(b) && hint(a)!==hint(b);
    // If the two measurements bracket the user's preference, bisect them.
    let candidate=reverse?clip((center+Math.log(previous.sens/base.sens))/2,lo,hi):
      center+direction*(hi-lo)*0.34;
    if(Math.abs(clip(candidate,lo,hi)-center)<0.16*(hi-lo)){
      candidate=center+Math.sign(hi+lo-2*center || 1)*(hi-lo)*0.32;
    }
    let second=numberAt(base,clip(candidate,lo,hi));
    if(second===anchor)second=numberAt(base,hi-center>center-lo?hi:lo);
    if(second===anchor)second=previous.sens;
    return [anchor,second].sort((x,y)=>x-y);
  }
  function seedFor(seed,pair) {
    let x=(seed^Math.imul(0x9e3779b9,pair+1))>>>0;
    x=Math.imul(x^(x>>>16),0x7feb352d);
    return (x^(x>>>15))>>>0;
  }
  function trial(base,seed,index,sens,bounds,scenario) {
    const pair=Math.floor(index/2);
    return {scenario,seed:seedFor(seed,pair),index,sens,factor:sens/base.sens,range:interval(base,bounds)};
  }
  function matches(r,t) {
    if(!r || r.sens!==t.sens || r.scenario!==t.scenario || r.factor!==t.factor
        || !Number.isInteger(r.comfort) || r.comfort<1 || r.comfort>5
        || ![null,0,1,-1].includes(r.bias??null) || trialIssue(t.scenario,r.metrics))return false;
    const m=r.metrics;
    return m.scenario===r.scenario && m.factor===t.factor
      && [m.medianAcquireMs,m.meanErrorRadii,m.pathEfficiency].every(n=>n==null || (finite(n) && n>=0))
      && [m.firstShots,m.shortShots,m.longShots].every(n=>n==null || (Number.isSafeInteger(n) && n>=0));
  }
  // Replay instead of storing mutable optimizer state. A retry, reload or invalid
  // sample cannot advance the search. Both runs in a pair use the same target seed.
  function progress({base,seed,records,version:v}) {
    if(v!==version || !validBase(base) || !Number.isInteger(seed) || !Array.isArray(records) || records.length>total)return null;
    let bounds=initial(base);
    const ranges=[interval(base,bounds)],trials=[];
    function consume(scene,sens,window) {
      const t=trial(base,seed,trials.length,sens,window,scene);
      const r=records[trials.length];
      if(!r || !matches(r,t))return null;
      trials.push(t);
      return r;
    }
    function pending(scene,sens,window,finals) {
      if(trials.length!==records.length)return null;
      return {ranges,trials,finals,next:trial(base,seed,trials.length,sens,window,scene)};
    }
    for(const scene of SCENARIOS){
      const anchor=numberAt(base,bounds.center);
      const a=consume(scene,anchor,bounds);
      if(!a)return pending(scene,anchor,bounds);
      const p=probe(base,bounds,a,seed&1?1:-1);
      const b=consume(scene,p.next,p.bounds);
      if(!b)return pending(scene,p.next,p.bounds);
      bounds=narrow(base,p.bounds,a,b);
      ranges.push(interval(base,bounds));
    }
    const finals=finalists(base,bounds,records[4],records[5]);
    if(finals[0]===finals[1])return null;
    // Counterbalance order in the three final pairs to reduce practice effects.
    for(const scene of ["micro","flick","track"]){
      const order=((seed&1)+trials.length/2)%2===0?finals:[...finals].reverse();
      for(const sens of order)if(!consume(scene,sens,bounds))return pending(scene,sens,bounds,finals);
    }
    return {ranges,trials,finals,next:null};
  }
  function analyze(session) {
    const state=progress(session);
    if(!state || state.next)return null;
    const {base,records}=session;
    const scenarios=SCENARIOS.map(id=>{
      const pair=records.slice(6).filter(r=>r.scenario===id).sort((a,b)=>a.sens-b.sens);
      const results=compare(...pair).map((r,i)=>({...r,metrics:pair[i].metrics}));
      const best=results[1].performance>results[0].performance?1:0;
      return {id,results,best:Math.abs(results[0].performance-results[1].performance)<0.05?null:results[best],
        comfort:mean(results.map(r=>r.comfort)),retention:Math.min(...results.map(r=>r.performance))};
    });
    const profiles=state.finals.map((sens,i)=>{
      const tests=scenarios.map(s=>s.results[i]);
      return {sens,factor:sens/base.sens,comfort:mean(tests.map(t=>t.comfort)),
        performance:round(mean(tests.map(t=>t.performance))),score:round(mean(tests.map(t=>t.score))),
        ...physicalSettings(base.game,base.dpi,sens)};
    });
    const tie=Math.abs(profiles[0].score-profiles[1].score)<=2;
    const winner=tie?Number(Math.abs(Math.log(profiles[1].factor))<Math.abs(Math.log(profiles[0].factor))):
      Number(profiles[1].score>profiles[0].score);
    const recommended=profiles[winner];
    const ordered=[...scenarios].sort((a,b)=>b.comfort-a.comfort);
    const stable=[...scenarios].sort((a,b)=>b.retention-a.retention);
    return {...state,profiles,scenarios,recommended,tie,sparse:records.some(sparse),
      smoothest:ordered[0].comfort>ordered[1].comfort?ordered[0].id:null,
      steady:stable[0].retention-stable[1].retention>=5?stable[0].id:null};
  }
  window.TrainerModel=Object.freeze({games,inputMapping,version,total,seconds,SCENARIOS,validBase,
    physicalSettings,interval,trialIssue,progress,analyze});
})();
