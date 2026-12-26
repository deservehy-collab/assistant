/* 个人助手 · 正式版 */
(() => {
'use strict';

const DAY = 864e5;
const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getTime() + n * DAY);
const today = new Date();
today.setHours(0, 0, 0, 0);
const TODAY = isoOf(today);
const md = d => `${d.getMonth() + 1}月${d.getDate()}日`;
const mdw = d => `${md(d)} ${WD[d.getDay()]}`;
const mdISO = s => mdw(parseISO(s));
const daysUntil = s => Math.round((parseISO(s) - today) / DAY);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const noteTime = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const $ = s => document.querySelector(s);
const phone = $('#phone');

/* ---------- 保存 ---------- */
const KEY = 'pa.data.v1';
const defaults = () => ({
  tasks: [], events: [], notes: [], countdown: [], trash: [],
  settings: { taskRemind: true, countdownRemind: false, showHoliday: true, pinnedStatus: true },
  cache: { weather: null, holiday: {} },
});
function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const j = JSON.parse(raw);
    const d = defaults();
    const cache = Object.assign(d.cache, j.cache || {});
    delete cache.news;
    const settings = Object.assign(d.settings, j.settings || {});
    delete settings.city;
    return {
      tasks: Array.isArray(j.tasks) ? j.tasks : [],
      events: Array.isArray(j.events) ? j.events : [],
      notes: Array.isArray(j.notes) ? j.notes : [],
      countdown: Array.isArray(j.countdown) ? j.countdown : [],
      trash: Array.isArray(j.trash) ? j.trash : [],
      settings,
      cache,
    };
  } catch (e) { return defaults(); }
}
const state = loadState();
const settings = state.settings;
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

