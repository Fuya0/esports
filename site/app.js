"use strict";

const games = {
  cs2: {
    name: "反恐精英 2", english: "Counter-Strike 2", short: "CS2", genre: "FPS",
    color: "#eab465", background: "#705832", aliases: "cs csgo cs2 反恐精英2 反恐精英 2",
    tags: [["crosshair", "准星代码"], ["mouse", "灵敏度"]],
    guide: "设置中选「准星」导入代码，在「键盘与鼠标」调整灵敏度。"
  },
  valorant: {
    name: "无畏契约", english: "VALORANT", short: "VALORANT", genre: "FPS",
    color: "#fa7b85", background: "#833e48", aliases: "valorant 瓦 瓦罗兰特 瓦洛兰特 无畏契约",
    tags: [["crosshair", "准星代码"], ["mouse", "灵敏度"], ["keyboard", "键位"]],
    guide: "在「十字准星」导入代码，「通用」调灵敏度，「控制」改键位。"
  },
  lol: {
    name: "英雄联盟", english: "League of Legends", short: "LoL", genre: "MOBA",
    color: "#d0b477", background: "#2f5263", aliases: "league of legends 英雄联盟 lol 撸啊撸",
    tags: [["keyboard", "键位设置"], ["mouse", "鼠标设置"]],
    guide: "进入训练模式，按 Esc 打开「热键」设置技能与物品。"
  }
};

const paths = {
  crosshair: '<circle cx="12" cy="12" r="7.7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
  target: '<path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5"/><circle cx="12" cy="12" r="3.4"/><path d="M12 6v3m0 6v3M6 12h3m6 0h3"/>',
  search: '<circle cx="10.6" cy="10.6" r="6.8"/><path d="m16 16 5 5"/>',
  keyboard: '<rect x="2.4" y="5" width="19.2" height="14" rx="2"/><path d="M6 9h.2m3.7 0h.2m3.7 0h.2m3.7 0h.2M6 12h.2m3.7 0h.2m3.7 0h.2m3.7 0h.2M8 15h8"/>',
  monitor: '<rect x="2" y="3.5" width="20" height="13.5" rx="2"/><path d="M12 17v4m-5 0h10M5.5 13.8h13"/>',
  headset: '<path d="M3 17v-6a9 9 0 0 1 18 0v6"/><rect x="3" y="12" width="5" height="9" rx="2"/><rect x="16" y="12" width="5" height="9" rx="2"/>',
  mousepad: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 8.5h4m7 7h1.5"/>',
  mouse: '<rect x="5.5" y="2.1" width="13" height="19.8" rx="6.5"/><path d="M12 3v6"/>',
  bookmark: '<path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5v16L12 17l-6 3.5z"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>', back: '<path d="m15 5-7 7 7 7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/>',
  external: '<path d="M14 3h7v7m0-7L11 13m-1-8H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  enter: '<path d="M20 5v8H5m5-5-5 5 5 5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'
};

const icon = name => '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">' + paths[name] + '</svg>';
const escapeText = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const main = document.querySelector("#main");
const dialog = document.querySelector("#detail-dialog");
const photoDialog = document.querySelector("#photo-dialog");
const portraits = window.PLAYBOOK_MEDIA?.portraits || {};
const brokenPhotos = new Set();
// A profile ID is also a route, a favorite key and a local image filename.
const playerIndex = new Map();
for (const p of window.PLAYERS || []) {
  if (!p || !Object.hasOwn(games,p.game) || typeof p.name !== "string" || !p.name.trim()
      || typeof p.id !== "string" || !/^[a-z0-9][a-z0-9._-]*$/i.test(p.id) || playerIndex.has(p.id)) continue;
  const binds = Array.isArray(p.binds) ? p.binds.filter(pair=>Array.isArray(pair) && pair.length===2) : [];
  playerIndex.set(p.id, {...p, binds});
}
const players = [...playerIndex.values()];
const findPlayer = id => playerIndex.get(id);
const pageSize = 24;
let visibleCount = pageSize;
const storageKey = "esports-playbook:favorites:v1";
let activePlayer = null;
let lastTrigger = null;
let toastTimer = 0;
let lastRoute = "";

function getFavorites() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return new Set(Array.isArray(value) ? value.filter(id => findPlayer(id)) : []);
  } catch { return new Set(); }
}
let favorites = getFavorites();
let favoritesLocalOnly = false;

