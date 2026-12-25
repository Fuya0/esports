(function () {
  "use strict";

  const model=window.TrainerModel;
  const {seconds,total,games,inputMapping,version}=model;
  const historyKey="playbook.lab.adaptive.v1";
  const baselineKey="playbook.lab.baseline.v1";
  const draftKey=()=>"playbook.lab.adaptive.active.v1."+base.game;
  const fallbackDrafts=new Map();
  const volatileReports = [];
  let shownReports = [], practiceReturn = null;
  const scenes = {
    flick: { name:"大幅转移", action:"移向远靶，瞄准后点击。", path:"M 80 136 L 201 58 L 324 149 L 465 64", dots:[[80,136],[201,58],[324,149],[465,64]] },
    micro: { name:"微调点选", action:"微移鼠标，点击小靶中心。", path:"M 179 119 L 220 94 L 255 111 L 294 81 L 331 98", dots:[[179,119],[220,94],[255,111],[294,81],[331,98]] },
    track: { name:"连续跟随", action:"跟住圆靶，无需点击。", path:"M 63 139 C 130 140 119 49 209 62 S 337 181 418 109 Q 456 77 472 63", dots:[[63,139],[209,62],[418,109],[472,63]] }
  };
  const ratingNames = ["很别扭","不太顺","一般","顺手","很顺滑"];
  const icons = {
    aim:'<circle cx="12" cy="12" r="6.5"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
    play:'<path d="M8 4.5 19 12 8 19.5z"/>',
    mouse:'<rect x="5.7" y="2.4" width="12.6" height="19" rx="6.3"/><path d="M12 4v4"/>',
    flick:'<circle cx="5.5" cy="17.5" r="2.5"/><circle cx="18.5" cy="6" r="2.5"/><path d="m8 15 8-7"/>',
    micro:'<path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5"/><path d="M12 7v10m-5-5h10"/>',
    track:'<path d="M2 16c3 0 3-10 7-10s4 12 8 12c2 0 3-5 5-6"/>',
    time:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    history:'<path d="M3 5v5h5"/><path d="M3.5 10a8.5 8.5 0 1 1 1 7M12 7v6l3 2"/>',
    back:'<path d="m15 5-7 7 7 7"/>',
    copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h2"/>',
    pause:'<path d="M8 5v14m8-14v14"/>'
  };
  const icon = name => `<svg viewBox="0 0 24 24" class="icon" aria-hidden="true">${icons[name]}</svg>`;
  const num = n => Number.isFinite(n) ? Number(n.toPrecision(8)).toString() : "—";
  const rating = n => Number.isFinite(n) ? n.toFixed(1) : "—";
  const validGame = g => Object.hasOwn(games,g);
  const finite = Number.isFinite;
  const isBase=model.validBase;
  const baselineText=b=>num(b.dpi)+" DPI · "+num(b.sens);
  const sceneAction=id=>scenes[id].action;
  const candidateText=(b,factor)=>num(b.sens*factor);
  const rangeText=pair=>pair.map(num).join(" – ");
  const blank = value => finite(value) ? value : "";
  const dateText = time => new Date(time).toLocaleString("zh-CN",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
  function load(storageName,key,fallback) {
    try { return JSON.parse(window[storageName].getItem(key)) ?? fallback; }
    catch { return fallback; }
  }
  function save(storageName,key,value) {
    try {
      if(value === null) window[storageName].removeItem(key);
      else window[storageName].setItem(key, JSON.stringify(value));
      return true;
    } catch { return false; }
  }
  function pastReports() {
    const saved=load("localStorage",historyKey,[]);
    const reports=Array.isArray(saved)?saved.filter(r=>r && finite(r.time) && model.analyze(r)):[];
    return [...volatileReports,...reports].slice(0,8);
  }
  // Keep completed mouse runs from the previous format readable without feeding
  // their scores, old timers, or draft sequence into the new search.
  function archivedReports() {
    const saved=load("localStorage","playbook.lab.reports.v1",[]);
    if(!Array.isArray(saved))return [];
    return saved.filter(r=>r && isBase(r.base) && finite(r.time) && Array.isArray(r.records)
      && r.records.length===9 && r.records.every(t=>t && Object.hasOwn(scenes,t.scenario)
        && finite(t.factor) && Number.isInteger(t.comfort) && t.metrics?.inputMapping===inputMapping
        && t.metrics.inputMode==="locked" && [t.metrics.hits,t.metrics.shots,t.metrics.activeMs,t.metrics.onTargetMs].every(finite)))
      .map(r=>({...r,archived:true,records:r.records.map(t=>({...t,sens:t.factor*r.base.sens}))}));
  }
  function readDraft(key) {
    return fallbackDrafts.has(key)?fallbackDrafts.get(key):load("sessionStorage",key,null);
  }
  function storeDraft(value,key=draftKey()) {
    if(save("sessionStorage",key,value))fallbackDrafts.delete(key);
    else fallbackDrafts.set(key,value);
  }
  function currentDraft() {
    const d=readDraft(draftKey());
    return d?.base?.game===base.game && model.progress(d)?.next ? d : null;
  }
  let root=null,arena=null,draft=null,recent=null,phase="",base,trial,latestMetrics;
  let mouseBases={},practice=false,selected=null,bias=null,demo="micro",historyAvailable=true,controller;
  function unmount() {
    destroyArena();
    controller?.abort();
    controller = null;
    root = null;
    draft = null;
    recent = null;
    phase = "";
  }
  function destroyArena() {
    if (arena) { arena.destroy(); arena=null; }
  }
  function put(html, headingFocus=false) {
    root.innerHTML = `<div class="lab-page">${html}</div>`;
    if (headingFocus) {
      const h = root.querySelector("h1");
      if (h) { h.tabIndex=-1; h.focus({preventScroll:true}); }
      root.scrollIntoView({block:"start",behavior:"instant"});
    }
  }
  const primary = (action,label,mark="play") => `<button type="button" class="lab-primary" data-lab="${action}">${icon(mark)}${label}</button>`;
  const secondary = (action,label,mark="") => `<button type="button" class="lab-secondary" data-lab="${action}">${mark ? icon(mark):""}${label}</button>`;
  function diagram(scene) {
    const s = scenes[scene];
    const [cx,cy] = s.dots.at(-1);
    const trail=s.dots.slice(0,-1).map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${scene==="micro"?4:6}" fill="#152e2e" stroke="#84dcc2" opacity="${0.42+i*0.14}"/>`).join("");
    return `<svg class="lab-plot" viewBox="0 0 540 195" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <path d="${s.path}" fill="none" stroke="#65d9b3" stroke-width="1.9" stroke-dasharray="${scene==="track"?"2 4":"5 6"}" stroke-linecap="round"/>
      ${trail}<g class="lab-beacon"><circle cx="${cx}" cy="${cy}" r="25" fill="#6ce8bf0c" stroke="#65dfb747"/><circle cx="${cx}" cy="${cy}" r="15" fill="#58dcad19" stroke="#79ebbd"/><circle cx="${cx}" cy="${cy}" r="5" fill="#9ff4d7"/>
      <path d="M${cx-31} ${cy}h8m46 0h8M${cx} ${cy-31}v8m0 46v8" stroke="#82ead1"/></g></svg>`;
  }
  function demoPanel() {
    return `<section class="lab-preview lab-panel"><div class="lab-panel-head"><h2>热身</h2><span>${icon("time")}${seconds} 秒</span></div>
      <div class="lab-visual"><div class="lab-gridlines"></div><div class="lab-visual-title"><h3>${scenes[demo].name}</h3></div>
      ${diagram(demo)}<button type="button" class="lab-try" data-lab="warmup"><span>${icon("play")}开始热身</span></button></div>
      <div class="lab-scenes" aria-label="预览训练情境">${Object.entries(scenes).map(([id,s])=>`<button type="button" data-scene="${id}" aria-pressed="${id===demo}">${icon(id)}${s.name}</button>`).join("")}</div>
      <p class="lab-demo-instruction">${sceneAction(demo)}</p></section>`;
  }
  function setup() {
    phase="setup"; practice=false; practiceReturn=null; destroyArena();
    draft=currentDraft();
    shownReports=[...pastReports(),...archivedReports()].slice(0,8);
    put(`<div class="lab-intro lab-setup-heading"><h1>灵敏度实验室</h1><span class="lab-estimate">${icon("time")}12 轮 · 约 3 分钟</span></div>
      ${draft?`<div class="lab-resume"><span>${games[base.game].label} · ${baselineText(draft.base)}<small>${draft.records.length}/${total} 轮${draft.pending?" · 待评分":""}${fallbackDrafts.has(draftKey())?" · 刷新后失效":""}</small></span>${secondary("restore","继续","play")}</div>`:""}
      <div class="lab-layout"><div id="lab-demo">${demoPanel()}</div><form id="lab-form" class="lab-form lab-panel">
      <div class="lab-panel-head"><h2>${icon("mouse")}${base.fine?"精细盲测":"自适应盲测"}</h2><span>鼠标原始输入</span></div>
      <fieldset><legend>游戏</legend><div class="lab-game-options">${Object.entries(games).map(([id,g])=>`<label><input type="radio" name="lab-game" value="${id}" ${base.game===id?"checked":""}><span>${g.label}</span></label>`).join("")}</div></fieldset>
      <div class="lab-fields"><label for="lab-dpi">鼠标 DPI<input id="lab-dpi" type="number" inputmode="numeric" required step="1" min="1" max="100000" value="${blank(base.dpi)}" placeholder="如 800"></label>
      <label for="lab-sens">游戏内灵敏度<input id="lab-sens" type="number" inputmode="decimal" required step="any" min="0.001" max="100" value="${blank(base.sens)}" placeholder="如 ${games[base.game].example}"></label></div>
      <output id="lab-physical" for="lab-dpi lab-sens" aria-live="polite"></output>
      <div class="lab-method-steps"><span>6 轮收窄范围</span><i></i><span>6 轮交叉验证</span></div>
      <div class="lab-form-actions"><button type="submit" name="go" value="test" class="lab-primary">${icon("play")}${base.fine?(draft?"新建细测":"开始细测"):draft?"重新盲测":"开始盲测"}</button>
      <button type="button" data-lab="warmup" value="practice" class="lab-secondary">先试手感</button></div>
      </form></div>
      ${shownReports.length?`<section class="lab-history"><h2>${icon("history")}历史报告</h2><div>${shownReports.map((r,i)=>`<button type="button" data-report="${i}"><span>${games[r.base.game].label}<small>${dateText(r.time)}</small></span><span>${baselineText(r.base)}<b>${r.archived?"旧版记录":"推荐 "+num(model.analyze(r).recommended.sens)}</b></span></button>`).join("")}</div></section>`:""}`);
    updatePhysical();
  }
  function formSettings() {
    const form=root.querySelector("#lab-form");
    const game=form.querySelector('[name="lab-game"]:checked').value;
    const b={game,dpi:form.querySelector("#lab-dpi").valueAsNumber,sens:form.querySelector("#lab-sens").valueAsNumber,inputMapping};
    if(base.fine && b.sens===base.sens && b.dpi===base.dpi)b.fine=true;
    return isBase(b)?b:null;
  }
  function updatePhysical() {
    const out=root.querySelector("#lab-physical");
    if(!out)return;
    const b=formSettings();
    out.hidden=!b;
    if(!b){out.textContent="";return;}
    const p=model.physicalSettings(b.game,b.dpi,b.sens);
    out.innerHTML=`<strong>${p.cm360.toFixed(2)} cm</strong> / 360° <span>${num(p.edpi)} eDPI</span>`;
  }
  function rememberSettings() {
    const saved = load("localStorage",baselineKey,{});
    const remembered={last:base.game};
    for(const id of Object.keys(games))if(isBase(saved?.[id]))remembered[id]=saved[id];
    if(isBase(base)){
      mouseBases[base.game]=base;
      remembered[base.game]={game:base.game,dpi:base.dpi,sens:base.sens,inputMapping};
    }
    save("localStorage",baselineKey,remembered);
  }
  function begin(warmup,event) {
    if(!root.querySelector("#lab-form").reportValidity())return;
    const selection=formSettings();
    if(!selection)return;
    base=selection; rememberSettings(); syncLink(); practice=warmup; selected=null; latestMetrics=null;
    if(warmup) {
      trial={scenario:demo,factor:1,seed:5468,index:0};
      startRound(event);
      return;
    }
    startSearch();
  }
  function startSearch(){
    const seed=new Uint32Array(1);
    crypto.getRandomValues(seed);
    draft={version,base,seed:seed[0],records:[]};
    storeDraft(draft);
    trial=model.progress(draft).next;
    readyScreen();
  }
  function phaseName(index) {
    return index<6?"范围搜索":"交叉验证";
  }
  function counter() {
    if(practiceReturn)return "试用推荐档 · "+candidateText(base,trial.factor);
    return practice?"基准热身":`${phaseName(trial.index)} · ${trial.index+1} / ${total}`;
  }
  function exitLabel() {
    if(practiceReturn)return "返回报告";
    if(practice)return "返回设置";
    return fallbackDrafts.has(draftKey())?"返回设置":"暂存并退出";
  }
  function stepHead() {
    return `<div class="lab-round-top">${secondary("setup",exitLabel(),"back")}<span>${games[base.game].label} · ${num(base.dpi)} DPI${practice?" · "+candidateText(base,trial.factor):""}</span></div>
      <div class="lab-round-title"><div><small>${counter()}</small><h1>${scenes[trial.scenario].name}</h1></div><span>${icon("time")}${seconds} 秒</span></div>
      ${!practice && fallbackDrafts.has(draftKey())?'<p class="lab-round-tip">进度仅保留到刷新前。</p>':""}
      ${practice?"":`<div class="lab-progress" aria-label="共${total}轮，当前第${trial.index+1}轮">${Array.from({length:total},(_,i)=>`<i class="${i===trial.index?"current":i<trial.index?"done":""}"></i>`).join("")}</div>`}`;
  }
  function readyScreen() {
    destroyArena(); phase="ready"; selected=null; bias=null; latestMetrics=null;
    put(`${stepHead()}<section class="lab-ready lab-panel"><div class="lab-ready-art">${diagram(trial.scenario)}</div><div>
      ${!practice?`<small>${trial.index<6?`搜索范围 ${rangeText(trial.range)}`:"两组候选 · 同场景对照"}</small>`:""}
      <h2>${sceneAction(trial.scenario)}</h2>
      ${primary("start",practice?"开始热身":"开始本轮")}
      <p class="lab-footnote">移动开始计时 · Esc 暂停</p></div></section>`,true);
  }
  function stopForSetup() {
    destroyArena();
    if(practiceReturn){
      base=practiceReturn;
      practiceReturn=null;
      practice=false;
      reportScreen();
      return;
    }
    if(!practice && draft && phase==="rating" && latestMetrics) {
      draft.pending={metrics:latestMetrics,selected,bias};
      storeDraft(draft);
    }
    setup();
  }
  function restoreDraft() {
    const saved=currentDraft();
    if(!saved){setup();return;}
    base=saved.base;draft=saved;practice=false;trial=model.progress(draft).next;
    syncLink();
    if(saved.pending?.metrics && saved.pending.metrics.scenario===trial.scenario && saved.pending.metrics.factor===trial.factor){
      latestMetrics=saved.pending.metrics;
      selected=Number.isInteger(saved.pending.selected) && ratingNames[saved.pending.selected-1]?saved.pending.selected:null;
      bias=[-1,0,1].includes(saved.pending.bias)?saved.pending.bias:null;
      ratingScreen();
    }else readyScreen();
  }
  function settingsLink() {
    const link=new URL(location.href);
    const params=new URLSearchParams({game:base.game,device:"mouse",scene:demo});
    if(isBase(base)){
      if(base.fine && !practiceReturn)params.set("mode","fine");
      params.set("dpi",base.dpi);
      params.set("sens",practiceReturn?num(base.sens*trial.factor):base.sens);
    }
    if(practiceReturn)params.set("scene",trial.scenario);
    link.hash="/trainer?"+params;
    return link.href;
  }
  function syncLink() {
    const url=settingsLink();
    if(location.href!==url)window.history.replaceState(window.history.state,"",url);
  }
  function startRound(event) {
    phase="active";
    const scene=scenes[trial.scenario];
    put(`<section class="lab-session" aria-label="${scene.name}训练场"><div class="lab-court"><canvas id="lab-canvas" tabindex="0" aria-label="${scene.name}训练场"></canvas>
      <div class="lab-pause-layer" hidden><div><h2 id="lab-pause-title">本轮已暂停</h2><p id="lab-pause-reason"></p>${primary("resume","继续本轮")}
      <div id="lab-input-error" hidden><a id="lab-edge-link" class="lab-secondary" hidden>用桌面 Edge 打开</a> ${secondary("copy-link","复制链接","copy")}</div></div></div></div>
      <header class="lab-session-top"><div><small>${counter()} · ${games[base.game].label}</small><h1>${scene.name}</h1></div>
        <div class="lab-session-controls"><b id="lab-countdown">${seconds} 秒</b>${secondary("setup",exitLabel(),"back")}</div></header>
      <div class="lab-hud"><div><p id="lab-status" role="status">${sceneAction(trial.scenario)}</p>
      ${practice?`<span class="lab-sweep">${base.dpi} DPI · 灵敏度 ${candidateText(base,trial.factor)} · <span id="lab-angle">水平转角 0.0°</span></span>`:""}</div>
      ${secondary("pause","暂停","pause")}</div></section>`);
    root.scrollIntoView({block:"start",behavior:"instant"});
    const canvas=root.querySelector("canvas");
    if(/Windows|Win32/i.test(navigator.userAgentData?.platform||navigator.platform)){
      const edgeLink=root.querySelector("#lab-edge-link");
      edgeLink.href="microsoft-edge:"+settingsLink();
      edgeLink.hidden=false;
    }
    const clock=root.querySelector("#lab-countdown"), angle=root.querySelector("#lab-angle");
    arena=window.createTrainerCamera(canvas,{
      game:base.game,sens:base.sens,scenario:trial.scenario,factor:trial.factor,seed:trial.seed,duration:seconds,
      onPause:reason=>showPaused(reason),
      onInputError:reason=>showPaused(reason,true),
      onStatus:message=>{const line=root?.querySelector("#lab-status");if(line)line.textContent=message;},
      onTick:tick=>{
        clock.textContent=Math.ceil(tick.remainingMs/1000)+" 秒";
        if(angle && arena)angle.textContent="水平转角 "+arena.getState().yawDeg.toFixed(1)+"°";
      },
      onDone:metrics=>{
        latestMetrics=metrics;selected=null;bias=null;
        if(!practice){draft.pending={metrics};storeDraft(draft);}
        ratingScreen();
      }
    });
    arena.start(event?.pointerType,event);
  }
  function showPaused(reason,inputError=false) {
    if(phase!=="active")return;
    phase="paused";
    root.querySelector(".lab-pause-layer").hidden=false;
    root.querySelector("#lab-pause-title").textContent=inputError?"等待原始鼠标输入":"本轮已暂停";
    root.querySelector("#lab-input-error").hidden=!inputError;
    root.querySelector("#lab-pause-reason").textContent=reason||"暂停时间不计入成绩。";
    root.querySelector('[data-lab="pause"]').hidden=true;
    root.querySelector('[data-lab="resume"]').focus({preventScroll:true});
  }
  function resumeRound(event) {
    phase="active";
    root.querySelector(".lab-pause-layer").hidden=true;
    root.querySelector('[data-lab="pause"]').hidden=false;
    arena.resume(event.pointerType,event);
  }
  function metricsText(s,m) {
    if(s==="track")return finite(m.onTargetMs)&&m.activeMs>0?`在靶 ${(m.onTargetMs/1000).toFixed(1)} 秒，占本轮 ${Math.round(100*m.onTargetMs/m.activeMs)}%`:"暂无跟随记录";
    return `命中 ${finite(m.hits)?m.hits:0} / ${finite(m.shots)?m.shots:0} 次${finite(m.medianAcquireMs)?` · 中位用时 ${Math.round(m.medianAcquireMs)} 毫秒`:""}`;
  }
  function roundTip(m) {
    if(practice)return "";
    return model.trialIssue(trial.scenario,m);
  }
  function ratingScreen() {
    phase=practice?"practice-done":"rating";destroyArena();
    const m=latestMetrics, tip=roundTip(m);
    put(`${stepHead()}<section class="lab-rating lab-panel"><div class="lab-rating-icon">${icon(trial.scenario)}</div>
      <h2>${tip?"本轮需重试":practice?"练习完成":"手感如何？"}</h2>
      <p class="lab-observation">${metricsText(trial.scenario,m)}</p>
      ${tip?`<p class="lab-round-tip">${tip}</p>`:""}
      ${practice?`<div class="lab-rating-actions">${secondary("repeat","再试一次")}${primary("setup",exitLabel(),"back")}</div>`:
        tip?`${primary("redo","重试本轮")}`:`
      <div class="lab-ratings" aria-label="本轮顺滑度">${ratingNames.map((v,i)=>`<button type="button" data-rating="${i+1}" aria-pressed="${selected===i+1}"><b>${i+1}</b><span>${v}</span></button>`).join("")}</div>
      ${trial.index<6?`<div class="lab-bias" role="group" aria-label="速度感受（选填）"><span>速度感受</span>${[1,0,-1].map((v,i)=>`<button type="button" data-bias="${v}" aria-pressed="${bias===v}">${["偏慢","合适","偏快"][i]}</button>`).join("")}</div>`:""}
      <div class="lab-rating-actions">${secondary("redo","重试本轮")}<button class="lab-primary" type="button" data-lab="next" ${selected?"":"disabled"}>${trial.index===total-1?"查看报告":"下一轮"}</button></div>`}</section>`,true);
  }
  function advance() {
    if(phase!=="rating"||!selected||!latestMetrics||roundTip(latestMetrics))return;
    draft.records.push({scenario:trial.scenario,factor:trial.factor,sens:trial.sens,metrics:latestMetrics,comfort:selected,bias});
    delete draft.pending;
    if(draft.records.length<total){
      storeDraft(draft);
      trial=model.progress(draft).next;readyScreen();return;
    }
    recent={...draft,time:Date.now()};
    const nextHistory=[recent,...pastReports()].slice(0,8);
    historyAvailable=save("localStorage",historyKey,nextHistory);
    if(historyAvailable)volatileReports.length=0;
    else {
      volatileReports.unshift(recent);
      volatileReports.splice(8);
    }
    storeDraft(null);
    draft=null;
    reportScreen();
  }
  function trail(r){
    const [lo,hi]=r.ranges[0], width=Math.max(hi-lo,1e-8);
    const rows=[...r.ranges,r.finals];
    return `<div class="lab-ranges">${rows.map(([a,b],i)=>`<div><span>${["起始","大幅转移后","微调后","跟随后","最终对照"][i]}</span><i><b style="left:${100*(a-lo)/width}%;width:${100*(b-a)/width}%"></b></i><strong>${rangeText([a,b])}</strong></div>`).join("")}</div>`;
  }
  function observation(t){
    const m=t.metrics;
    const first=(Number.isSafeInteger(m.shortShots) && Number.isSafeInteger(m.longShots) && (m.shortShots || m.longShots)) ? ` · 首发过冲 ${m.longShots} / 不足 ${m.shortShots}`:"";
    return metricsText(t.scenario,m)+first;
  }
  function comparison(r){
    return r.scenarios.map(s=>`<section class="lab-scene-result"><div>${icon(s.id)}<h3>${scenes[s.id].name}</h3></div>
      <strong>${s.best?"实测最佳 · "+num(s.best.sens):"实测持平"}</strong>
      <div class="lab-scene-scores">${s.results.map(row=>`<span class="${s.best===row?"best":""}">${num(row.sens)}<i style="--pct:${row.performance}%"></i><b>${Math.round(row.performance)}</b></span>`).join("")}</div>
      ${s.results.map(row=>`<p>${num(row.sens)} · ${metricsText(s.id,row.metrics)}</p>`).join("")}</section>`).join("");
  }
  function insights(r) {
    const p=r.recommended, b=recent.base;
    const change=Math.round((p.factor-1)*1000)/10;
    const summary=change===0?"保留原灵敏度":`${change>0?"提高":"降低"} ${Math.abs(change)}%`;
    return `<div class="lab-recommend"><div><small>${games[b.game].label} 推荐灵敏度</small><strong>${num(p.sens)}</strong><span>${num(p.edpi)} eDPI · ${p.cm360.toFixed(2)} cm / 360°</span></div>
      <div><h2>${summary}</h2><p>${r.tie?"综合分接近，优先沿用原手感。":"三种场景综合得分 "+rating(p.score)+" / 100"}${r.sparse?" 有效操作较少，建议复测。":""}</p>
      <div class="lab-recheck"><select aria-label="试用情境" id="lab-recheck-scene">${Object.entries(scenes).map(([id,s])=>`<option value="${id}" ${demo===id?"selected":""}>${s.name}</option>`).join("")}</select>
      ${primary("verify","试用推荐值")}${secondary("refine","继续细测")}</div></div></div>
      <section class="lab-report-section"><h2>最终对照</h2><div class="lab-table-wrap"><table><thead><tr><th>灵敏度</th><th>手感 / 5</th><th>实测</th><th>综合</th></tr></thead><tbody>
      ${r.profiles.map(row=>`<tr class="${row===p?"picked":""}"><th>${num(row.sens)}</th><td>${rating(row.comfort)}</td><td>${rating(row.performance)}</td><td><span class="lab-score">${rating(row.score)}<meter aria-label="综合分" min="0" max="100" value="${row.score}"></meter></span></td></tr>`).join("")}</tbody></table></div>
      <p class="lab-footnote">手感 60% · 实测 40% · 同场景最高实测为 100 分</p></section>
      <section class="lab-report-section"><h2>分项表现</h2>
      ${r.smoothest||r.steady?`<div class="lab-findings">${r.smoothest?`<div><strong>最顺手 · ${scenes[r.smoothest].name}</strong></div>`:""}${r.steady?`<div><strong>换档最稳定 · ${scenes[r.steady].name}</strong></div>`:""}</div>`:""}
      <div class="lab-scene-results">${comparison(r)}</div></section>
      <section class="lab-report-section"><h2>范围收敛过程</h2>${trail(r)}</section>`;
  }
  function reportScreen() {
    destroyArena();phase="report";
    const b=recent.base, r=recent.archived?null:model.analyze(recent);
    put(`<div class="lab-round-top">${secondary("setup","返回实验室","back")}<span>${dateText(recent.time)} · ${games[b.game].label}</span></div>
      <div class="lab-intro"><div><h1>${r?"灵敏度报告":"旧版测试记录"}</h1><p>基准 ${baselineText(b)}</p></div>${secondary("copy","复制报告","copy")}</div>
      ${r?insights(r):""}
      <details class="lab-method" ${r?"":"open"}><summary>查看 ${recent.records.length} 轮明细</summary><div class="lab-runlist">${recent.records.map((t,i)=>`<div><b>${i+1}. ${scenes[t.scenario].name}</b><span>${num(t.sens)} · 手感 ${t.comfort}/5${t.bias==null?"":t.bias===0?" · 合适":t.bias>0?" · 偏慢":" · 偏快"}</span><small>${observation(t)}</small></div>`).join("")}</div></details>
      <div class="lab-report-actions">${secondary("retest","按原设置复测")}${!historyAvailable?"<span>刷新前请复制报告</span>":""}</div>
      <div id="lab-copy-note" role="status"></div>`,true);
  }
  function reportText(){
    const b=recent.base,r=recent.archived?null:model.analyze(recent);
    const lines=[`${games[b.game].label} · ${dateText(recent.time)} · ${baselineText(b)}`];
    if(r){
      lines.push(`推荐 ${num(r.recommended.sens)} · ${num(r.recommended.edpi)} eDPI · ${r.recommended.cm360.toFixed(2)} cm/360°`);
      for(const p of r.profiles)lines.push(`灵敏度 ${num(p.sens)} · 手感 ${rating(p.comfort)} · 实测 ${rating(p.performance)} · 综合 ${rating(p.score)}`);
    }
    for(const t of recent.records)lines.push(`${scenes[t.scenario].name} · ${num(t.sens)} · 手感 ${t.comfort}/5 · ${observation(t)}`);
    return lines.join("\n");
  }
  function click(e) {
    const button=e.target.closest("button");
    if(!button)return;
    if(button.dataset.scene){
      demo=button.dataset.scene;
      syncLink();
      root.querySelector("#lab-demo").innerHTML=demoPanel();
      root.querySelector(`[data-scene="${demo}"]`).focus({preventScroll:true});
      return;
    }
    if(button.hasAttribute("data-bias")){
      const b=Number(button.dataset.bias);
      bias=bias===b?null:b;
      root.querySelectorAll("[data-bias]").forEach(n=>n.setAttribute("aria-pressed",Number(n.dataset.bias)===bias));
      draft.pending={metrics:latestMetrics,selected,bias};storeDraft(draft);return;
    }
    if(button.dataset.rating){
      selected=Number(button.dataset.rating);
      root.querySelectorAll("[data-rating]").forEach(n=>n.setAttribute("aria-pressed",Number(n.dataset.rating)===selected));
      root.querySelector('[data-lab="next"]').disabled=false;
      draft.pending={metrics:latestMetrics,selected,bias};storeDraft(draft);
      return;
    }
    if(button.hasAttribute("data-report")){
      recent=shownReports[Number(button.dataset.report)];
      if(recent){historyAvailable=!volatileReports.includes(recent);reportScreen();}
      return;
    }
    switch(button.dataset.lab){
      case "warmup": begin(true,e);break;
      case "repeat": startRound(e);break;
      case "verify": {
        const recommendation=model.analyze(recent).recommended;
        if(!recommendation)return;
        const scenario=root.querySelector("#lab-recheck-scene").value;
        practiceReturn=base;
        base=recent.base;
        practice=true;
        trial={scenario,factor:recommendation.factor,seed:5468,index:0};
        startRound(e);
        break;
      }
      case "refine": {
        const p=model.analyze(recent).recommended;
        base={...recent.base,sens:p.sens,fine:true};
        practice=false;practiceReturn=null;
        syncLink();
        if(currentDraft())setup();
        else startSearch();
        break;
      }
      case "copy-link": {
        const link=settingsLink();
        copyText(link).then(()=>{button.textContent="链接已复制";},()=>{
          const field=document.createElement("input");field.readOnly=true;field.value=link;
          field.setAttribute("aria-label","训练链接");button.replaceWith(field);field.select();
        });
        break;
      }
      case "restore": restoreDraft();break;
      case "start": startRound(e);break;
      case "pause": arena?.pause();showPaused("你可以从刚才的位置继续。");break;
      case "resume": resumeRound(e);break;
      case "setup": stopForSetup();break;
      case "redo": delete draft.pending;storeDraft(draft);readyScreen();break;
      case "next": advance();break;
      case "retest": base={...recent.base};syncLink();setup();break;
      case "copy": {
        const text=reportText();
        copyText(text).then(()=>{button.textContent="报告已复制";},()=>{
          const target=root?.querySelector("#lab-copy-note");
          if(!target)return;
          target.innerHTML='<label>选中后复制报告<textarea readonly></textarea></label>';
          const field=target.querySelector("textarea");field.value=text;field.select();
        });
        break;
      }
    }
  }
  function keepMouseFields() {
    const form=root.querySelector("#lab-form");
    if(!form)return;
    const dpi=form.querySelector("#lab-dpi").valueAsNumber,sens=form.querySelector("#lab-sens").valueAsNumber;
    if(base.fine && (base.sens!==sens || base.dpi!==dpi)){
      root.querySelector(".lab-form h2").innerHTML=icon("mouse")+"自适应盲测";
      root.querySelector("[value=test]").innerHTML=icon("play")+(draft?"重新盲测":"开始盲测");
    }
    base={game:base.game,dpi,sens,inputMapping,fine:!!base.fine && base.sens===sens && base.dpi===dpi};
    mouseBases[base.game]=base;
  }
  function mount(host,params) {
    root=host; controller=new AbortController();
    const game=params.get("game");
    if(Object.hasOwn(scenes,params.get("scene")))demo=params.get("scene");
    const saved=load("localStorage",baselineKey,{});
    const id=validGame(game)?game:validGame(saved?.last)?saved.last:"valorant";
    const linked={game,inputMapping,dpi:Number(params.get("dpi")),sens:Number(params.get("sens"))};
    mouseBases={};
    for(const key of Object.keys(games))if(isBase(saved?.[key]))mouseBases[key]={...saved[key]};
    if(params.get("mode")==="fine")linked.fine=true;
    if(isBase(linked))mouseBases[id]=linked;
    base=mouseBases[id]||{game:id};
    const opt={signal:controller.signal};
    root.addEventListener("click",click,opt);
    root.addEventListener("submit",e=>{
      if(e.target.id!=="lab-form")return;
      e.preventDefault();begin(false,e);
    },opt);
    root.addEventListener("change",e=>{
      if(e.target.matches("#lab-dpi,#lab-sens")){
        keepMouseFields();
        if(isBase(base))rememberSettings();
        syncLink();
        return;
      }
      if(e.target.name!=="lab-game")return;
      const game=e.target.value;
      keepMouseFields();
      base=mouseBases[game]||{game,dpi:base.dpi};
      rememberSettings();
      syncLink();
      setup();
      root.querySelector('[name="lab-game"]:checked').focus({preventScroll:true});
    },opt);
    root.addEventListener("input",e=>{if(e.target.matches("#lab-dpi,#lab-sens"))updatePhysical();},opt);
    setup();
  }
  window.SensitivityLab={mount,unmount};
})();