/* ---------- 农历节日 ---------- */
const FEST = {
  '元旦节': '元旦', '元旦': '元旦', '春节': '春节', '元宵节': '元宵节', '清明节': '清明节', '清明': '清明节',
  '劳动节': '劳动节', '端午节': '端午节', '中秋节': '中秋节', '国庆节': '国庆节', '圣诞节': '圣诞节',
  '除夕': '除夕', '腊八节': '腊八节',
};
const festMemo = new Map();
function festivalNameOf(d) {
  const key = isoOf(d);
  if (festMemo.has(key)) return festMemo.get(key);
  let name = '';
  try {
    const so = Solar.fromYmd(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const l = so.getLunar();
    const all = so.getFestivals().concat(l.getFestivals());
    if (l.getJieQi() === '清明') all.push('清明');
    if (l.getMonth() === 12 && l.getDay() === 23) all.push('小年');
    for (const f of all) if (FEST[f]) { name = FEST[f]; break; }
  } catch (e) { name = ''; }
  festMemo.set(key, name);
  return name;
}
let cdCache = { day: '', list: [] };
function upcomingFestivals() {
  if (cdCache.day === TODAY) return cdCache.list;
  const list = [];
  for (let i = 0; i < 800; i++) {
    const d = addDays(today, i);
    const name = festivalNameOf(d);
    if (name) list.push({ title: name, date: isoOf(d), fest: true });
  }
  cdCache = { day: TODAY, list };
  return list;
}
function customCountdowns() {
  return state.countdown.filter(c => c.date >= TODAY).map(c => ({ title: c.title, date: c.date, id: c.id }));
}
function allCountdowns() {
  return upcomingFestivals().concat(customCountdowns()).sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------- 放假安排 ---------- */
const holidayPending = new Set();
function holidayOf(dateISO) {
  const map = state.cache.holiday[dateISO.slice(0, 4)];
  return map ? map[dateISO] || null : null;
}
async function loadHoliday(year) {
  year = String(year);
  if (state.cache.holiday[year] || holidayPending.has(year)) return;
  holidayPending.add(year);
  try {
    const r = await fetch(`https://timor.tech/api/holiday/year/${year}`);
    if (!r.ok) throw 0;
    const j = await r.json();
    const map = {};
    Object.values(j.holiday || {}).forEach(h => { if (h.date) map[h.date] = { rest: !!h.holiday, name: h.name || '' }; });
    state.cache.holiday[year] = map;
    save();
    renderMini();
    renderCalendar();
  } catch (e) {
  } finally {
    holidayPending.delete(year);
  }
}

/* ---------- 天气 ---------- */
const DEFAULT_CITY = { lat: 30.2741, lon: 120.1551, name: '杭州' };
const WMO = {
  0: '晴', 1: '晴', 2: '多云', 3: '阴', 45: '雾', 48: '雾',
  51: '毛毛雨', 53: '毛毛雨', 55: '毛毛雨', 56: '冻雨', 57: '冻雨',
  61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨',
  71: '小雪', 73: '中雪', 75: '大雪', 77: '米雪', 80: '阵雨', 81: '阵雨', 82: '阵雨',
  85: '阵雪', 86: '阵雪', 95: '雷阵雨', 96: '雷阵雨', 99: '雷阵雨',
};
const wdesc = c => WMO[c] || '';
let locReq = null;
function nativePosition() {
  if (!window.PAApp || typeof PAApp.getLocation !== 'function') return Promise.resolve(null);
  if (locReq) return locReq;
  locReq = new Promise(resolve => {
    let done = false;
    const finish = v => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (window.__paLoc === hook) window.__paLoc = null;
      locReq = null;
      resolve(v);
    };
    const hook = p => finish(p && isFinite(p.lat) && isFinite(p.lon)
      ? { lat: +(+p.lat).toFixed(4), lon: +(+p.lon).toFixed(4), name: '本地' }
      : null);
    window.__paLoc = hook;
    const timer = setTimeout(() => finish(null), 10000);
    try { PAApp.getLocation(); } catch (e) { finish(null); }
  });
  return locReq;
}
function webPosition(fresh) {
  if (!navigator.geolocation) return Promise.resolve(null);
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (done) return; done = true; clearTimeout(timer); resolve(v); };
    const timer = setTimeout(() => finish(null), 8000);
    navigator.geolocation.getCurrentPosition(
      p => finish({ lat: +p.coords.latitude.toFixed(4), lon: +p.coords.longitude.toFixed(4), name: '本地' }),
      () => finish(null),
      { enableHighAccuracy: false, timeout: 7000, maximumAge: fresh ? 0 : 6 * 3600e3 }
    );
  });
}
async function getPosition(fresh) {
  return (await nativePosition()) || (await webPosition(fresh)) || DEFAULT_CITY;
}
async function updateWeather(force, fresh) {
  const w = state.cache.weather;
  if (!force && w && Date.now() - w.at < 30 * 60e3) { renderWeather(); return; }
  const pos = await getPosition(fresh);
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${pos.lat}&longitude=${pos.lon}&current=temperature_2m,weather_code&timezone=auto`);
    if (!r.ok) throw 0;
    const j = await r.json();
    state.cache.weather = { at: Date.now(), temp: Math.round(j.current.temperature_2m), code: j.current.weather_code, name: pos.name };
    save();
  } catch (e) {}
  renderWeather();
}
function renderWeather() {
  const w = state.cache.weather;
  $('#today-weather').textContent = w ? `${w.name} ${w.temp}° ${wdesc(w.code)}`.trim() : '天气 --';
  const src = $('#locate-city');
  if (src) src.textContent = w ? w.name : '--';
}
let locating = false;
async function locateWeather() {
  if (locating) return;
  locating = true;
  const prev = state.cache.weather;
  toast('正在定位…');
  await updateWeather(true, true);
  locating = false;
  const w = state.cache.weather;
  if (!w || w === prev) return toast('没拿到天气，检查一下网络');
  toast(w.name === '杭州' ? '定位失败，先用杭州的天气' : '已按当前位置更新天气');
}

/* ---------- 通用展示 ---------- */
function relDay(dateISO) {
  if (dateISO === TODAY) return '今天';
  if (dateISO === isoOf(addDays(today, 1))) return '明天';
  if (dateISO === isoOf(addDays(today, -1))) return '昨天';
  return mdw(parseISO(dateISO));
}
const REPEAT_LABEL = { daily: '每天', workdays: '工作日', weekly: '每周', monthly: '每月' };
const taskMeta = t => [t.time || '', REPEAT_LABEL[t.repeat] || ''].filter(Boolean).join(' · ');
function nextRepeatDate(d, repeat) {
  if (repeat === 'daily') return addDays(d, 1);
  if (repeat === 'weekly') return addDays(d, 7);
  if (repeat === 'workdays') {
    let n = addDays(d, 1);
    while (n.getDay() === 0 || n.getDay() === 6) n = addDays(n, 1);
    return n;
  }
  if (repeat === 'monthly') {
    const target = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    return new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last));
  }
  return d;
}
function nextAtOf(t) {
  const [h, min] = (t.time || '09:00').split(':').map(Number);
  let d = parseISO(t.date);
  let at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, min).getTime();
  if (!t.repeat || t.repeat === 'none') return at;
  let guard = 0;
  while (at <= Date.now() && guard++ < 400) {
    d = nextRepeatDate(d, t.repeat);
    at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, min).getTime();
  }
  return at;
}
const taskOrd = t => Number.isFinite(t.ord) ? t.ord : (t.time ? (+t.time.slice(0, 2)) * 60 + (+t.time.slice(3, 5)) : 1440);
const noteOrd = n => Number.isFinite(n.ord) ? n.ord : -n.at;
const pinBtn = (kind, item) => `<button class="pin-btn${item.pinned ? ' is-on' : ''}" data-pin="${kind}" data-id="${item.id}" aria-pressed="${!!item.pinned}" aria-label="${item.pinned ? '取消置顶' : '置顶'}"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z"/></svg></button>`;
const missBtn = t => `<button class="miss-btn" data-miss="${t.id}" aria-label="标记没完成 ${esc(t.title)}"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z"/></svg></button>`;
const delBtn = t => `<button class="del-btn" data-del="${t.id}" aria-label="删除 ${esc(t.title)}"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg></button>`;
const taskItem = (t, opts) => {
  const meta = taskMeta(t);
  const metaHtml = meta ? `<span class="meta num">${meta}</span>` : '';
  if (opts && opts.old && !t.done) {
    return `
  <li class="task is-old${t.missed ? ' is-missed' : ''}">
    <button class="task-body" data-open="task" data-id="${t.id}"><span class="task-title">${esc(t.title)}</span>${metaHtml}</button>
    ${delBtn(t)}
  </li>`;
  }
  return `
  <li class="task${t.done ? ' is-done' : ''}${t.missed ? ' is-missed' : ''}">
    <button class="check" data-id="${t.id}" aria-pressed="${t.done}" aria-label="${t.missed ? '改回未处理' : t.done ? '取消完成' : '完成'} ${esc(t.title)}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${t.missed ? 2.2 : 3}" stroke-linecap="round" stroke-linejoin="round">${t.missed ? '<path d="M7 7l10 10M17 7L7 17"/>' : '<path d="M5 12.5l4.5 4.5L19 7"/>'}</svg>
    </button>
    <button class="task-body" data-open="task" data-id="${t.id}"><span class="task-title">${esc(t.title)}</span>${metaHtml}</button>
    ${!t.done && !t.missed && (!t.repeat || t.repeat === 'none') && t.date >= TODAY ? missBtn(t) : ''}
  </li>`;
};
const eventRow = e => `
  <li><button class="event" data-open="event" data-id="${e.id}">
    <span class="event-time num">${e.time ? esc(e.time) : '全天'}</span><span class="event-title">${esc(e.title)}</span>
  </button></li>`;

/* ---------- 各页渲染 ---------- */
function renderToday() {
  const h = new Date().getHours();
  $('#greeting').textContent = h < 6 ? '夜深了' : h < 12 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
  $('#today-date').textContent = mdw(today);
  renderWeather();

  const list = state.tasks.filter(t => t.date === TODAY).sort((a, b) => taskOrd(a) - taskOrd(b));
  const done = list.filter(t => t.done).length;
  const open = list.length - done;
  const next = allCountdowns()[0];
  let sub = open ? `还有 ${open} 件事没做完` : (list.length ? '今天的事都做完了' : '今天没有要做的任务');
  if (next) {
    const n = daysUntil(next.date);
    sub += n === 0 ? `，今天是「${next.title}」` : `，离「${next.title}」还有 ${n} 天`;
  }
  $('#hero-sub').textContent = sub + '。';

  $('#sprout-ratio').innerHTML = `<b>${done}</b> / ${list.length}`;
  $('#sprout-hint').textContent = !list.length ? '今天没有任务' : done === list.length ? '全部完成' : done ? '继续加油' : '从第一件开始';
  const r = list.length ? done / list.length : 0;
  $('#stem').style.strokeDashoffset = 82 * (1 - r);
  $('.leaf-shape.l1').classList.toggle('is-on', r > 0);
  $('.leaf-shape.l2').classList.toggle('is-on', r >= 0.5);
  $('.leaf-shape.l3').classList.toggle('is-on', r >= 1);

  $('#today-tasks').innerHTML = list.length ? list.map(taskItem).join('') : '<li class="empty">今天没有任务，点“全部任务”去添加</li>';
  const evs = state.events.filter(e => e.date === TODAY).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  $('#today-events').innerHTML = evs.length ? evs.map(eventRow).join('') : '<li class="empty">今天没有日程</li>';
  $('#today-next').innerHTML = next ? `
    <button class="next-day" data-go="countdown">
      <span><span class="name">${esc(next.title)}</span><span class="when num">${mdISO(next.date)}</span></span>
      <span class="left num">${daysUntil(next.date)}<span>天</span></span>
    </button>` : '<div class="empty">还没有可以倒数的日子</div>';
}

let noteQuery = '';
function noteCard(n) {
  const d = new Date(n.at);
  const when = isoOf(d) === TODAY ? `今天 ${noteTime(d)}` : isoOf(d) === isoOf(addDays(today, -1)) ? `昨天 ${noteTime(d)}` : `${md(d)} ${noteTime(d)}`;
  return `<div class="card note${n.pinned ? ' is-pinned' : ''}">
    <button class="note-body" data-open="note" data-id="${n.id}">
      <p class="note-text">${esc(n.text)}</p>
      <span class="note-time num">${when}</span>
    </button>
    ${pinBtn('note', n)}
  </div>`;
}
function renderNotes() {
  const q = noteQuery.trim().toLowerCase();
  const list = [...state.notes].filter(n => !q || (n.text || '').toLowerCase().includes(q));
  if (!list.length) {
    $('#note-list').innerHTML = `<div class="empty">${q ? '没有找到相关笔记' : '还没有笔记'}</div>`;
    return;
  }
  list.sort((a, b) => noteOrd(a) - noteOrd(b));
  if (q) {
    $('#note-list').innerHTML = `<div class="note-block">${list.map(noteCard).join('')}</div>`;
    return;
  }
  const pinned = list.filter(n => n.pinned);
  const rest = list.filter(n => !n.pinned);
  let html = '';
  if (pinned.length) html += `<div class="section-title"><h2>置顶</h2></div><div class="note-block">${pinned.map(noteCard).join('')}</div>`;
  if (rest.length && pinned.length) html += '<div class="section-title" style="margin-top:20px"><h2>全部</h2></div>';
  html += `<div class="note-block">${rest.map(noteCard).join('')}</div>`;
  $('#note-list').innerHTML = html;
}

function taskDateCmp(a, b) {
  if (a.date === b.date) return taskOrd(a) - taskOrd(b);
  const ra = a.date === TODAY ? 0 : a.date > TODAY ? 1 : 2;
  const rb = b.date === TODAY ? 0 : b.date > TODAY ? 1 : 2;
  if (ra !== rb) return ra - rb;
  return ra === 1 ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
}

function renderTasks() {
  if (!state.tasks.length) { $('#task-list').innerHTML = '<div class="empty">还没有任务</div>'; return; }
  const groups = [];
  [...state.tasks]
    .sort(taskDateCmp)
    .forEach(t => {
      const g = relDay(t.date);
      const last = groups[groups.length - 1];
      if (!last || last.title !== g) groups.push({ title: g, list: [t] });
      else last.list.push(t);
    });
  let html = '';
  groups.forEach((g, i) => {
    html += `<div class="section-title" style="margin-top:${i ? '20px' : '0'}"><h2>${g.title}</h2></div><ul class="card">${g.list.map(t => taskItem(t, { old: t.date < TODAY })).join('')}</ul>`;
  });
  $('#task-list').innerHTML = html;
}

function gridHTML(base, mini) {
  const y = base.getFullYear(), m = base.getMonth();
  const offset = (new Date(y, m, 1).getDay() + 6) % 7;
  const total = Math.ceil((offset + new Date(y, m + 1, 0).getDate()) / 7) * 7;
  const start = new Date(y, m, 1 - offset);
  let html = '';
  for (let i = 0; i < total; i++) {
    const d = addDays(start, i);
    const key = isoOf(d);
    const marks = state.tasks.some(t => t.date === key) + state.events.some(e => e.date === key) + state.countdown.some(c => c.date === key);
    const fest = mini || !settings.showHoliday ? '' : festivalNameOf(d);
    const note = fest ? `<span class="cal-fest">${esc(fest)}</span>` : marks ? `<span class="cal-dots">${'<i></i>'.repeat(Math.min(marks, 3))}</span>` : '';
    const h = mini || !settings.showHoliday ? null : holidayOf(key);
    const badge = h ? `<span class="cal-tag${h.rest ? '' : ' is-work'}">${h.rest ? '休' : '班'}</span>` : '';
    const picked = mini ? key === TODAY : key === isoOf(selected);
    html += `<button class="cal-day num${d.getMonth() !== m ? ' is-out' : ''}${!mini && key === TODAY ? ' is-today' : ''}${picked ? ' is-selected' : ''}" data-date="${key}">${badge}${d.getDate()}${note}</button>`;
  }
  return html;
}

function renderMini() {
  $('#mini-title').textContent = `${today.getFullYear()}年${today.getMonth() + 1}月`;
  $('#mini-grid').innerHTML = gridHTML(today, true);
}

function renderCalendar() {
  loadHoliday(view.getFullYear());
  $('#cal-title').textContent = `${view.getFullYear()}年${view.getMonth() + 1}月`;
  $('#cal-grid').innerHTML = gridHTML(view, false);

  const key = isoOf(selected);
  $('#day-title').textContent = key === TODAY ? '今天' : mdw(selected);
  const rows = [];
  const fest = settings.showHoliday ? festivalNameOf(selected) : '';
  if (fest) rows.push(`<li class="event"><span class="event-time">节日</span><span class="event-title">${esc(fest)}</span></li>`);
  const h = settings.showHoliday ? holidayOf(key) : null;
  if (h) rows.push(`<li class="event"><span class="event-time">${h.rest ? '休' : '班'}</span><span class="event-title">${h.rest ? '放假' : '补班'}${h.name ? ' · ' + esc(h.name) : ''}</span></li>`);
  state.events.filter(e => e.date === key).sort((a, b) => (a.time || '').localeCompare(b.time || '')).forEach(e => rows.push(eventRow(e)));
  state.countdown.filter(c => c.date === key).forEach(c => rows.push(`<li><button class="event" data-open="countdown" data-id="${c.id}"><span class="event-time">倒数日</span><span class="event-title">${esc(c.title)}</span></button></li>`));
  state.tasks.filter(t => t.date === key).sort((a, b) => taskOrd(a) - taskOrd(b)).forEach(t => rows.push(taskItem(t)));
  $('#day-items').innerHTML = rows.join('') || '<li class="empty">这一天还没有安排</li>';
}

function renderCountdown() {
  const list = allCountdowns();
  $('#countdown-list').innerHTML = list.map((c, i) => {
    const inner = `<span class="cd-num"><b>${daysUntil(c.date)}</b><span>天</span></span>
      <span><span class="cd-title">${esc(c.title)}</span><span class="meta num">${mdISO(c.date)}</span></span>`;
    const cls = `card cd${i === 0 ? ' cd-first' : ''}`;
    return c.id
      ? `<li><button class="${cls}" data-open="countdown" data-id="${c.id}">${inner}</button></li>`
      : `<li><div class="${cls}">${inner}</div></li>`;
  }).join('');
}

/* ---------- 工具 ---------- */
const TOOLS = {
  link: {
    name: '链接收件箱',
    desc: '提取链接或文案，存成笔记或待办'
  },
  watermark: {
    name: '视频去水印',
    desc: '抖音 / B 站，解析无水印直链并下载'
  },
  image: {
    name: '图片去水印',
    desc: '抖音图文链接，解析无水印图片并保存到相册'
  }
};
let curTool = '';

function openTool(id) {
  const t = TOOLS[id];
  if (!t) return;
  curTool = id;
  $('#tool-grid').hidden = true;
  $('#tool-panel').hidden = false;
  $('#tool-name').textContent = t.name;
  $('#tool-desc').textContent = t.desc;
  document.querySelectorAll('[data-tool-body]').forEach(el => { el.hidden = el.dataset.toolBody !== id; });
  $('#tool-panel').scrollIntoView({ block: 'start' });
}

function closeTool() {
  curTool = '';
  $('#tool-panel').hidden = true;
  $('#tool-grid').hidden = false;
}

async function copyText(s) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(s); return true; }
  } catch (e) {}
  const ta = document.createElement('textarea');
  ta.value = s;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) {}
  ta.remove();
  return ok;
}