function route() {
  const [path, query = ""] = location.hash.slice(1).split("?");
  const parts = path.split("/").filter(Boolean);
  return { page: parts[0] || "home", game:parts[1], params:new URLSearchParams(query) };
}
function searchUrl(term) {
  const q = term.trim();
  return q ? "#/players?q=" + encodeURIComponent(q) : "#/players";
}
function updateQuery(key, value) {
  const index = location.hash.indexOf("?");
  const path = (index < 0 ? location.hash : location.hash.slice(0,index)) || "#/";
  const {params} = route();
  if (value) params.set(key, value); else params.delete(key);
  const query = params.toString();
  history.replaceState(null, "", path + (query ? "?" + query : ""));
}
function notify(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
}
function tags(game) {
  return game.tags.map(([symbol,label]) => '<span class="tag">' + icon(symbol) + label + '</span>').join("");
}
function gameCard(id) {
  const g = games[id];
  return `<a class="game-card" href="#/game/${id}" style="--game-color:${g.color};--art-bg:${g.background}" aria-label="查看${g.name}选手配置">
    <div class="game-cover"><img src="assets/${id}.webp" alt=""><span class="game-genre">${g.genre}</span>
      <div class="game-titles"><h3>${g.name}</h3><small>${g.english}</small></div></div>
    <div class="game-meta"><div class="tags">${tags(g)}</div><span class="card-enter">${icon("chevron")}</span></div>
  </a>`;
}
function sectionTitle(title, sub, link = "", label = "查看全部") {
  return `<div class="section-head"><div class="heading-group"><h2>${title}</h2><span class="en-label" lang="en">${sub}</span></div>
  ${link ? `<a class="text-link" href="${link}">${label}${icon("chevron")}</a>` : ""}</div>`;
}
function avatar(p) {
  const file=`assets/players/${p.id}.webp`;
  const available=(Object.hasOwn(portraits,p.id) || p.avatar!==false) && !brokenPhotos.has(file);
  const image=available?`<img data-portrait src="${file}" alt="" loading="lazy" decoding="async">`:"";
  return `<span class="avatar${available?"":" letter-avatar"}" aria-hidden="true" style="--player-hue:${[...p.id].reduce((v,c)=>(v*31+c.charCodeAt(0))%360,0)}"><span>${escapeText(p.name.slice(0,1).toUpperCase())}</span>${image}</span>`;
}
function reticle(p) {
  const r = p.reticle;
  if (!p.crosshair || !r || !/^#[a-f0-9]{6}$/i.test(p.color)
      || ![r.gap,r.length,r.thickness,r.dotSize??2,r.opacity??1,r.outlineThickness??1].every(Number.isFinite)) return "";
  const gap = r.gap, len = r.length, width = r.thickness;
  const ends = [[-gap-len,0,-gap,0],[gap,0,gap+len,0],[0,-gap-len,0,-gap],[0,gap,0,gap+len]];
  const lines = (weight, color) => len ? ends.map(([x1,y1,x2,y2]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${weight}"/>`).join("") : "";
  const dot = (size,color) => r.dot ? `<rect x="${-size/2}" y="${-size/2}" width="${size}" height="${size}" fill="${color}"/>` : "";
  const outline = r.outline && r.outlineOpacity !== 0;
  const extra = 2 * (r.outlineThickness ?? 1);
  return `<svg class="mini-reticle" viewBox="-9 -9 18 18" role="img" aria-label="${escapeText(p.name)} 准星示意">
    ${outline ? lines(width+extra,"#111") + dot((r.dotSize??2)+extra,"#111") : ""}
    <g opacity="${r.opacity??1}">${lines(width,p.color)}${dot(r.dotSize??2,p.color)}</g></svg>`;
}
function stat(label,value) {
  return `<div class="stat-cell"><small>${label}</small><b>${escapeText(value??"—")}</b></div>`;
}
function mouseStats(p,full=false) {
  const cells=[];
  if (Number.isFinite(p.dpi) && p.dpi>0) cells.push(stat("鼠标 DPI",p.dpi));
  if (Number.isFinite(p.sens)) cells.push(stat((full?"游戏内":"")+(p.game==="lol"?"鼠标速度":"灵敏度"),p.sens));
  if (full && cells.length) {
    if (p.game==="lol" && p.role) cells.push(stat("位置",p.role));
    else if (Number.isFinite(p.edpi)) cells.push(stat("eDPI",p.edpi));
  }
  return cells;
}
function cardStats(p) {
  const cells=mouseStats(p);
  const preview=reticle(p);
  if (preview) cells.push(`<div class="stat-cell"><small>准星预览</small><b class="preview-cross">${preview}</b></div>`);
  if (p.video?.resolution) cells.push(stat("分辨率",p.video.resolution));
  if (p.game==="lol" && p.role) cells.push(stat("位置",p.role));
  if (Number.isFinite(p.edpi)) cells.push(stat("eDPI",p.edpi));
  if (p.binds.length) cells.push(stat("键位",p.binds.length+" 项"));
  const gear=devices(p);
  if (gear.length) cells.push(stat("外设",gear.length+" 款"));
  return cells.slice(0,3).join("");
}
function favoriteButton(p, modal = false) {
  const saved = favorites.has(p.id);
  const label = (saved ? "取消收藏 " : "收藏 ") + escapeText(p.name);
  return `<button type="button" class="${modal ? "icon-button" : "favorite"}${saved ? " selected" : ""}" data-fav="${p.id}" title="${label}" aria-label="${label}" aria-pressed="${saved}">${icon("bookmark")}</button>`;
}
function playerCard(p) {
  const g = games[p.game];
  const firstDevice=devices(p)[0];
  return `<article class="player-card" style="--game-color:${g.color}">
    <a href="#/player/${p.id}" class="player-top" data-profile="${p.id}">${avatar(p)}
      <span><strong class="player-name">${escapeText(p.name)}</strong><span class="player-byline"><i class="game-dot"></i>${g.short}${p.team?`<span aria-hidden="true">·</span>${escapeText(p.team)}`:""}</span></span></a>
    ${favoriteButton(p)}
    ${firstDevice?deviceLink(p,firstDevice,"card-mouse"):""}
    <a href="#/player/${p.id}" class="player-stats" data-profile="${p.id}" aria-label="查看 ${escapeText(p.name)} 完整配置">
    ${cardStats(p)}</a>
  </article>`;
}
function home() {
  return `<section class="hero" aria-labelledby="hero-title">
    <div class="hero-scene"></div><div class="hero-grid"></div><div class="hero-slice"></div><div class="hero-scope"></div><div class="hero-letters" aria-hidden="true">JETT</div>
    <img class="hero-character" src="assets/hero-jett.webp" alt="" fetchpriority="high"><div class="hero-fade"></div><div class="hero-rails"></div>
    <div class="hero-copy"><div class="hero-kicker" lang="en">${icon("target")}ESPORTS PLAYBOOK</div>
    <h1 id="hero-title">职业选手配置库</h1>
    <form class="hero-search" id="hero-search" role="search">${icon("search")}<input type="search" id="hero-query" autocomplete="off" placeholder="搜索选手、外设、游戏设置…" aria-label="搜索选手、外设、游戏设置"><span class="search-shortcut" aria-hidden="true">/</span><button type="submit" hidden aria-label="搜索">${icon("enter")}</button></form>
    <div class="hot-queries"><span>热门搜索</span>${["s1mple","TenZ","Faker","800 DPI"].map(name=>`<button type="button" data-search="${name}">${name}</button>`).join("")}</div>
    <div class="hero-actions">
      <a class="lab-primary hero-train" href="#/trainer?device=mouse">${icon("crosshair")} 测鼠标灵敏度</a>
      <a class="hero-gear" href="#/gear">${icon("mouse")} 查选手外设</a>
    </div></div>
    <div class="hero-caption"><b>JETT</b><span>/ 无畏契约</span></div>
    </section>
    <section class="section">${sectionTitle("游戏项目","GAME LIBRARY","#/games","全部游戏")}<div class="game-grid">${Object.keys(games).map(gameCard).join("")}</div></section>
    ${gearHighlights()}
    <section class="section">${sectionTitle("精选选手配置","PRO PICKS","#/players","全部选手")}<div class="player-grid">${players.slice(0,6).map(playerCard).join("")}</div></section>`;
}
function pill(value,label,selected) {
  return `<button type="button" data-filter="${value}" aria-pressed="${selected===value}">${label}</button>`;
}
function backLink() {
  return `<a class="back-link" href="#/">${icon("back")} 返回首页</a>`;
}
function gameLibrary() {
  const genre = route().params.get("genre")?.toUpperCase();
  const filter = Object.values(games).some(g=>g.genre===genre) ? genre : "all";
  const listed = Object.keys(games).filter(id => filter === "all" || games[id].genre === filter);
  return `<div class="inner-page">${backLink()}<div class="page-heading-row"><h1 class="page-heading">游戏库</h1></div>
    <div class="filters"><div class="pills" aria-label="游戏类型">${pill("all","全部游戏",filter)}${pill("FPS","FPS",filter)}${pill("MOBA","MOBA",filter)}</div><span class="count-label">${listed.length} 个项目</span></div>
    <div class="game-grid">${listed.map(gameCard).join("")}</div></div>`;
}
const aliases = {
  zmjjkk: "康康 kangkang kk EDG", faker: "李相赫 大魔王",
  s1mple: "simple 森破", niko: "尼公子", m0nesy: "monesy 小孩", zywoo: "载物",
  showmaker: "许秀 DK", doran: "多兰"
};
const colorNames = {
  "#ffff00":"黄色", "#00ff00":"绿色", "#00ffdf":"青绿色", "#00ff91":"薄荷绿",
  "#00ffff":"青色", "#ffffff":"白色", "#daea7b":"黄绿色", "#32fa32":"绿色"
};
const gearTypes = {mouse:"鼠标", keyboard:"键盘", mousepad:"鼠标垫", monitor:"显示器", headset:"耳机"};
const videoTypes = {resolution:"分辨率", aspect:"画面比例", displayMode:"显示模式", refreshRate:"刷新率"};
const brandAliases = {
  logitech:"罗技", razer:"雷蛇", zowie:"卓威 明基", benq:"明基", wooting:"乌廷", hyperx:"极度未知",
  steelseries:"赛睿", asus:"华硕", rog:"玩家国度", vaxee:"瓦克斯", pulsar:"脉冲星", lamzu:"兰族",
  corsair:"美商海盗船", keychron:"渴创", cherry:"樱桃", sony:"索尼"
};
const normalize = value => String(value || "").normalize("NFKC").trim().toLowerCase()
  .replace(/(\d)\s*[×x*]\s*(?=\d)/g,"$1x").replace(/(\d)\s+hz\b/g,"$1hz");
const modelKey = value => normalize(value).replace(/[\s\-_.]/g,"");
const photoKey = (type,name) => type+"|"+normalize(name);
const productPhotos = new Map();
for (const item of window.PLAYBOOK_MEDIA?.gear || []) {
  if (!item || !Object.hasOwn(gearTypes,item.kind) || typeof item.name!=="string"
      || !/^[A-Za-z0-9][A-Za-z0-9_-]*\.webp$/.test(item.file)) continue;
  productPhotos.set(photoKey(item.kind,item.name), {...item,src:"assets/gear/"+item.file});
}
function productPhoto(type,name,mode) {
  const key=photoKey(type,name), item=productPhotos.get(key);
  if (!item || brokenPhotos.has(item.src)) {
    return mode==="card"?`<span class="gear-pictogram">${icon(type)}</span>`:icon(type);
  }
  const badge=item.series?'<small class="series-label">系列图</small>':"";
  const title=escapeText(name)+(item.series?"（系列图）":"");
  const image=`<img data-product src="${item.src}" alt="" loading="lazy" decoding="async">`;
  if (mode==="compact") return `<span class="product-photo compact-photo" title="${title}" data-kind="${type}">${image}</span>`;
  return `<button type="button" class="product-photo ${mode}-photo" data-photo="${escapeText(key)}" data-kind="${type}" aria-label="放大查看 ${title}">${image}${badge}<span class="photo-zoom">${icon("search")}</span></button>`;
}
function showPhoto(item,label) {
  if (!item || brokenPhotos.has(item.src)) return;
  const img=photoDialog.querySelector("img");
  img.alt=item.name;
  img.src=item.src;
  photoDialog.querySelector("#photo-title").textContent=item.name;
  photoDialog.querySelector("small").textContent=label||gearTypes[item.kind]+(item.series?" · 同系列参考图":"");
  photoDialog.classList.toggle("portrait-view",Boolean(label));
  const credit=photoDialog.querySelector("a");
  credit.hidden=!/^https:\/\//.test(item.url);
  if (!credit.hidden) credit.href=item.url;
  photoDialog.showModal();
}
// The page can remain open while the weekly catalog is being replaced.
document.addEventListener("error",e=>{
  const img=e.target;
  if (!(img instanceof HTMLImageElement) || !img.matches("[data-portrait],[data-product]")) return;
  brokenPhotos.add(img.getAttribute("src"));
  const host=img.parentElement;
  if (!host) return;
  if (img.hasAttribute("data-portrait")) {
    host.classList.add("letter-avatar");
    img.remove();
  } else {
    const fallback=document.createElement("span");
    fallback.className=host.classList.contains("card-photo")?"gear-pictogram":"photo-missing";
    fallback.innerHTML=icon(host.dataset.kind);
    host.replaceWith(fallback);
  }
},true);
function modelFields(type, name) {
  const brand = normalize(name).split(/[\s-]/);
  const aliases = brand.map(word=>Object.hasOwn(brandAliases,word)?brandAliases[word]:"").join(" ");
  return normalize([gearTypes[type],type,name,modelKey(name),aliases].join(" "));
}
function devices(p) {
  return Object.keys(gearTypes).filter(type=>typeof p.gear?.[type]==="string" && p.gear[type].trim());
}
function modelUrl(type,name) {
  return "#/gear?"+new URLSearchParams({type,model:name});
}
function deviceLink(p,type,cls) {
  const name = p.gear[type];
  const thumb=cls==="card-mouse"?productPhoto(type,name,"compact"):"";
  const badge=thumb&&productPhotos.get(photoKey(type,name))?.series?'<small>系列图</small>':"";
  return `<a class="${cls}" href="${modelUrl(type,name)}" aria-label="查看${gearTypes[type]} ${escapeText(name)} 的使用选手">${thumb}<span>${escapeText(name)}</span>${badge}${cls==="device-model"?icon("chevron"):""}</a>`;
}
function sourceLine(label,date,url,name) {
  let source;
  try {source = new URL(url);} catch {return "";}
  if (source.protocol!=="https:" || source.username || source.password) return "";
  return `<div class="source-line"><span>${label}${date?" · "+escapeText(date):""}</span><a href="${escapeText(source.href)}" target="_blank" rel="noopener noreferrer">${escapeText(name||source.hostname)}${icon("external")}</a></div>`;
}
function deviceDetails(p) {
  const gear = devices(p);
  const video = Object.keys(videoTypes).filter(key=>p.video?.[key]);
  if (!gear.length && !video.length) return "";
  const settings = video.map(key=>`<div><dt>${videoTypes[key]}</dt><dd>${escapeText(p.video[key])}</dd></div>`).join("");
  const hardware = gear.map(key=>`<div><dt>${gearTypes[key]}</dt><dd>${productPhoto(key,p.gear[key],"detail")}${deviceLink(p,key,"device-model")}</dd></div>`).join("");
  const source = sourceLine("外设与画面",p.gearDate,p.gearSource,p.gearSourceName);
  return `<section class="detail-section"><h3>${icon("monitor")}外设与画面</h3>
      ${settings?`<dl class="video-stats">${settings}</dl>`:""}
      ${hardware?`<dl class="hardware-list">${hardware}</dl>`:""}${p.gearSource===p.source && p.gearDate===p.snapshot?"":source}</section>`;
}
// Index the snapshot once so each keystroke only filters existing text.
const gearIndex = players.flatMap(p=>{
  const g=games[p.game];
  const fields=normalize([p.name,aliases[p.id],p.team,g.name,g.aliases,g.short,g.english].join(" "));
  return devices(p).map(kind=>{
    const name=p.gear[kind];
    return {p,kind,name,key:normalize(name),fields:modelFields(kind,name)+" "+fields};
  });
});
const modelOrder = new Intl.Collator("en",{numeric:true});
function collectGear({game="all",type="all",q="",model=""}={}) {
  const models = new Map();
  const terms = normalize(q).split(/\s+/), exact=normalize(model);
  for (const {p,kind,name,key,fields} of gearIndex) {
    if (game!=="all" && game!==p.game) continue;
    if (type!=="all" && type!==kind) continue;
    if (exact && exact!==key) continue;
    if (!terms.every(word=>fields.includes(word))) continue;
    const groupKey=kind+"|"+key;
    if(!models.has(groupKey))models.set(groupKey,{kind,name,users:[]});
    models.get(groupKey).users.push(p);
  }
  return [...models.values()].sort((a,b)=>b.users.length-a.users.length || modelOrder.compare(a.name,b.name));
}
function gearCard({kind,name,users},filter={}) {
  const shown=filter.model ? users : users.slice(0,4);
  const profiles = shown.map(p=>`<a class="gear-user" href="#/player/${p.id}" data-profile="${p.id}" title="${escapeText(p.name)} · ${games[p.game].short}">${avatar(p)}${escapeText(p.name)}</a>`).join("");
  const game=filter.game && filter.game!=="all" ? "&amp;game="+filter.game : "";
  const more=users.length>shown.length ? `<a class="more-users" href="${modelUrl(kind,name)}${game}" aria-label="查看所有使用 ${escapeText(name)} 的选手">查看全部${icon("chevron")}</a>` : "";
  return `<article class="gear-item gear-${kind}">
    <div class="gear-type">${productPhoto(kind,name,"card")}<div><small>${gearTypes[kind]} · ${users.length} 位选手</small><h3><a href="${modelUrl(kind,name)}${game}">${escapeText(name)}</a></h3></div></div>
    <div class="gear-users">${profiles}${more}</div>
  </article>`;
}
function gearHighlights() {
  const all = collectGear();
  const picks = ["mouse","keyboard","monitor"].map(kind=>all.find(m=>m.kind===kind)).filter(Boolean);
  if(!picks.length)return "";
  return `<section class="section">${sectionTitle("选手同款外设","PRO GEAR","#/gear","全部外设")}
    <div class="gear-grid">${picks.map(item=>gearCard(item)).join("")}</div></section>`;
}
function moreResults(total) {
  return total>visibleCount ? `<div class="more-results"><button class="secondary-btn" type="button" data-more>加载更多 <span>${visibleCount} / ${total}</span>${icon("chevron")}</button></div>` : "";
}
function gearFilter(params) {
  const t=params.get("type");
  const model=params.get("model")||"";
  return {type:Object.hasOwn(gearTypes,t)?t:"all",game:gameFilter(params),model,q:model?"":params.get("q")||""};
}
function renderGearResults(filter) {
  const models=collectGear(filter);
  const count = new Set(models.flatMap(row=>row.users.map(p=>p.id))).size;
  const summary = `<div class="gear-summary"><span>${models.length} 款外设 · ${count} 位选手</span>${(filter.model || filter.q || filter.type!=="all" || filter.game!=="all") && count?`<button data-reset>清除筛选</button>`:""}</div>`;
  return summary+(models.length ? `<div class="gear-grid">${models.slice(0,visibleCount).map(item=>gearCard(item,filter)).join("")}</div>${moreResults(models.length)}`
      : emptyState("没有匹配的外设",'<button type="button" class="secondary-btn" data-reset>清除筛选</button>'));
}
function gearPage() {
  const filter=gearFilter(route().params);
  const types=Object.entries({all:"全部",...gearTypes}).map(([key,label])=>
    `<button type="button" data-gear-type="${key}" aria-pressed="${filter.type===key}">${icon(key==="all"?"grid":key)}${label}</button>`).join("");
  return `<div class="inner-page gear-library">${backLink()}
    <div class="page-heading-row"><h1 class="page-heading">外设库</h1>
    <label class="field-search">${icon("search")}<input id="list-query" type="search" autocomplete="off" aria-label="搜索外设" placeholder="搜索品牌、型号或选手…" value="${escapeText(filter.model || filter.q)}"></label></div>
    <div class="gear-filters">
      <div class="pills gear-types" aria-label="外设类型">${types}</div>
      <div class="pills" aria-label="按游戏筛选">${pill("all","全部游戏",filter.game)}${Object.entries(games).map(([key,g])=>pill(key,g.short,filter.game)).join("")}</div>
    </div>
    <div id="results" aria-live="polite">${renderGearResults(filter)}</div></div>`;
}
function playerFields(p) {
  const g=games[p.game];
  const color=p.crosshair && colorNames[p.color];
  const gearText=devices(p).map(key=>modelFields(key,p.gear[key])).join(" ");
  const videoText=Object.entries(p.video || {}).map(([key,value])=>[videoTypes[key],normalize(value)].join(" ")).join(" ");
  const fields=normalize([
    gearText,videoText,p.name,p.team,p.country,p.role,aliases[p.id],g.name,g.english,g.short,g.aliases,g.genre,
    Number.isFinite(p.dpi)?"鼠标设置 dpi":"",Number.isFinite(p.edpi)?"edpi":"",
    Number.isFinite(p.sens)?(p.game==="lol" ? "鼠标设置 鼠标速度" : "鼠标设置 灵敏度 瞄准"):"",
    p.hz?"回报率 hz":"",p.zoom!=null?"开镜":"",p.ads!=null?"ads 瞄具灵敏度":"",
    p.crosshair?"准星代码":"",p.crosshair,color && color+"准星",p.crosshair && p.color,
    p.binds.length ? "键盘设置 键位设置 技能键" : "",...p.binds.flat()
  ].join(" "));
  return {fields,gearText,videoText};
}
const searchIndex = new Map(players.map(p=>[p.id,playerFields(p)]));
function matches(p, terms) {
  if (!terms.length) return true;
  const {fields,gearText,videoText}=searchIndex.get(p.id);
  const units={dpi:p.dpi,edpi:p.edpi,hz:p.hz};
  return terms.every(word=>{
    const measure=word.match(/^(\d+)(edpi|dpi|hz)$/) || word.match(/^(edpi|dpi|hz)(\d+)$/);
    if (measure) {
      const [,first,second]=measure;
      const [unit,value]=Object.hasOwn(units,first)?[first,Number(second)]:[second,Number(first)];
      return units[unit]===value || (unit==="hz" && parseFloat(p.video?.refreshRate)===value);
    }
    if (/^\d+(?:\.\d+)?$/.test(word)) {
      return p.name===word || [p.dpi,p.edpi,p.sens,p.hz,p.ads,p.zoom].includes(Number(word)) || p.binds.some(([,key])=>key===word)
        || [gearText,videoText].some(field=>field.split(/[^0-9.]+/).includes(word));
    }
    return fields.includes(word);
  });
}
function gameFilter(params) {
  const game=params.get("game")?.toLowerCase();
  return Object.hasOwn(games,game) ? game : "all";
}
function emptyState(title, action) {
  return `<div class="empty">${icon("search")}<strong>${title}</strong>${action || ""}</div>`;
}
function currentList() {
  const r = route();
  const filter = r.page==="game" ? r.game : gameFilter(r.params);
  const query=normalize(r.params.get("q"));
  const terms=query ? query.replace(/(\d+)\s+(edpi|dpi|hz)\b/g,"$1$2").replace(/\b(edpi|dpi|hz)\s+(\d+)/g,"$2$1").split(/\s+/) : [];
  const list=players.filter(p => (r.page !== "favorites" || favorites.has(p.id)) && (filter==="all" || filter===p.game) && matches(p,terms));
  if (query) {
    const exact=list.findIndex(p=>normalize(p.name)===query);
    if (exact>0) list.unshift(...list.splice(exact,1));
  }
  return list;
}
function resultsMarkup(list) {
  if (list.length) {
    const r=route(), q=r.params.get("q")?.trim();
    const game=r.page==="game" ? r.game : gameFilter(r.params);
    const gearHits=q && r.page!=="favorites" && collectGear({game,q}).length;
    const link=gearHits?`<a class="matching-gear" href="#/gear?${new URLSearchParams({q,game})}">${icon("mouse")} 相关外设 · ${gearHits} 款</a>`:"";
    return `${link}<div class="player-grid">${list.slice(0,visibleCount).map(playerCard).join("")}</div>${moreResults(list.length)}`;
  }
  if (route().page === "favorites" && !favorites.size) {
    return emptyState("暂无收藏",'<a class="secondary-btn" href="#/players">浏览选手档案</a>');
  }
  return emptyState("没有匹配的配置",'<button type="button" class="secondary-btn" data-reset>清除筛选</button>');
}
function searchField(value) {
  return `<label class="field-search">${icon("search")}<input id="list-query" type="search" autocomplete="off" aria-label="搜索档案" placeholder="搜索选手、外设、游戏设置…" value="${escapeText(value)}"></label>`;
}
function rosterPage() {
  const r = route();
  const game = r.page === "game" ? games[r.game] : null;
  const isSaved = r.page === "favorites";
  const title = isSaved ? "我的收藏" : "选手档案";
  const filter = gameFilter(r.params);
  const query = r.params.get("q") || "";
  const list = currentList();
  const count = `<span class="count-label" id="result-count">${list.length} 位选手</span>`;
  return `<div class="inner-page">${game ? `<a class="back-link" href="#/games">${icon("back")} 返回游戏库</a>
    <section class="game-banner"><img src="assets/${r.game}.webp" alt=""><small>${game.english.toUpperCase()}</small><h1 class="page-heading">${game.name}</h1><div class="banner-actions">${r.game!=="lol" ? `<a class="lab-primary game-train" href="#/trainer?game=${r.game}&device=mouse">${icon("crosshair")} 测我的灵敏度</a>` : ""}<a class="hero-gear" href="#/gear?game=${r.game}">${icon("mouse")} 查选手外设</a></div></section>
    <details class="game-guide"><summary>${r.game==="lol" ? "设置键位" : "准星与灵敏度设置"}</summary><p>${game.guide}</p></details>
    <section class="section">${sectionTitle("选手配置","PLAYER SETTINGS")}` :
    `${backLink()}<div class="page-heading-row"><h1 class="page-heading">${title}</h1>${count}</div>${isSaved ? '<a class="back-link" href="/transfer/">备份与恢复收藏及训练记录 ↗</a>' : ""}<section>`}
    <div class="filters">${game ? count : `<div class="pills" aria-label="按游戏筛选">${pill("all","全部",filter)}${Object.entries(games).map(([id,g])=>pill(id,g.short,filter)).join("")}</div>`}${searchField(query)}</div>
    <div id="results" aria-live="polite">${resultsMarkup(list)}</div></section></div>`;
}
function loadMore(target) {
  const grid=target.parentElement.previousElementSibling;
  const r=route(), filter=gearFilter(r.params);
  const isGear=r.page==="gear";
  const data=isGear ? collectGear(filter) : currentList();
  const start=grid.childElementCount;
  visibleCount=start+pageSize;
  grid.insertAdjacentHTML("beforeend",data.slice(start,visibleCount).map(item=>isGear?gearCard(item,filter):playerCard(item)).join(""));
  target.parentElement.outerHTML=moreResults(data.length);
  grid.children[start]?.querySelector("a")?.focus({preventScroll:true});
}
function refreshResults() {
  const results = document.querySelector("#results");
  if (results && route().page==="gear") {
    results.innerHTML=renderGearResults(gearFilter(route().params));
    return;
  }
  const list=currentList();
  if (results) results.innerHTML = resultsMarkup(list);
  const count = document.querySelector("#result-count");
  if (count) count.textContent = list.length + " 位选手";
}
function syncFavorites() {
  document.querySelector("#fav-count").textContent = favorites.size;
  document.querySelectorAll("[data-fav]").forEach(btn => {
    const p = findPlayer(btn.dataset.fav), saved = favorites.has(p.id);
    const label = (saved ? "取消收藏 " : "收藏 ") + p.name;
    btn.classList.toggle("selected",saved);
    btn.setAttribute("aria-pressed",String(saved));
    btn.setAttribute("aria-label",label);
    btn.title = label;
  });
}
function focusFavorites() {
  const next = main.querySelector("#results .player-top, #results .secondary-btn") || main;
  next.focus({preventScroll:true});
}
function toggleFavorite(id) {
  const saved = favorites.has(id);
  // Merge pending updates from other tabs before writing this user's change.
  if (!favoritesLocalOnly) favorites=getFavorites();
  if (saved) favorites.delete(id); else favorites.add(id);
  try {
    localStorage.setItem(storageKey,JSON.stringify([...favorites]));
    favoritesLocalOnly=false;
  } catch { favoritesLocalOnly=true; }
  if (route().page==="favorites") {
    refreshResults();
    if (!dialog.open) focusFavorites();
  }
  syncFavorites();
  notify((saved ? "已取消收藏 " : "已收藏 ") + findPlayer(id).name + (favoritesLocalOnly ? "（仅在本次浏览生效）" : ""));
}
function updateConversion(p) {
  const input=dialog.querySelector("#my-dpi");
  if (!input) return;
  const dpi=input.valueAsNumber;
  const out=dialog.querySelector("#converted");
  const link=dialog.querySelector("#try-converted");
  link.hidden=true;
  link.removeAttribute("href");
  if (!Number.isSafeInteger(dpi) || dpi<1 || dpi>100000) {
    out.textContent="请输入正整数（1 至 100000）";
    return;
  }
  const sens=Number((p.dpi*p.sens/dpi).toFixed(6));
  if (sens<0.001 || sens>100) {
    out.textContent=sens+"（超出实验室范围）";
    return;
  }
  out.textContent=String(sens);
  link.href="#/trainer?"+new URLSearchParams({game:p.game,device:"mouse",dpi,sens});
  link.hidden=false;
}
function details(p) {
  const g = games[p.game], lol = p.game==="lol";
  const preview = reticle(p);
  const cells = mouseStats(p,true);
  const byline = [g.short,p.team,p.country,lol && !cells.length && p.role].filter(Boolean).join(" · ");
  const source = sourceLine(p.gearSource===p.source && p.gearDate===p.snapshot?"配置来源":"游戏配置",p.snapshot,p.source,p.sourceName);
  const supplement = p.extraSource && p.extraDate && p.extraSourceName ? sourceLine("补充资料",p.extraDate,p.extraSource,p.extraSourceName) : "";
  const showGearFirst=route().page==="gear";
  const extra=[p.hz&&`回报率 ${p.hz} Hz`,p.zoom!=null&&(p.ads!=null?"狙击开镜倍率 ":"开镜灵敏度 ")+p.zoom,p.ads!=null&&"瞄具倍率（ADS） "+p.ads].filter(Boolean).join("　·　");
  const headshot=p.avatar&&!brokenPhotos.has(`assets/players/${p.id}.webp`)
    ? `<button class="photo-portrait" type="button" data-enlarge-player aria-label="放大查看 ${escapeText(p.name)} 的头像">${avatar(p)}</button>` : avatar(p);
  return `<div class="dialog-body"><div class="dialog-head">${headshot}<div><h2 class="dialog-title" id="detail-title">${escapeText(p.name)}</h2><small>${escapeText(byline)}</small></div>
    <div class="dialog-actions">${favoriteButton(p,true)}<button class="icon-button" data-close aria-label="关闭选手档案">${icon("close")}</button></div></div>
    ${showGearFirst?deviceDetails(p):""}
    ${cells.length || extra ? `<section class="detail-section"><h3>${icon("mouse")}鼠标设置</h3>
    ${cells.length?`<div class="detail-stats">${cells.join("")}</div>`:""}
    ${extra?`<p class="instruction">${escapeText(extra)}</p>`:""}
    ${lol || !Number.isSafeInteger(p.dpi) || p.dpi<=0 || !Number.isFinite(p.sens) || p.sens<=0?"":`
    <details class="dpi-tool"><summary>按 DPI 换算</summary><div><label>我的 DPI <input type="number" id="my-dpi" min="1" max="100000" step="1" value="${p.dpi}" inputmode="numeric"></label><span>游戏内灵敏度 <output id="converted" for="my-dpi">${p.sens}</output></span><a class="primary-btn" id="try-converted" hidden>试用这组设置</a></div></details>`}</section>`:""}
    ${p.crosshair ? `<section class="detail-section"><h3>${icon("crosshair")}准星代码</h3>
    ${preview?`<div class="reticle-preview">${preview}<small>放大示意</small></div>`:""}
    <div class="code-row"><code tabindex="0">${escapeText(p.crosshair)}</code><button type="button" class="primary-btn" data-copy="crosshair">${icon("copy")}复制准星码</button></div>
    </section>` : ""}
    ${p.binds.length ? `<section class="detail-section"><div class="section-head"><h3>${icon("keyboard")}键位设置</h3><button type="button" class="primary-btn" data-copy="binds">${icon("copy")}复制键位</button></div>
    <div class="binds">${p.binds.map(([action,key])=>`<div class="bind"><span>${escapeText(action)}</span><kbd>${escapeText(key)}</kbd></div>`).join("")}</div></section>` : ""}
    ${showGearFirst?"":deviceDetails(p)}
    ${p.note?`<details class="source-note"><summary>配置备注</summary><p>${escapeText(p.note)}</p></details>`:""}${source}${supplement}</div>`;
}
function openProfile(id, trigger) {
  const p = findPlayer(id);
  if (!p) return;
  activePlayer = p;
  lastTrigger = trigger || null;
  dialog.innerHTML = details(p);
  updateConversion(p);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  dialog.querySelector("[data-close]").focus({preventScroll:true});
  document.body.style.overflow = "hidden";
}
function copyText(text) {
  const fallback = () => {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.cssText = "position:fixed;left:0;top:0;opacity:0";
    const before = document.activeElement;
    (dialog.open ? dialog : document.body).append(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    before?.focus({preventScroll:true});
    if (!ok) throw new Error("copy-failed");
  };
  return navigator.clipboard?.writeText ? navigator.clipboard.writeText(text).catch(fallback) : Promise.resolve().then(fallback);
}
function render(scroll=true) {
  visibleCount=pageSize;
  window.SensitivityLab?.unmount();
  if (photoDialog.open) photoDialog.close();
  if (dialog.open) dialog.close();
  const r = route();
  const validGame = Object.hasOwn(games,r.game);
  const current = r.page==="game" && validGame ? "games" : r.page==="player" ? "players" : r.page;
  document.querySelectorAll("[data-nav]").forEach(a => {
    const active = a.dataset.nav===current;
    a.classList.toggle("active",active);
    if (active) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current");
  });
  if (r.page==="trainer") window.SensitivityLab.mount(main,r.params);
  else if (r.page==="games") main.innerHTML=gameLibrary();
  else if (r.page==="gear") main.innerHTML=gearPage();
  else if (r.page==="players" || r.page==="favorites" || (r.page==="game" && validGame)) main.innerHTML=rosterPage();
  else if (r.page==="player" && findPlayer(r.game)) {
    main.innerHTML=rosterPage();
    openProfile(r.game,null);
  } else if (r.page==="home") main.innerHTML=home();
  else main.innerHTML=emptyState("找不到这份档案",'<a class="secondary-btn" href="#/players">选手档案</a>');
  const heading = main.querySelector("h1")?.textContent || "选手配置";
  document.title = (dialog.open ? activePlayer.name : heading) + " · 电竞宝典 PLAYBOOK";
  syncFavorites();
  const key = r.page+"/"+(r.game||"")+"/"+(r.params.get("model")||"");
  if (scroll && key!==lastRoute) window.scrollTo({top:0,behavior:"instant"});
  lastRoute = key;
}

document.addEventListener("submit",e => {
  if (e.target.id==="hero-search") {e.preventDefault();location.hash=searchUrl(document.querySelector("#hero-query").value);}
});
document.addEventListener("input",e => {
  if (e.target.id==="list-query") {
    visibleCount=pageSize;
    if (route().page==="gear") updateQuery("model","");
    updateQuery("q",e.target.value);
    refreshResults();
  }
  if (e.target.id==="hero-query") {
    const filled = Boolean(e.target.value.trim());
    e.target.form.querySelector("button").hidden=!filled;
    e.target.form.querySelector(".search-shortcut").hidden=filled;
  }
  if (e.target.id==="my-dpi" && activePlayer) updateConversion(activePlayer);
});
document.addEventListener("click",async e => {
  const target=e.target.closest("button,a");
  if (!target) return;
  if (target.hasAttribute("data-photo")) {
    showPhoto(productPhotos.get(target.dataset.photo));
  } else if (target.hasAttribute("data-enlarge-player") && activePlayer) {
    const p=activePlayer;
    showPhoto({src:`assets/players/${p.id}.webp`,name:p.name,url:portraits[p.id]},[games[p.game].short,p.team].filter(Boolean).join(" · "));
  } else if (target.hasAttribute("data-dismiss-photo")) {
    photoDialog.close();
  } else if (target.matches(".skip")) {
    e.preventDefault();
    main.focus();
  } else if (target.matches(".device-model") && target.hash===location.hash) {
    e.preventDefault();
    dialog.close();
  } else if (target.hasAttribute("data-profile") && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    openProfile(target.dataset.profile,target);
  } else if (target.hasAttribute("data-fav")) {
    toggleFavorite(target.dataset.fav);
  } else if (target.hasAttribute("data-search")) {
    location.hash=searchUrl(target.dataset.search);
  } else if (target.hasAttribute("data-more")) {
    loadMore(target);
  } else if (target.hasAttribute("data-gear-type")) {
    updateQuery("type",target.dataset.gearType==="all"?"":target.dataset.gearType);
    updateQuery("model","");
    render(false);
    main.querySelector('[data-gear-type="'+target.dataset.gearType+'"]')?.focus({preventScroll:true});
  } else if (target.hasAttribute("data-filter")) {
    updateQuery(route().page==="games"?"genre":"game",target.dataset.filter==="all"?"":target.dataset.filter);
    render(false);
    main.querySelector('[data-filter="'+target.dataset.filter+'"]')?.focus({preventScroll:true});
  } else if (target.hasAttribute("data-reset")) {
    for (const key of ["q","game","type","model"]) updateQuery(key,"");
    render(false);
    main.querySelector("#list-query")?.focus({preventScroll:true});
  } else if (target.hasAttribute("data-close")) {
    dialog.close();
  } else if (target.hasAttribute("data-copy") && activePlayer) {
    const type=target.dataset.copy;
    const value=type==="crosshair"?activePlayer.crosshair:activePlayer.name+" · "+games[activePlayer.game].name+"\n"+activePlayer.binds.map(pair=>pair.join("　")).join("\n");
    try {await copyText(value);target.innerHTML=icon("check")+"已复制";target.setAttribute("aria-label","已复制");}
    catch {target.textContent="请选择文字复制";const area=dialog.querySelector(type==="crosshair"?".code-row code":".binds");const range=document.createRange();range.selectNodeContents(area);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);}
  }
});
document.addEventListener("keydown",e=>{
  if(e.key==="/" && !e.ctrlKey && !e.metaKey && !e.altKey && !dialog.open && !photoDialog.open && !["INPUT","TEXTAREA","SELECT"].includes(e.target.tagName)){
    const field=document.querySelector("#hero-query,#list-query");
    if(field){e.preventDefault();field.focus();}
  }
});
for (const panel of [dialog,photoDialog]) panel.addEventListener("click", e => {
  if(e.target!==panel)return;
  const rect=panel.getBoundingClientRect();
  if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)panel.close();
});
dialog.addEventListener("close",()=>{
  if(dialog.open)return;
  document.body.style.overflow="";
  activePlayer=null;
  if(lastTrigger?.isConnected)lastTrigger.focus({preventScroll:true});
  else if (route().page==="favorites") focusFavorites();
  lastTrigger=null;
  if(route().page==="player") location.replace("#/players");
});
window.addEventListener("hashchange",()=>render());
window.addEventListener("storage",e=>{
  if(favoritesLocalOnly || (e.key!==storageKey && e.key!==null))return;
  favorites=getFavorites();
  if(route().page==="favorites")refreshResults();
  syncFavorites();
});
document.querySelectorAll("[data-icon]").forEach(el=>{el.innerHTML=icon(el.dataset.icon);});
render();