function extractLinks(text) {
  const found = text.match(/https?:\/\/[^\s"'，。；、：）)】」>]+|(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s"'，。；、：）)】」>]+/gi) || [];
  const map = new Map();
  found.forEach(s => {
    const clean = s.replace(/[.。,，;；!！?？]+$/, '');
    const key = clean.replace(/^https?:\/\//i, '');
    if (key && !map.has(key)) map.set(key, /^https?:\/\//i.test(clean) ? clean : 'https://' + clean);
  });
  return [...map.values()];
}

const parseState = new Map();
const parsePending = new Map();
let parseSeq = 0;

function registerParse(cb, done, ms = 35000) {
  const timer = setTimeout(() => {
    if (!parsePending.has(cb)) return;
    parsePending.delete(cb);
    done({ ok: false, msg: '解析超时，请检查网络后重试' });
  }, ms);
  parsePending.set(cb, obj => {
    clearTimeout(timer);
    done(obj);
  });
}

window.__paParse = (cb, json) => {
  const done = parsePending.get(cb);
  if (!done) return;
  parsePending.delete(cb);
  let obj;
  try { obj = JSON.parse(json); } catch (e) { obj = { ok: false, msg: '解析服务返回的不是 JSON' }; }
  done(obj);
};

const dlPending = new Map();
const dlProgress = new Map();
window.__paDlProg = (cb, pct, received, total) => {
  const fn = dlProgress.get(cb);
  if (fn) fn(pct, received, total);
};
window.__paDl = (cb, msg) => {
  dlProgress.delete(cb);
  const done = dlPending.get(cb);
  if (!done) return;
  dlPending.delete(cb);
  done(msg);
};

function renderLinkTool(links) {
  const box = $('#link-out');
  if (!links.length) { box.innerHTML = '<div class="tool-stat">这段文案里没有找到链接</div>'; return; }
  const rows = links.map(l => {
    const v = esc(l);
    return `<div class="tool-link"><span class="u">${v}</span><button class="tool-mini" type="button" data-act="copy" data-v="${v}">复制</button><button class="tool-mini" type="button" data-act="note" data-v="${v}">笔记</button><button class="tool-mini" type="button" data-act="task" data-v="${v}">待办</button></div>`;
  }).join('');
  box.innerHTML = `<div class="tool-stat">找到 ${links.length} 个链接</div><div class="card tool-links">${rows}</div>`;
}

/* 提取文案：优先从抖音/B站链接解析作品文案，否则清理分享口令留下正文 */
function cleanCopy(text) {
  let s = String(text || '');
  s = s.replace(/https?:\/\/[^\s"'，。；、：）)】」>]+|(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s"'，。；、：）)】」>]+/gi, ' ');
  s = s.replace(/复制打开抖音[，,]?/g, ' ')
    .replace(/复制此链接[，,]?/g, ' ')
    .replace(/打开Dou音搜索[，,]?/g, ' ')
    .replace(/打开抖音搜索[，,]?/g, ' ')
    .replace(/直接观看视频[！!。]?/g, ' ')
    .replace(/长按复制此条消息[，,]?/g, ' ')
    .replace(/查看TA的更多作品[。！!]?/g, ' ')
    .replace(/看看【[^】]*的作品】/g, ' ');
  s = s.replace(/\s+/g, ' ').replace(/^[\s，,。.、:：;；\-]+|[\s，,、:：;；\-]+$/g, '').trim();
  return s;
}

function renderCopy(text, err) {
  const box = $('#link-out');
  if (!text) { box.innerHTML = `<div class="tool-res is-err">${esc(err || '没有可提取的文案')}</div>`; return; }
  const v = esc(text);
  box.innerHTML = `<div class="tool-stat">提取到文案</div><div class="card"><div class="tool-copy"><div class="tool-copy-text">${v}</div><div class="tool-actions"><button class="tool-mini" type="button" data-act="copy" data-v="${v}">复制</button><button class="tool-mini" type="button" data-act="note" data-v="${v}">笔记</button><button class="tool-mini" type="button" data-act="task" data-v="${v}">待办</button></div></div></div>`;
}

function runLinkTool() {
  const text = $('#link-in').value.trim();
  if (!text) { toast(linkMode === 'link' ? '先粘一条分享文案' : '先粘一段文案或链接'); return; }
  if (linkMode === 'link') { renderLinkTool(extractLinks(text)); return; }
  const links = extractLinks(text);
  const clean = cleanCopy(text);
  if (links.length && window.PAApp && typeof PAApp.parse === 'function') {
    $('#link-out').innerHTML = '<div class="tool-stat">正在获取文案…</div>';
    const cb = 't' + (++parseSeq);
    registerParse(cb, obj => {
      if (obj && obj.ok && obj.title && obj.title.trim()) renderCopy(obj.title.trim());
      else if (clean) renderCopy(clean);
      else renderCopy('', (obj && obj.msg) || '没能提取到文案');
    });
    try { PAApp.parse(links[0], cb); }
    catch (e) { if (clean) renderCopy(clean); else renderCopy('', '调用失败：' + e.message); }
    return;
  }
  renderCopy(clean);
}

let wmLinks = [];

function renderWm(links) {
  wmLinks = links;
  parseState.clear();
  paintWm();
}

function paintWm() {
  const box = $('#wm-out');
  if (!wmLinks.length) { box.innerHTML = '<div class="tool-stat">没有识别到链接</div>'; return; }
  const rows = wmLinks.map(l => {
    const st = parseState.get(l) || {};
    const v = esc(l);
    const btn = st.status === 'loading'
      ? '<button class="tool-mini" type="button" disabled>解析中</button>'
      : `<button class="tool-mini" type="button" data-act="parse" data-v="${v}">去水印</button>`;
    let extra = '';
    if (st.status === 'ok' && st.data) {
      const d = st.data;
      if (!d.video && d.images && d.images.length) {
        extra = '<div class="tool-res is-err">这是图文作品，没有视频，请改用「图片去水印」</div>';
      } else if (!d.video) {
        extra = '<div class="tool-res is-err">没有解析到视频直链</div>';
      } else {
        const direct = d.video;
        const name = ((d.title || '视频').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 50) || '视频') + '.mp4';
        extra = `<div class="tool-res">
          ${d.title ? `<div class="tool-res-title">${esc(d.title)}</div>` : ''}
          <div class="tool-res-url">${esc(direct)}</div>
          <div class="tool-actions"><button class="tool-mini" type="button" data-act="dl" data-v="${esc(direct)}" data-name="${esc(name)}" data-ref="${esc(d.referer || '')}" data-ua="${esc(d.ua || '')}">下载</button><button class="tool-mini" type="button" data-act="copy" data-v="${esc(direct)}">复制直链</button></div>
        </div>`;
      }
    } else if (st.status === 'err') {
      extra = `<div class="tool-res is-err">${esc(st.msg || '解析失败')}</div>`;
    }
    return `<div class="tool-link-wrap"><div class="tool-link"><span class="u">${v}</span>${btn}</div>${extra}</div>`;
  }).join('');
  box.innerHTML = `<div class="tool-stat">识别到 ${wmLinks.length} 个链接</div><div class="card tool-links">${rows}</div>`;
}

function parseLink(link) {
  if (!window.PAApp || typeof PAApp.parse !== 'function') { toast('当前环境不能解析'); return; }
  parseState.set(link, { status: 'loading' });
  paintWm();
  const cb = 'p' + (++parseSeq);
  registerParse(cb, obj => {
    if (obj && obj.ok) parseState.set(link, { status: 'ok', data: obj });
    else parseState.set(link, { status: 'err', msg: (obj && obj.msg) || '解析失败' });
    paintWm();
  });
  try { PAApp.parse(link, cb); }
  catch (e) { parseState.set(link, { status: 'err', msg: '调用失败：' + e.message }); paintWm(); }
}

function addToolNote(text) {
  if (!text) return;
  state.notes.push({ id: uid('n'), text, at: Date.now() });
  save();
  renderAll();
  toast('已存为笔记');
}

function addToolTask(text) {
  if (!text) return;
  state.tasks.push({ id: uid('t'), title: text, date: TODAY, time: '', repeat: 'none', done: false });
  save();
  renderAll();
  toast('已存为待办');
}

/* ---------- 导航 ---------- */
const pages = Object.fromEntries(['today', 'notes', 'tasks', 'calendar', 'tools', 'trash'].map(k => [k, $('#page-' + k)]));
let current = 'today';
let selected = today;
let view = new Date(today.getFullYear(), today.getMonth(), 1);
let calView = 'calendar';

function setView(v) {
  calView = v;
  $('#view-calendar').hidden = v !== 'calendar';
  $('#view-countdown').hidden = v !== 'countdown';
  document.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('is-active', b.dataset.view === v));
  updateFab();
}
function updateFab() {
  const map = { notes: ['note', '写笔记'], tasks: ['task', '添加任务'] };
  if (current === 'calendar' && calView === 'countdown') map.calendar = ['countdown', '添加倒数日'];
  const fabFor = map[current];
  $('#fab').classList.toggle('is-hidden', !fabFor);
  if (fabFor) { $('#fab').dataset.editor = fabFor[0]; $('#fab-label').textContent = fabFor[1]; }
}
function show(page) {
  if (page === 'menu') { openDrawer(); page = 'today'; }
  const v = page === 'countdown' ? 'countdown' : null;
  if (v) page = 'calendar';
  current = page;
  if (location.hash !== '#' + page) history.replaceState(null, '', '#' + page);
  Object.entries(pages).forEach(([k, el]) => el.classList.toggle('is-active', k === page));
  pages[page].scrollTop = 0;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('is-active', b.dataset.page === page));
  if (v) setView(v);
  updateFab();
}

/* ---------- 编辑页 ---------- */
const ICONS = {
  date: '<svg viewBox="0 0 24 24"><path d="M20 3h-1V1h-2v2H7V1H5v2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 18H4V8h16v13z"/></svg>',
  time: '<svg viewBox="0 0 24 24"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/></svg>',
  repeat: '<svg viewBox="0 0 24 24"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>',
};
const rowDate = v => `<label class="ed-row">${ICONS.date}<span class="ed-label">日期</span><input class="ed-control num" name="date" type="date" value="${v}" aria-label="日期"></label>`;
const rowTime = v => `<label class="ed-row">${ICONS.time}<span class="ed-label">时间</span><input class="ed-control num" name="time" type="time" value="${v}" aria-label="时间"></label>`;
const FIELDS = {
  note: (date, item) => `<textarea class="ed-note" name="text" aria-label="笔记内容" placeholder="想到什么？">${item ? esc(item.text) : ''}</textarea>`,
  task: (date, item) => `
    <textarea class="ed-title ed-grow" name="title" rows="1" aria-label="任务名称" placeholder="要做什么？">${item ? esc(item.title) : ''}</textarea>
    <div class="ed-rows">
      ${rowDate(item ? item.date : date)}
      ${rowTime(item ? item.time : '')}
      <label class="ed-row">${ICONS.repeat}<span class="ed-label">重复</span><select class="ed-control" name="repeat" aria-label="重复">${[['none', '不重复'], ['daily', '每天'], ['workdays', '每个工作日'], ['weekly', '每周'], ['monthly', '每月']].map(([v, l]) => `<option value="${v}"${(item ? (item.repeat || 'none') : 'none') === v ? ' selected' : ''}>${l}</option>`).join('')}</select><svg class="ed-chev" viewBox="0 0 24 24"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/></svg></label>
    </div>`,
  event: (date, item) => `
    <input class="ed-title" name="title" aria-label="日程名称" placeholder="什么事？" value="${item ? esc(item.title) : ''}">
    <div class="ed-rows">
      ${rowDate(item ? item.date : date)}
      ${rowTime(item ? item.time : '')}
    </div>`,
  countdown: (date, item) => `
    <input class="ed-title" name="title" aria-label="名称" placeholder="是什么日子？" value="${item ? esc(item.title) : ''}">
    <div class="ed-rows">${rowDate(item ? item.date : date)}</div>`,
};
const LISTS = { note: state.notes, task: state.tasks, event: state.events, countdown: state.countdown };
let editorState = null;
let deleteTimer;
let rowDelTimer;

const fitGrow = el => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; };
$('#ed-fields').addEventListener('input', e => { if (e.target.classList.contains('ed-grow')) fitGrow(e.target); });
function openEditor(kind, date = TODAY, item = null, mode = 'add') {
  editorState = { kind, item, mode };
  $('#ed-fields').innerHTML = FIELDS[kind](date, mode === 'edit' ? item : null);
  const grow = $('#ed-fields .ed-grow');
  if (grow) fitGrow(grow);
  const del = $('#ed-delete');
  del.hidden = mode !== 'edit';
  del.classList.remove('is-armed');
  clearTimeout(deleteTimer);
  if (!(history.state && history.state.ed)) history.pushState({ ed: 1 }, '');
  const ed = $('#editor');
  ed.inert = false;
  ed.setAttribute('aria-hidden', 'false');
  phone.classList.add('is-editor');
  if (mode === 'add') ed.querySelector('textarea,input:not([type=date]):not([type=time])')?.focus();
}
function hideEditor() {
  const ed = $('#editor');
  phone.classList.remove('is-editor');
  ed.inert = true;
  ed.setAttribute('aria-hidden', 'true');
  editorState = null;
}
const closeEditor = () => {
  if (!editorState) return;
  hideEditor();
  if (history.state && history.state.ed) history.back();
};
window.addEventListener('popstate', () => { if (editorState) hideEditor(); });
const openDrawer = () => phone.classList.add('is-drawer');
const closeDrawer = () => phone.classList.remove('is-drawer');

function applySettings() {
  document.querySelectorAll('.switch[data-setting]').forEach(sw => {
    const on = !!settings[sw.dataset.setting];
    sw.classList.toggle('is-on', on);
    sw.setAttribute('aria-checked', on);
  });
}

/* ---------- 提醒 ---------- */
const fired = new Set();
function reminderList() {
  const out = [];
  if (settings.taskRemind) {
    state.tasks.forEach(t => {
      if (t.done || !t.time) return;
      const at = nextAtOf(t);
      if (at > Date.now()) out.push({ id: 't-' + t.id, title: '任务提醒', body: t.title, at, repeat: t.repeat || 'none' });
    });
  }
  if (settings.countdownRemind) {
    allCountdowns().slice(0, 24).forEach(c => {
      const at = new Date(`${c.date}T09:00`).getTime() - DAY;
      if (at > Date.now()) out.push({ id: 'c-' + c.date + '-' + c.title, title: `明天是${c.title}`, body: '提前一天提醒你', at });
    });
  }
  return out;
}
function syncPinned() {
  if (!window.PAApp || typeof window.PAApp.setPinnedStatus !== 'function') return;
  let payload = '';
  if (settings.pinnedStatus) {
    const list = state.tasks.filter(t => t.date === TODAY && !t.done).sort((a, b) => taskOrd(a) - taskOrd(b));
    if (list.length) {
      payload = JSON.stringify({
        count: list.length,
        lines: list.map(t => (t.time ? t.time + ' ' : '') + t.title.replace(/\s+/g, ' ')),
      });
    }
  }
  try { window.PAApp.setPinnedStatus(payload); } catch (e) {}
}
function syncReminders() {
  syncPinned();
  if (!window.PAApp || !window.PAApp.setAlarms) return;
  try {
    window.PAApp.setAlarms(JSON.stringify(reminderList().map(r => ({ id: r.id, title: r.title, body: r.body, at: r.at, repeat: r.repeat || 'none' }))));
  } catch (e) {}
}
/* ---------- 回收站 ---------- */
const TRASH_TTL = 7 * DAY;
let trashFrom = 'today';
let trashClearTimer;
function purgeTrash() {
  if (!Array.isArray(state.trash)) state.trash = [];
  const now = Date.now();
  const next = state.trash.filter(x => x && x.item && x.at + TRASH_TTL > now);
  if (next.length !== state.trash.length) { state.trash = next; save(); }
}
function toTrash(kind, item) {
  purgeTrash();
  state.trash.unshift({ id: uid('r'), kind, item: JSON.parse(JSON.stringify(item)), at: Date.now() });
}
function trashItem(x) {
  const left = Math.max(1, Math.ceil((x.at + TRASH_TTL - Date.now()) / DAY));
  const isTask = x.kind === 'task';
  const title = isTask ? x.item.title : x.item.text;
  return `<li class="trash-item">
    <div class="trash-body"><span class="trash-title">${esc(title)}</span><span class="meta num">${isTask ? '任务' : '笔记'} · 剩 ${left} 天</span></div>
    <button class="trash-btn" type="button" data-restore="${x.id}">恢复</button>
    <button class="trash-btn is-danger" type="button" data-purge="${x.id}">彻底删除</button>
  </li>`;
}
function renderTrash() {
  purgeTrash();
  const list = state.trash.slice().sort((a, b) => b.at - a.at);
  $('#trash-count').textContent = list.length ? String(list.length) : '';
  $('#trash-clear').hidden = !list.length;
  $('#trash-list').innerHTML = list.length ? `<ul class="card">${list.map(trashItem).join('')}</ul>` : '<div class="empty">回收站是空的</div>';
}
function resetTrashClear() {
  clearTimeout(trashClearTimer);
  const btn = $('#trash-clear');
  btn.classList.remove('is-armed');
  btn.textContent = '清空';
}
$('#trash-btn').addEventListener('click', () => {
  closeDrawer();
  if (current !== 'trash') trashFrom = current;
  show('trash');
});
$('#trash-back').addEventListener('click', () => show(isPage(trashFrom) && trashFrom !== 'trash' ? trashFrom : 'today'));
$('#trash-clear').addEventListener('click', () => {
  const btn = $('#trash-clear');
  if (!state.trash.length) return;
  if (!btn.classList.contains('is-armed')) {
    btn.classList.add('is-armed');
    btn.textContent = '再点一次清空';
    clearTimeout(trashClearTimer);
    trashClearTimer = setTimeout(resetTrashClear, 3000);
    return;
  }
  resetTrashClear();
  state.trash = [];
  save();
  renderTrash();
  toast('已清空回收站');
});
setInterval(() => {
  if (window.PAApp) return;
  const now = Date.now();
  reminderList().forEach(r => {
    if (r.at <= now && r.at > now - 90e3 && !fired.has(r.id)) {
      fired.add(r.id);
      toast(`${r.title}：${r.body}`);
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification(r.title, { body: r.body }); } catch (e) {}
      }
    }
  });
}, 20000);

/* ---------- 备份 ---------- */
function exportData() {
  const json = JSON.stringify(state, null, 2);
  if (window.PAApp && window.PAApp.saveBackup) {
    try {
      const ok = window.PAApp.saveBackup(json);
      toast(ok ? '备份已存到手机“下载”文件夹' : '备份保存失败');
    } catch (e) { toast('备份保存失败'); }
    return;
  }
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `个人助手备份-${TODAY}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('备份文件已下载');
}
function importData(file) {  const fr = new FileReader();
  fr.onload = () => {
    try {
      const j = JSON.parse(fr.result);
      if (!['tasks', 'events', 'notes', 'countdown'].every(k => Array.isArray(j[k]))) throw 0;
      state.tasks = j.tasks;
      state.events = j.events;
      state.notes = j.notes;
      state.countdown = j.countdown;
      if (j.settings && typeof j.settings === 'object') Object.assign(settings, j.settings);
      delete settings.city;
      if (j.cache && typeof j.cache === 'object') { Object.assign(state.cache, j.cache); delete state.cache.news; }
      save();
      applySettings();
      renderAll();
      syncReminders();
      toast('已恢复备份');
    } catch (e) { toast('这个文件不是有效的备份'); }
  };
  fr.readAsText(file);
}

/* ---------- 交互 ---------- */
let toastTimer;
function toast(msg, ms, type) {
  const el = $('#toast');
  const t = type || (/失败|不能|没有|无效|错误|先/.test(msg) ? 'err'
    : /完成|成功|已保存|已复制|已删除|已存|已恢复/.test(msg) ? 'ok'
    : /…$|^正在|^开始/.test(msg) ? 'loading' : 'info');
  el.className = 'toast is-on is-' + t;
  el.querySelector('.toast-msg').textContent = msg;
  el.querySelector('.toast-ico').textContent = t === 'ok' ? '✓' : t === 'err' ? '!' : t === 'loading' ? '' : 'i';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), ms || 2200);
}

document.addEventListener('click', e => {
  const tab = e.target.closest('.tab');
  if (tab) return show(tab.dataset.page);
  const seg = e.target.closest('.seg-btn');
  if (seg) return setView(seg.dataset.view);
  if (e.target.closest('[data-drawer]')) return openDrawer();
  const sw = e.target.closest('.switch');
  if (sw) {
    const key = sw.dataset.setting;
    settings[key] = !settings[key];
    save();
    applySettings();
    if (key === 'showHoliday') { renderMini(); renderCalendar(); }
    if (key === 'pinnedStatus') syncPinned();
    if (key === 'taskRemind' || key === 'countdownRemind') {
      syncReminders();
      if (settings[key] && !window.PAApp && 'Notification' in window && Notification.permission === 'default') {
        try { Notification.requestPermission(); } catch (err) {}
      }
    }
    return;
  }
  const go = e.target.closest('[data-go]');
  if (go) return show(go.dataset.go);
  const opener = e.target.closest('[data-editor]');
  if (opener) return openEditor(opener.dataset.editor);
  const pin = e.target.closest('[data-pin]');
  if (pin) {
    const arr = pin.dataset.pin === 'task' ? state.tasks : state.notes;
    const item = arr.find(x => String(x.id) === pin.dataset.id);
    if (item) {
      item.pinned = !item.pinned;
      save();
      renderToday();
      renderNotes();
      renderTasks();
      toast(item.pinned ? '已置顶' : '已取消置顶');
    }
    return;
  }
  const entry = e.target.closest('[data-open]');
  if (entry) {
    const item = LISTS[entry.dataset.open].find(x => String(x.id) === entry.dataset.id);
    if (item) openEditor(entry.dataset.open, TODAY, item, 'edit');
    return;
  }
  const restore = e.target.closest('[data-restore]');
  if (restore) {
    const i = state.trash.findIndex(x => x.id === restore.dataset.restore);
    if (i >= 0) {
      const x = state.trash.splice(i, 1)[0];
      (x.kind === 'task' ? state.tasks : state.notes).push(x.item);
      save();
      renderAll();
      syncReminders();
      toast('已恢复');
    }
    return;
  }
  const purge = e.target.closest('[data-purge]');
  if (purge) {
    const i = state.trash.findIndex(x => x.id === purge.dataset.purge);
    if (i >= 0) {
      state.trash.splice(i, 1);
      save();
      renderTrash();
      toast('已彻底删除');
    }
    return;
  }
  const del = e.target.closest('[data-del]');
  if (del) {
    const idx = state.tasks.findIndex(x => String(x.id) === del.dataset.del);
    if (idx < 0) return;
    if (!del.dataset.armed) {
      del.dataset.armed = '1';
      del.classList.add('is-armed');
      toast('再点一次删除');
      clearTimeout(rowDelTimer);
      rowDelTimer = setTimeout(() => {
        if (del.isConnected) { del.dataset.armed = ''; del.classList.remove('is-armed'); }
      }, 3000);
      return;
    }
    const removed = state.tasks.splice(idx, 1)[0];
    toTrash('task', removed);
    save();
    renderAll();
    syncReminders();
    toast('已删除');
    return;
  }
  const miss = e.target.closest('[data-miss]');
  if (miss) {
    const t = state.tasks.find(x => String(x.id) === miss.dataset.miss);
    if (t) {
      t.missed = true;
      t.done = false;
      save();
      renderToday();
      renderTasks();
      renderCalendar();
      syncReminders();
      toast('已记为没完成');
    }
    return;
  }
  const check = e.target.closest('.check');
  if (check) {
    const t = state.tasks.find(x => String(x.id) === check.dataset.id);
    if (t) {
      if (t.missed) {
        t.missed = false;
        toast('已改回未处理');
      } else if (t.repeat && t.repeat !== 'none' && !t.done) {
        let d = parseISO(t.date);
        do { d = nextRepeatDate(d, t.repeat); } while (isoOf(d) <= TODAY);
        t.date = isoOf(d);
        toast(`已完成，下次 ${mdw(d)}`);
      } else {
        t.done = !t.done;
      }
      save();
      renderToday();
      renderTasks();
      renderCalendar();
      syncReminders();
    }
    return;
  }
  const day = e.target.closest('.cal-day');
  if (day) {
    selected = parseISO(day.dataset.date);
    renderCalendar();
    if (day.closest('.mini')) show('calendar');
  }
});

/* ---------- 长按拖动排序 ---------- */
const HOLD_MS = 450, CANCEL_DIST = 10;
const drag = { el: null, block: null, kind: '', timer: 0, sx: 0, sy: 0, startTop: 0, lastY: 0, ty: 0, active: false, suppress: false, raf: 0 };

const dragPoint = e => {
  const t = e.touches && e.touches[0];
  return t ? { x: t.clientX, y: t.clientY } : { x: e.clientX, y: e.clientY };
};
function dragTarget(target) {
  if (!target || !target.closest || target.closest('.check, .pin-btn, .miss-btn, .del-btn')) return null;
  return target.closest('#page-tasks .task, #today-tasks .task') || target.closest('#page-notes .note');
}
function clearHold() {
  clearTimeout(drag.timer);
  drag.timer = 0;
}
function beginDrag() {
  if (!drag.el || !drag.el.isConnected) return;
  drag.active = true;
  drag.suppress = true;
  drag.block = drag.kind === 'task' ? drag.el.parentElement : drag.el.closest('.note-block');
  drag.startTop = drag.el.getBoundingClientRect().top;
  drag.ty = 0;
  drag.el.classList.add('is-dragging');
  document.body.classList.add('is-reordering');
  try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}
  drag.raf = requestAnimationFrame(dragTick);
}
function placeDrag(clientY) {
  const el = drag.el;
  const layoutTop = el.getBoundingClientRect().top - drag.ty;
  drag.ty = drag.startTop + (clientY - drag.sy) - layoutTop;
  el.style.transform = `translateY(${drag.ty}px) scale(1.015)`;
}
function reorderDrag(clientY) {
  const el = drag.el, block = drag.block;
  if (!block) return;
  const kids = [...block.children].filter(k => k !== el);
  let ref = null;
  for (const k of kids) {
    const r = k.getBoundingClientRect();
    if (clientY < r.top + r.height / 2) { ref = k; break; }
  }
  if (ref ? el.nextElementSibling === ref : el === block.lastElementChild) return;
  const before = new Map([...block.children].map(k => [k, k.getBoundingClientRect().top]));
  if (ref) block.insertBefore(el, ref);
  else block.appendChild(el);
  [...block.children].forEach(k => {
    if (k === el) return;
    const dy = before.get(k) - k.getBoundingClientRect().top;
    if (dy) {
      k.style.transition = 'none';
      k.style.transform = `translateY(${dy}px)`;
      requestAnimationFrame(() => {
        k.style.transition = 'transform .16s ease';
        k.style.transform = '';
      });
    }
  });
  placeDrag(clientY);
}
function dragScroll(clientY) {
  const page = drag.el && drag.el.closest('.page');
  if (!page) return false;
  const r = page.getBoundingClientRect(), edge = 70;
  let d = 0;
  if (clientY < r.top + edge) d = -Math.ceil((r.top + edge - clientY) / 5);
  else if (clientY > r.bottom - edge) d = Math.ceil((clientY - (r.bottom - edge)) / 5);
  if (!d) return false;
  page.scrollTop += d;
  return true;
}
function dragTick() {
  if (!drag.active) return;
  if (dragScroll(drag.lastY)) {
    placeDrag(drag.lastY);
    reorderDrag(drag.lastY);
  }
  drag.raf = requestAnimationFrame(dragTick);
}
function endDrag() {
  clearHold();
  if (!drag.active) { drag.el = null; drag.block = null; return; }
  const el = drag.el, block = drag.block, kind = drag.kind;
  drag.active = false;
  cancelAnimationFrame(drag.raf);
  document.body.classList.remove('is-reordering');
  el.classList.remove('is-dragging');
  el.style.transform = '';
  [...block.children].forEach(k => { k.style.transition = ''; k.style.transform = ''; });
  saveDragOrderFor(kind, block);
  drag.el = null;
  drag.block = null;
}
function saveDragOrderFor(kind, block) {
  if (kind === 'task') {
    [...block.children].forEach((li, i) => {
      const b = li.querySelector('.task-body');
      const t = b && state.tasks.find(x => String(x.id) === b.dataset.id);
      if (t) t.ord = i;
    });
    save();
    renderToday();
    renderTasks();
    renderCalendar();
    syncPinned();
  } else {
    let i = 0;
    document.querySelectorAll('#note-list .note-block .note').forEach(card => {
      const b = card.querySelector('.note-body');
      const n = b && state.notes.find(x => String(x.id) === b.dataset.id);
      if (n) n.ord = i++;
    });
    save();
  }
}
function onDragDown(e) {
  if (e.type === 'mousedown' && e.button !== 0) return;
  if (drag.active) return;
  const item = dragTarget(e.target);
  drag.suppress = false;
  if (!item) return;
  const kind = item.classList.contains('task') ? 'task' : 'note';
  if (kind === 'note' && noteQuery.trim()) return;
  const p = dragPoint(e);
  drag.el = item;
  drag.kind = kind;
  drag.sx = p.x;
  drag.sy = p.y;
  drag.lastY = p.y;
  clearHold();
  drag.timer = setTimeout(beginDrag, HOLD_MS);
}
function onDragMove(e) {
  if (!drag.el) return;
  const p = dragPoint(e);
  if (!drag.active) {
    if (Math.abs(p.x - drag.sx) > CANCEL_DIST || Math.abs(p.y - drag.sy) > CANCEL_DIST) clearHold();
    return;
  }
  if (e.cancelable) e.preventDefault();
  drag.lastY = p.y;
  placeDrag(p.y);
  reorderDrag(p.y);
}
function onDragUp() {
  endDrag();
}
document.addEventListener('touchstart', onDragDown, { passive: true });
document.addEventListener('touchmove', onDragMove, { passive: false });
document.addEventListener('touchend', onDragUp);
document.addEventListener('touchcancel', onDragUp);
document.addEventListener('mousedown', onDragDown);
document.addEventListener('mousemove', onDragMove);
document.addEventListener('mouseup', onDragUp);
document.addEventListener('click', e => {
  if (!drag.suppress) return;
  drag.suppress = false;
  e.stopPropagation();
  e.preventDefault();
}, true);

$('#cal-prev').addEventListener('click', () => { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); renderCalendar(); });
$('#cal-next').addEventListener('click', () => { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); renderCalendar(); });
$('#note-search').addEventListener('input', e => { noteQuery = e.target.value; renderNotes(); });
$('#day-add').addEventListener('click', () => openEditor('task', isoOf(selected)));
$('#day-add-event').addEventListener('click', () => openEditor('event', isoOf(selected)));
$('#export-btn').addEventListener('click', () => { closeDrawer(); exportData(); });
$('#restore-btn').addEventListener('click', () => { closeDrawer(); $('#restore-file').click(); });
$('#locate-btn').addEventListener('click', () => { closeDrawer(); locateWeather(); });
$('#today-weather').addEventListener('click', locateWeather);
$('#restore-file').addEventListener('change', e => {
  const f = e.target.files[0];
  if (f) importData(f);
  e.target.value = '';
});
$('#backdrop').addEventListener('click', closeDrawer);
$('#drawer-close').addEventListener('click', closeDrawer);
$('#ed-back').addEventListener('click', closeEditor);
$('#ed-delete').addEventListener('click', () => {
  if (!editorState || editorState.mode !== 'edit') return;
  const btn = $('#ed-delete');
  if (!btn.classList.contains('is-armed')) {
    btn.classList.add('is-armed');
    clearTimeout(deleteTimer);
    deleteTimer = setTimeout(() => btn.classList.remove('is-armed'), 3000);
    return;
  }
  clearTimeout(deleteTimer);
  const { kind, item } = editorState;
  LISTS[kind].splice(LISTS[kind].indexOf(item), 1);
  if (kind === 'task' || kind === 'note') toTrash(kind, item);
  save();
  closeEditor();
  renderAll();
  syncReminders();
  toast('已删除');
});

$('#ed-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (!editorState) return;
  const { kind, item, mode } = editorState;
  const val = n => { const el = e.target.elements[n]; return el ? el.value.trim() : ''; };

  if (kind === 'note') {
    if (!val('text')) return toast('先写点内容再保存');
    if (item) item.text = val('text');
    else state.notes.unshift({ id: uid('n'), at: Date.now(), text: val('text') });
  } else {
    const date = val('date');
    if (!val('title')) return toast('先写个名称再保存');
    if (!date) return toast('先选好日期');
    if (kind === 'task') {
      const repeat = val('repeat') || 'none';
      if (item) Object.assign(item, { title: val('title'), date, time: val('time'), repeat });
      else state.tasks.push({ id: uid('t'), title: val('title'), date, time: val('time'), repeat, done: false });
    } else if (kind === 'event') {
      if (item) Object.assign(item, { title: val('title'), date, time: val('time') });
      else state.events.push({ id: uid('e'), title: val('title'), date, time: val('time') });
    } else {
      if (item) Object.assign(item, { title: val('title'), date });
      else state.countdown.push({ id: uid('c'), title: val('title'), date });
    }
  }
  save();
  closeEditor();
  renderAll();
  syncReminders();
  toast(mode === 'edit' ? '已保存' : '已添加');
});

document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeEditor(); closeDrawer(); } });

/* ---------- 工具交互 ---------- */
$('#tool-grid').addEventListener('click', e => {
  const b = e.target.closest('[data-tool]');
  if (b) openTool(b.dataset.tool);
});
$('#tool-back').addEventListener('click', closeTool);

let linkMode = 'link';
$('#link-mode').addEventListener('click', e => {
  const b = e.target.closest('[data-mode]');
  if (!b) return;
  linkMode = b.dataset.mode;
  document.querySelectorAll('#link-mode .lm-btn').forEach(x => x.classList.toggle('is-active', x === b));
  $('#link-run').textContent = linkMode === 'link' ? '提取链接' : '提取文案';
  $('#link-in').placeholder = linkMode === 'link'
    ? '粘贴一条分享文案或链接，例如：3.28 复制打开抖音，看看…… https://v.douyin.com/xxxx/'
    : '粘贴一段分享文案或作品链接，自动去掉链接和分享口令，只留正文';
  $('#link-out').innerHTML = '';
});
$('#link-run').addEventListener('click', runLinkTool);
$('#link-paste').addEventListener('click', async () => {
  try {
    const t = await navigator.clipboard.readText();
    if (!t) { toast('剪贴板是空的'); return; }
    $('#link-in').value = t;
  } catch (e) { toast('读不到剪贴板，请长按输入框粘贴'); }
});
$('#link-clear').addEventListener('click', () => {
  $('#link-in').value = '';
  $('#link-out').innerHTML = '';
});
$('#link-out').addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const val = b.dataset.v;
  if (b.dataset.act === 'copy') toast(await copyText(val) ? '已复制' : '复制失败，请手动选择');
  else if (b.dataset.act === 'note') addToolNote(val);
  else if (b.dataset.act === 'task') addToolTask(val);
});

$('#wm-run').addEventListener('click', () => {
  const text = $('#wm-in').value.trim();
  if (!text) { toast('先粘视频链接'); return; }
  renderWm(extractLinks(text));
});
$('#wm-paste').addEventListener('click', async () => {
  try {
    const t = await navigator.clipboard.readText();
    if (!t) { toast('剪贴板是空的'); return; }
    $('#wm-in').value = t;
  } catch (e) { toast('读不到剪贴板，请长按输入框粘贴'); }
});
$('#wm-clear').addEventListener('click', () => {
  $('#wm-in').value = '';
  $('#wm-out').innerHTML = '';
  wmLinks = [];
  parseState.clear();
});
$('#wm-out').addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const val = b.dataset.v;
  if (b.dataset.act === 'copy') toast(await copyText(val) ? '已复制' : '复制失败，请手动选择');
  else if (b.dataset.act === 'parse') parseLink(val);
  else if (b.dataset.act === 'dl') {
    if (b.disabled) return;
    if (!window.PAApp || typeof PAApp.saveVideo !== 'function') { toast('当前环境不能下载'); return; }
    const cb = 'd' + (++parseSeq);
    b.disabled = true;
    b.textContent = '下载中…';
    dlProgress.set(cb, (pct, received) => {
      if (!b.isConnected) return;
      if (pct >= 0) b.textContent = `下载中 ${pct}%`;
      else if (received > 0) b.textContent = `下载中 ${(received / 1048576).toFixed(1)}MB`;
    });
    dlPending.set(cb, msg => {
      if (b.isConnected) {
        b.disabled = false;
        b.textContent = msg === '下载完成' ? '已下载' : '重试下载';
      }
      toast(msg || '下载完成', 4000);
    });
    toast('开始下载…');
    try { PAApp.saveVideo(val, b.dataset.name || '', b.dataset.ref || '', b.dataset.ua || '', cb); }
    catch (e) {
      dlProgress.delete(cb);
      dlPending.delete(cb);
      b.disabled = false;
      b.textContent = '重试下载';
      toast('调用失败：' + e.message);
    }
  }
});

/* ---------- 图片去水印：抖音图文链接 → 无水印图片 → 相册 ---------- */
let imgState = { status: '', title: '', images: [], msg: '' };

const imgBaseName = () => ((imgState.title || '图片').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 30) || '图片');

function renderImg() {
  const box = $('#img-out');
  if (!imgState.status) { box.innerHTML = ''; return; }
  if (imgState.status === 'loading') { box.innerHTML = '<div class="tool-stat">解析中…</div>'; return; }
  if (imgState.status === 'err') { box.innerHTML = `<div class="tool-res is-err">${esc(imgState.msg || '解析失败')}</div>`; return; }
  const grid = imgState.images.map((u, i) => `<div class="img-cell"><img src="${esc(u)}" alt="图 ${i + 1}" loading="lazy"><button type="button" data-act="saveOne" data-i="${i}">保存</button></div>`).join('');
  box.innerHTML = `<div class="tool-stat">${esc(imgState.title || '图文')} · 共 ${imgState.images.length} 张</div><div class="img-grid">${grid}</div><div class="tool-actions"><button class="btn-primary" type="button" data-act="saveAll">保存全部到相册</button></div>`;
}

function parseImgLink(link) {
  if (!window.PAApp || typeof PAApp.parse !== 'function') { toast('当前环境不能解析'); return; }
  imgState = { status: 'loading', title: '', images: [], msg: '' };
  renderImg();
  const cb = 'i' + (++parseSeq);
  registerParse(cb, obj => {
    if (obj && obj.ok) {
      const imgs = obj.images || [];
      if (!imgs.length) imgState = { status: 'err', msg: '这条作品里没有图片（是视频，请用视频去水印）', title: '', images: [] };
      else imgState = { status: 'ok', title: obj.title || '', images: imgs, msg: '' };
    } else {
      imgState = { status: 'err', msg: (obj && obj.msg) || '解析失败', title: '', images: [] };
    }
    renderImg();
  });
  try { PAApp.parse(link, cb); }
  catch (e) { imgState = { status: 'err', msg: '调用失败：' + e.message, title: '', images: [] }; renderImg(); }
}

function saveImg(url, name) {
  return new Promise(resolve => {
    if (!window.PAApp || typeof PAApp.saveImageUrl !== 'function') { resolve('当前环境不能保存'); return; }
    const cb = 'd' + (++parseSeq);
    dlPending.set(cb, msg => resolve(msg || '保存成功'));
    try { PAApp.saveImageUrl(url, name, cb); }
    catch (e) { resolve('保存失败：' + e.message); }
  });
}

function notifyDone(title, text) {
  if (window.PAApp && typeof PAApp.notifyDone === 'function') {
    try { PAApp.notifyDone(title, text); } catch (e) {}
  }
}

async function saveAllImgs(btn) {
  if (!imgState.images.length) return;
  if (btn && btn.disabled) return;
  const total = imgState.images.length;
  if (btn) { btn.disabled = true; btn.textContent = `保存中 0/${total}…`; }
  const base = imgBaseName();
  toast('开始保存…');
  let ok = 0, fail = 0, lastErr = '';
  for (let i = 0; i < total; i++) {
    if (btn && btn.isConnected) btn.textContent = `保存中 ${i + 1}/${total}…`;
    const name = total > 1 ? `${base}-${i + 1}` : base;
    const msg = await saveImg(imgState.images[i], name);
    if (msg === '保存成功') ok++; else { fail++; lastErr = msg; }
  }
  if (btn && btn.isConnected) {
    btn.disabled = false;
    btn.textContent = fail ? '重试保存全部' : '保存全部到相册';
  }
  const finalMsg = fail ? `已保存 ${ok} 张，${fail} 张失败：${lastErr}` : (ok === 1 ? '保存成功' : `保存成功（${ok} 张）`);
  toast(finalMsg, 4000);
  notifyDone(fail ? '图片保存失败' : '图片保存完成', finalMsg);
}

$('#img-run').addEventListener('click', () => {
  const text = $('#img-in').value.trim();
  if (!text) { toast('先粘一条图文链接'); return; }
  const links = extractLinks(text);
  if (!links.length) { toast('这段文案里没有找到链接'); return; }
  parseImgLink(links[0]);
});
$('#img-paste').addEventListener('click', async () => {
  try {
    const t = await navigator.clipboard.readText();
    if (!t) { toast('剪贴板是空的'); return; }
    $('#img-in').value = t;
  } catch (e) { toast('读不到剪贴板，请长按输入框粘贴'); }
});
$('#img-clear').addEventListener('click', () => {
  $('#img-in').value = '';
  imgState = { status: '', title: '', images: [], msg: '' };
  renderImg();
});
$('#img-out').addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  if (b.dataset.act === 'saveAll') { saveAllImgs(b); return; }
  if (b.dataset.act === 'saveOne') {
    const i = Number(b.dataset.i);
    const base = imgBaseName();
    const name = imgState.images.length > 1 ? `${base}-${i + 1}` : base;
    b.disabled = true;
    b.textContent = '保存中…';
    saveImg(imgState.images[i], name).then(m => {
      if (b.isConnected) {
        b.disabled = false;
        b.textContent = m === '保存成功' ? '已保存' : '重试';
      }
      toast(m, 4000);
      notifyDone(m === '保存成功' ? '图片保存完成' : '图片保存失败', m);
    });
  }
});

/* ---------- 启动 ---------- */
const renderAll = () => { renderToday(); renderNotes(); renderTasks(); renderMini(); renderCalendar(); renderCountdown(); renderTrash(); };
applySettings();
renderAll();
setView('calendar');

const isPage = p => p === 'menu' || p === 'countdown' || !!pages[p];
const initial = location.hash.slice(1);
show(isPage(initial) ? initial : 'today');
window.addEventListener('hashchange', () => { const p = location.hash.slice(1); if (isPage(p)) show(p); });

updateWeather(true);
loadHoliday(today.getFullYear());
if (today.getMonth() >= 10) loadHoliday(today.getFullYear() + 1);
syncReminders();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { updateWeather(false); syncPinned(); renderTrash(); }
});

window.__pa = { state, settings, renderAll, reminderList };
})();
