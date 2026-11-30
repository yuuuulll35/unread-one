import { PROMPTS, KINDS, STEP, PROMPT_LIMIT, parse, detect } from './ooc.js?v=20261130c';
import { SAMPLE } from './sample.js?v=20261130c';
import { encode, decode } from './store.js?v=20261130c';
import { edits, imgs, records, migrate, readImage } from './edit.js?v=20261130c';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl = (s) => esc(s).replace(/\n/g, '<br />');
const DOW = ['일', '월', '화', '수', '목', '금', '토'];

const state = {
  raw: {}, parsed: {}, example: null,
  step: null, err: {}, peek: null, routed: null,
  tab: 'chats', room: null, q: '', filter: 'all', profile: null,
  read: new Set(), warned: false, edit: false,
  rid: null, created: 0, recs: [], delAsk: null,
};

function reparse() {
  state.parsed = {};
  for (const k of KINDS) {
    const r = state.raw[k] ? parse(k, state.raw[k]) : null;
    state.parsed[k] = r && r.data ? r.data : null;
  }
}

function newSession() {
  state.raw = {};
  for (const k of KINDS) state.raw[k] = '';
  state.rid = null;
  state.created = 0;
  state.step = null;
  state.err = {};
  state.peek = null;
  state.routed = null;
  edits.replace({});
  imgs.use('');
  reparse();
}

function meta(parsed = state.parsed) {
  const pr = parsed.profile;
  const count = (k) => (parsed[k] || []).length;
  return {
    npc: pr ? pr.me : '', pc: pr ? pr.pcSaved || pr.pc : '', start: pr ? pr.start : '', accent: pr ? pr.accent : '',
    rooms: count('us') + count('people') + count('work'), alerts: count('alert'),
    steps: KINDS.filter((k) => parsed[k]),
  };
}

let saveTimer = 0;
function persist(now) {
  if (!state.rid || state.example) return Promise.resolve();
  clearTimeout(saveTimer);
  const rec = { id: state.rid, created: state.created, updated: Date.now(), raw: { ...state.raw }, edits: { ...edits.map }, meta: meta() };
  const run = () => records.put(rec);
  if (now) return run();
  return new Promise((res) => { saveTimer = setTimeout(() => run().then(res), 400); });
}
edits.onSave = () => persist();

async function loadRecord(rec) {
  newSession();
  for (const k of KINDS) state.raw[k] = (rec.raw && rec.raw[k]) || '';
  edits.replace(rec.edits);
  state.rid = rec.id;
  state.created = rec.created;
  reparse();
  await imgs.use(rec.id);
}

function buildExample() {
  const p = {};
  for (const k of KINDS) p[k] = parse(k, SAMPLE[k]).data;
  return p;
}

const cur = () => state.example || state.parsed;
const hasAny = (p) => KINDS.some((k) => p[k]);
const editing = () => state.edit && !state.example;
const ed = (k, v) => (state.example ? v : edits.get(k) ?? v);

function hash(s) {
  let h = 0;
  for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}
const AV_COLORS = ['#EE8C84', '#6FB3DE', '#F2B94F', '#A98BDA', '#7CC48C', '#EE97BE', '#4FBBAE', '#C49A72', '#8E9CF2', '#A9BD5E'];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const near = (a, b) => { const x = rgb(a); const y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 70; };
const avColor = new Map();
const colorFor = (name) => avColor.get(String(name).replace(/\s/g, '')) || AV_COLORS[hash(name) % AV_COLORS.length];

function hexInk(hex) {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? '#191919' : '#FFFFFF';
}
function toMin(t) {
  const m = String(t || '').match(/(\d{1,2}):(\d{2})/);
  return m ? +m[1] * 60 + +m[2] : 0;
}

function model() {
  const p = cur();
  const prof = p.profile || { me: '', pc: '', pcSaved: '', start: '', status: '', music: '', accent: '', friends: [], groups: [], channels: [] };
  const me = prof.me;
  const startM = String(prof.start).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  const year = startM ? +startM[1] : new Date().getFullYear();
  const startMonth = startM ? +startM[2] : 1;
  const toDate = (md) => {
    const m = String(md || '').match(/(\d{1,2})\.(\d{1,2})/);
    if (!m) return null;
    const mo = +m[1];
    return new Date(mo < startMonth - 6 ? year + 1 : year, mo - 1, +m[2]);
  };
  const people = new Map();
  const addPerson = (name, saved, extra = {}) => {
    if (!name) return;
    const key = name.replace(/\s/g, '');
    if (!people.has(key)) people.set(key, { name, saved: saved || name, ...extra });
  };
  addPerson(prof.pc, prof.pcSaved, { rel: '연인', pc: true, status: prof.pcStatus, music: prof.pcMusic });
  prof.friends.forEach((f) => addPerson(f.name, f.saved, f));
  const findPerson = (who) => {
    const w = String(who || '').replace(/\s/g, '');
    if (!w) return null;
    for (const v of people.values()) {
      const n = v.name.replace(/\s/g, '');
      const s = v.saved.replace(/\s/g, '');
      if (w === n || w === s || n.includes(w) || w.includes(n)) return v;
    }
    return null;
  };
  const isMe = (who) => {
    const w = String(who || '').replace(/\s/g, '');
    const mm = (me || '').replace(/\s/g, '');
    return w === '나' || (!!mm && (w === mm || (mm.length >= 2 && w.includes(mm))));
  };

  const rooms = [];
  const addRooms = (list, src) => (list || []).forEach((r, i) => {
    const id = `${src}-${i}`;
    const nm = r.name.replace(/\s/g, '');
    const group = prof.groups.find((g) => g.name.replace(/\s/g, '') === nm);
    const speakers = [...new Set(r.msgs.map((m) => m.who).filter((w) => w && !isMe(w)))];
    let kind = 'dm';
    if (r.alert) kind = 'alert';
    else if (/나와의채팅/.test(nm)) kind = 'self';
    else if (group || speakers.length > 1) kind = 'group';
    const pcRoom = kind === 'dm' && (nm === (prof.pcSaved || '').replace(/\s/g, '') || nm === (prof.pc || '').replace(/\s/g, '') || (src === 'us' && i === 0));
    const person = kind === 'dm' ? (pcRoom ? findPerson(prof.pc) : null) || findPerson(r.name) || findPerson(speakers[0]) : null;
    const channel = kind === 'alert' ? prof.channels.find((c) => c.name.replace(/\s/g, '') === nm) : null;
    const msgs = r.msgs.map((m, j) => {
      const mid = `${id}-${j}`;
      const d = toDate(m.date);
      const base = { ...m, id: mid, at: d ? d.getTime() + toMin(m.time) * 60000 : j, day: d, mine: kind === 'self' || isMe(m.who) };
      if (m.title != null) { base.title = ed(`al:${mid}:title`, m.title); base.body = ed(`al:${mid}:body`, m.body); base.button = ed(`al:${mid}:button`, m.button); }
      else base.text = ed(`msg:${mid}`, m.text);
      return base;
    }).sort((a, b) => a.at - b.at);
    const members = kind === 'group' ? (group ? group.members : [me, ...speakers]).filter(Boolean) : [];
    rooms.push({ id, name: r.name, kind, pc: pcRoom, person, channel, msgs, members, last: msgs[msgs.length - 1] });
  });
  addRooms(p.us, 'us');
  addRooms(p.people, 'people');
  addRooms(p.work, 'work');
  addRooms(p.alert, 'alert');

  const lastDay = Math.max(0, ...rooms.flatMap((r) => r.msgs.map((m) => (m.day ? m.day.getTime() : 0))));
  rooms.forEach((r) => {
    let unread = 0;
    if (r.kind === 'alert') unread = r.msgs.filter((m) => m.day && m.day.getTime() >= lastDay - 864e5).length;
    else if (r.kind !== 'self') {
      const lastMine = r.msgs.map((m) => m.mine).lastIndexOf(true);
      unread = r.msgs.slice(lastMine + 1).filter((m) => !m.mine).length;
    }
    r.unread = state.read.has(r.id) ? 0 : unread;
  });
  rooms.sort((a, b) => (b.pc - a.pc) || ((b.last ? b.last.at : 0) - (a.last ? a.last.at : 0)));
  const accent = /^#[0-9A-F]{6}$/i.test(prof.accent) ? prof.accent : '#F2C14E';
  /* 프로필 색: 목록 순서대로 서로 다른 색을 돌려 쓴다. 내 색과 비슷한 색은 건너뛴다 */
  const accent0 = /^#[0-9A-F]{6}$/i.test(prof.accent) ? prof.accent : '#F2C14E';
  const pal = AV_COLORS.filter((c) => !near(c, accent0));
  avColor.clear();
  let ci = 0;
  [...people.values()].forEach((v) => avColor.set(v.name.replace(/\s/g, ''), pal[ci++ % pal.length]));
  rooms.forEach((r) => r.msgs.forEach((x) => {
    if (!x.who || x.mine || findPerson(x.who)) return;
    const k = String(x.who).replace(/\s/g, '');
    if (!avColor.has(k)) avColor.set(k, pal[ci++ % pal.length]);
  }));
  const list = [...people.values()].map((v) => {
    const key = v.name.replace(/\s/g, '');
    return { ...v, key, status: ed(`st:${key}`, v.status || ''), music: ed(`mu:${key}`, v.music || '') };
  });
  return { prof, me: me || '나', rooms, people: list, findPerson, accent, status: ed('prof:status', prof.status), music: ed('prof:music', prof.music) };
}

let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

const SAY = {
  intro: ['잠금 풀었어. 들키기 전에 빨리 빼 오자.', '한 번에 다 가져오면 티 나니까 다섯 번에 나눠서 가져올 거야. 내가 주는 OOC를 채팅에 보내고, 받은 답을 아래 입력창에 붙여 넣어.'],
  profile: '먼저 프로필이랑 친구 목록. 누구랑 연락하는지 알아야 뒤에 대화방이 안 꼬여.',
  us: '이제 본론. 둘이 일주일 동안 무슨 얘기 했는지 보자. 혼자 적어 둔 나와의 채팅도 같이 가져올게.',
  people: '가족이랑 친구들 방. 친구가 놀리는 거 있으면 꼭 봐야 돼.',
  work: '일하는 방이랑 지인들. 일할 때 말투는 또 다르더라.',
  alert: '마지막으로 알림. 결제 내역 보면 뭐 샀는지 다 나와.',
  done: '다 빼 왔어. 열어 볼래? 안 읽은 방 열면 읽음 표시 뜨니까 조심하고.',
  some: '여기까지만 열어 봐도 돼. 나머지는 나중에 더 빼 오면 되고.',
};

function summary(kind) {
  const v = state.parsed[kind];
  if (!v) return '';
  if (kind === 'profile') return `${v.me || '?'} 폰 · 친구 ${v.friends.length}명 · 단톡 ${v.groups.length}개 · 알림 채널 ${v.channels.length}개`;
  const n = v.reduce((a, r) => a + r.msgs.length, 0);
  return `${kind === 'alert' ? '채널' : '방'} ${v.length}개 · ${kind === 'alert' ? '알림' : '메시지'} ${n}개 (${v.map((r) => r.name).join(', ')})`;
}

const activeStep = () => (state.step && KINDS.includes(state.step) ? state.step : KINDS.find((k) => !state.parsed[k]) || null);

function renderProgress() {
  const act = activeStep();
  $('#prog').innerHTML = KINDS.map((k) => {
    const s = STEP[k];
    const ok = !!state.parsed[k];
    return `<li><button type="button" data-step="${k}" aria-current="${act === k ? 'step' : 'false'}" class="${ok ? 'ok' : ''}">
      <span class="pg-dot" aria-hidden="true">${ok ? '✓' : s.no}</span><span class="pg-t"><b>${s.ko}</b><em>${ok ? '확보' : act === k ? '지금 빼 오는 중' : '대기'}</em></span></button></li>`;
  }).join('');
  $('#openBtn').disabled = !hasAny(state.parsed);
  const n = KINDS.filter((k) => state.parsed[k]).length;
  $('#progN').textContent = `${n}/${KINDS.length}`;
  $('#progCur').textContent = act ? `${STEP[act].no} ${STEP[act].ko}` : '모두 넣음';
  $('#resetBtn').hidden = !KINDS.some((k) => state.raw[k]);
  if ($('#resetBtn').hidden) $('#resetConfirm').hidden = true;
}

function oocCard(k, compact) {
  const s = STEP[k];
  const len = [...PROMPTS[k]].length;
  const open = state.peek === k;
  return `<div class="su-row bot"><span class="su-av sm" aria-hidden="true">?</span><div class="su-col">
    <div class="ooc ${compact ? 'compact' : ''}">
      <p class="ooc-t"><span>${s.no}</span>${esc(s.ko)} OOC <em>${len.toLocaleString()}/${PROMPT_LIMIT.toLocaleString()}자</em></p>
      ${compact ? '' : `<p class="ooc-d">${esc(s.desc)}</p>`}
      <div class="ooc-a"><button type="button" data-act="copy" data-k="${k}">OOC 복사</button><button type="button" data-act="peek" data-k="${k}" aria-expanded="${open}">${open ? '접기' : '전체 보기'}</button></div>
      ${open ? `<pre class="ooc-pre" tabindex="0">${esc(PROMPTS[k])}</pre>` : ''}
    </div></div></div>`;
}
const bot = (html, cls = '') => `<div class="su-row bot ${cls}"><span class="su-av sm" aria-hidden="true">?</span><div class="su-col"><div class="su-b">${html}</div></div></div>`;
const meMsg = (html) => `<div class="su-row me"><div class="su-col"><div class="su-b">${html}</div></div></div>`;

function renderSetup() {
  renderProgress();
  const act = activeStep();
  const out = SAY.intro.map((t) => bot(esc(t)));
  for (const k of KINDS) {
    const ok = !!state.parsed[k];
    if (ok) {
      const len = [...state.raw[k]].length;
      const first = state.raw[k].replace(/```[a-z]*\n?/g, '').trim().split('\n')[0].slice(0, 40);
      out.push(oocCard(k, true));
      out.push(meMsg(`<span class="paste">${esc(first)}…</span><span class="paste-n">답 ${len.toLocaleString()}자 붙여넣음</span>`));
      out.push(bot(`<b class="got">✓ ${esc(STEP[k].ko)} 확보</b><br />${esc(summary(k))}<span class="su-mini"><button type="button" data-step="${k}">다시 넣기</button><button type="button" data-act="clear" data-k="${k}">지우기</button></span>`));
      if (state.routed === k) out.push(bot('방금 붙여 넣은 건 이쪽 답이라서 여기 넣어 뒀어.'));
    }
    if (k === act) {
      out.push(bot(esc(ok ? `${STEP[k].ko}를 다시 가져올 거면 새 답을 붙여 넣어.` : SAY[k])));
      if (!ok) out.push(oocCard(k, false));
      if (state.err[k]) out.push(bot(`어, 이건 못 읽겠어. ${esc(state.err[k])}`, 'warn'));
    }
  }
  if (!act) out.push(bot(`${esc(SAY.done)}<span class="su-go"><button type="button" data-act="open">메신저 열기</button></span>`));
  else if (hasAny(state.parsed) && !state.parsed[act]) out.push(bot(`${esc(SAY.some)}<span class="su-go"><button type="button" data-act="open" class="ghost">지금까지만 열어 보기</button></span>`, 'soft'));
  $('#suMsgs').innerHTML = out.join('');
  const box = $('#suMsgs');
  box.scrollTop = box.scrollHeight;
  $('#suTa').placeholder = act ? `${STEP[act].no} ${STEP[act].ko} 답 붙여넣기` : '다시 넣을 단계를 왼쪽에서 고르세요';
}

async function accept(text) {
  const kind = activeStep();
  if (!kind) { toast('왼쪽에서 다시 넣을 단계를 골라 주세요.'); return false; }
  state.err = {};
  state.routed = null;
  const found = detect(text);
  if (found === 'prompt') { state.err[kind] = 'OOC 문장이 그대로 들어왔어. 채팅에서 받은 답을 복사해 와.'; renderSetup(); return false; }
  let target = kind;
  if (found && found !== 'room' && found !== kind) target = found;
  if (found === 'room' && (kind === 'profile' || kind === 'alert')) target = !state.parsed.people ? 'people' : 'work';
  const r = parse(target, text);
  if (r.error) { state.err[kind] = r.error; renderSetup(); return false; }
  state.raw[target] = text;
  let cleared = edits.clearPrefix(target + '-');
  if (target === 'profile') {
    const old = Object.keys(edits.map).filter((k) => /^(st|mu|prof):/.test(k));
    old.forEach((k) => delete edits.map[k]);
    if (old.length) { edits.save(); cleared += old.length; }
  }
  if (cleared) toast('이 단계에서 고친 글은 새 답으로 바뀌었어요.');
  await imgs.clearPrefix(`img:${target}-`);
  reparse();
  persist(true);
  if (target !== kind) state.routed = target;
  state.step = null;
  state.peek = null;
  renderSetup();
  return true;
}

async function onSetupClick(e) {
  const stepBtn = e.target.closest('[data-step]');
  if (stepBtn) {
    state.step = stepBtn.dataset.step;
    state.err = {};
    renderSetup();
    $('#suTa').focus();
    return;
  }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const k = b.dataset.k;
  const act = b.dataset.act;
  if (act === 'copy') {
    const ok = await copyText(PROMPTS[k]);
    toast(ok ? `${STEP[k].no} OOC를 복사했어요. 채팅에 보내 주세요.` : '복사하지 못했어요. 전체 보기에서 직접 복사해 주세요.');
    if (!ok) { state.peek = k; renderSetup(); }
  } else if (act === 'peek') {
    state.peek = state.peek === k ? null : k;
    renderSetup();
  } else if (act === 'clear') {
    state.raw[k] = '';
    edits.clearPrefix(k + '-');
    reparse();
    persist(true);
    state.step = null;
    renderSetup();
  } else if (act === 'open') {
    openApp(false);
  }
}

const ICON = {
  friends: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/></svg>',
  chats: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4C7 4 3 7.1 3 11c0 2.3 1.4 4.3 3.6 5.6L6 20l3.8-2.2c.7.1 1.4.2 2.2.2 5 0 9-3.1 9-7s-4-7-9-7z"/></svg>',
  pen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
  save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 19h14"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  exit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg>',
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(45 12 12)"><path d="M8.5 3h7v2l-1.5 1.5V11l3 3v1.5h-10V14l3-3V6.5L8.5 5z" fill="currentColor"/><path d="M12 15.5V22" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></g></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z"/></svg>',
  photo: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/></svg>',
  file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg>',
  gift: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="9" width="16" height="11"/><path d="M3 9h18M12 9v11"/><path d="M12 9c-2-4-6-4-6-1s6 1 6 1 6 2 6-1-4-3-6 1"/></svg>',
  cam: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-2h6l2 2h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
};

const avImg = (name) => (!state.example && imgs.map.get('av:' + String(name).replace(/\s/g, ''))) || '';

function avatar(m, r, cls = '') {
  if (r && typeof r === 'object' && r.kind === 'alert') {
    const k = (r.channel && r.channel.kind) || '';
    const key = /결제|카드/.test(k) ? 'pay' : /간편|페이|송금/.test(k) ? 'won' : /배송|택배/.test(k) ? 'box' : /광고|혜택|쿠폰/.test(k) ? 'ad' : /고객|문의/.test(k) ? 'cs' : /예약|예매|인증|병원/.test(k) ? 'cal' : 'ad';
    return `<span class="av ch ch-${key} ${cls}" aria-hidden="true"><b>${esc([...r.name][0])}</b></span>`;
  }
  if (r && typeof r === 'object' && r.kind === 'group') return `<span class="av grp ${cls}" aria-hidden="true">${r.members.slice(0, 4).map((n) => { const src = avImg(n); return src ? `<i><img src="${src}" alt="" /></i>` : `<i style="background:${n === m.me ? m.accent : colorFor((m.findPerson(n) || { name: n }).name)}">${esc([...n][0] || '')}</i>`; }).join('')}</span>`;
  const isSelf = r && typeof r === 'object' && r.kind === 'self';
  const name = isSelf ? m.me : typeof r === 'string' ? r : r ? (r.person ? r.person.name : r.name) : '';
  const src = avImg(name);
  const style = isSelf || name === m.me ? `background:${m.accent};color:${hexInk(m.accent)}` : `background:${colorFor(name)}`;
  return `<span class="av ${cls}" style="${style}" aria-hidden="true">${src ? `<img src="${src}" alt="" />` : `<b>${esc([...name][0] || '?')}</b>`}</span>`;
}

function avatarEd(m, name, cls = '') {
  const a = avatar(m, name, cls);
  if (!editing()) return a;
  const key = String(name).replace(/\s/g, '');
  return `<label class="av-ed" title="${esc(name)} 프로필 사진 바꾸기">${a}<input type="file" accept="image/*" hidden data-img="av:${esc(key)}" /><span class="av-cam" aria-hidden="true">${ICON.cam}</span></label>`;
}

const profBtn = (html, name) => `<span class="av-hit" data-profile="${esc(name)}" title="프로필 보기">${html}</span>`;

function displayName(m, r) {
  if (r.kind === 'self') return '나와의 채팅';
  if (r.pc) return m.prof.pcSaved || r.name;
  if (r.kind === 'dm' && r.person) return r.person.saved || r.name;
  return r.name;
}

function preview(msg) {
  if (!msg) return '';
  if (msg.title != null) return msg.title;
  return { photo: '사진을 보냈습니다.', emoji: '이모티콘을 보냈습니다.', money: '송금', call: msg.text || '보이스톡', missed: '부재중 전화', file: msg.text || '파일', gift: '선물' }[msg.type] || msg.text;
}

function when(msg) {
  if (!msg || !msg.day) return msg ? msg.time : '';
  return `${msg.day.getMonth() + 1}월 ${msg.day.getDate()}일`;
}

function roomRow(m, r) {
  const on = state.room === r.id;
  return `<button type="button" class="row ${on ? 'on' : ''}" data-room="${r.id}" aria-current="${on}">
    ${avatar(m, r)}
    <span class="row-t"><b>${esc(displayName(m, r))}${r.kind === 'group' ? ` <em>${r.members.length}</em>` : ''}${r.pc ? `<i class="pin">${ICON.pin}</i>` : ''}</b><span>${esc(preview(r.last)).replace(/\n/g, ' ')}</span></span>
    <span class="row-m"><em>${esc(when(r.last))}</em>${r.unread ? `<b class="nb">${r.unread}</b>` : ''}</span>
  </button>`;
}

const exTag = () => (state.example ? '<span class="extag" title="차도겸 / 한유리, 모두 성인인 가상 인물">예시 · 가상 인물</span>' : editing() ? '<span class="extag on">편집 중</span>' : '');

function friendsPane(m) {
  const pc = m.people.find((p) => p.pc);
  const friends = m.people.filter((p) => !p.pc);
  const channels = m.rooms.filter((r) => r.kind === 'alert');
  const E = editing();
  const roomOf = (p) => m.rooms.find((r) => (p.pc && r.pc) || (r.kind === 'dm' && r.person && r.person.name === p.name));
  const self = m.rooms.find((r) => r.kind === 'self');
  const music = (p, k) => (E
    ? `<span class="music"><span class="ed" contenteditable="plaintext-only" spellcheck="false" data-k="${k}" data-ph="프로필 음악">${esc(p.music)}</span></span>`
    : p.music ? `<span class="music" title="${esc(p.music)}"><span>${esc(p.music)}</span><i aria-hidden="true">▶</i></span>` : '');
  const status = (p, k) => (E
    ? `<span class="ed" contenteditable="plaintext-only" spellcheck="false" data-k="${k}" data-ph="상태메시지">${esc(p.status)}</span>`
    : p.status ? `<span>${esc(p.status)}</span>` : '');
  const row = (p) => (E
    ? `<div class="row">${avatarEd(m, p.name)}<span class="row-t"><b>${esc(p.saved)}</b>${status(p, `st:${p.key}`)}${music(p, `mu:${p.key}`)}</span></div>`
    : `<button type="button" class="row" ${roomOf(p) ? `data-room="${roomOf(p).id}"` : `data-profile="${esc(p.name)}"`}>${profBtn(avatar(m, p.name), p.name)}<span class="row-t"><b>${esc(p.saved)}</b>${status(p)}</span>${music(p)}</button>`);
  const meP = { status: m.status, music: m.music };
  return `<div class="pane-h"><h2>친구</h2>${exTag()}</div>
    <div class="pane-b">
      ${E ? `<div class="row me-card">${avatarEd(m, m.me, 'big')}<span class="row-t"><b>${esc(m.me)}</b>${status(meP, 'prof:status')}${music(meP, 'prof:music')}</span></div>`
      : `<button type="button" class="row me-card" ${self ? `data-room="${self.id}"` : 'data-profile="__me"'}>${profBtn(avatar(m, m.me, 'big'), '__me')}<span class="row-t"><b>${esc(m.me)}</b>${status(meP)}</span>${music(meP)}</button>`}
      ${E ? '<p class="ed-tip">사진을 눌러 프로필 사진을 넣고, 상태메시지와 프로필 음악을 눌러 고쳐요.</p>' : ''}
      ${pc ? `<p class="sec">즐겨찾기</p>${row(pc)}` : ''}
      <p class="sec">친구 ${friends.length}</p>
      ${friends.map(row).join('')}
      ${channels.length ? `<p class="sec">채널 ${channels.length}</p>${channels.map((r) => `<button type="button" class="row" data-room="${r.id}">${avatar(m, r)}<span class="row-t"><b>${esc(r.name)}</b><span>${esc((r.channel && r.channel.kind) || '알림')}</span></span></button>`).join('')}` : ''}
    </div>`;
}

function chatsPane(m) {
  const q = state.q.trim().toLowerCase();
  let list = m.rooms;
  if (state.filter === 'unread') list = list.filter((r) => r.unread);
  if (state.filter === 'alert') list = list.filter((r) => r.kind === 'alert');
  if (state.filter === 'talk') list = list.filter((r) => r.kind !== 'alert');
  if (q) list = list.filter((r) => displayName(m, r).toLowerCase().includes(q) || r.msgs.some((x) => `${x.text || ''} ${x.title || ''} ${x.body || ''}`.toLowerCase().includes(q)));
  return `<div class="pane-h"><h2>채팅</h2>${exTag()}</div>
    <div class="search"><i>${ICON.search}</i><input type="search" id="q" placeholder="채팅방 이름, 내용 검색" value="${esc(state.q)}" aria-label="채팅 검색" /></div>
    <div class="chips" role="group" aria-label="보기">${[['all', '전체'], ['talk', '대화'], ['unread', '안 읽음'], ['alert', '알림']].map(([k, l]) => `<button type="button" class="chip" data-filter="${k}" aria-pressed="${state.filter === k}">${l}</button>`).join('')}</div>
    <div class="pane-b">${list.map((r) => roomRow(m, r)).join('') || '<p class="empty">찾는 대화방이 없어요.</p>'}</div>`;
}

function dateLabel(d) {
  return d ? `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일` : '';
}
function timeLabel(t) {
  if (!/\d:\d/.test(String(t || ''))) return '';
  const n = toMin(t);
  const h = Math.floor(n / 60);
  return `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}:${String(n % 60).padStart(2, '0')}`;
}

function T(key, value, ph = '내용') {
  if (!editing()) return nl(value);
  return `<span class="ed" contenteditable="plaintext-only" spellcheck="false" data-k="${key}" data-ph="${ph}">${esc(value)}</span>`;
}

const STK_MAIN = [
  [/고양이|냥/, '🐱'], [/강아지|댕댕|멍멍|개(?!구리)/, '🐶'], [/토끼/, '🐰'], [/곰/, '🐻'], [/햄스터/, '🐹'], [/펭귄/, '🐧'],
  [/오리/, '🐥'], [/병아리/, '🐤'], [/개구리/, '🐸'], [/돼지/, '🐷'], [/여우/, '🦊'], [/판다/, '🐼'], [/물개|바다표범/, '🦭'],
];
const STK_OBJ = [
  [/꽃다발|꽃/, '💐'], [/하트|사랑|뽀뽀/, '💗'], [/케이크|생일/, '🎂'], [/커피/, '☕'], [/맥주|술|건배/, '🍻'], [/밥|식사/, '🍚'],
  [/선물/, '🎁'], [/엄지|따봉|최고/, '👍'], [/박수/, '👏'], [/카메라|사진/, '📷'], [/별/, '⭐'], [/불꽃|폭죽|축하/, '🎉'],
];
const STK_SUB = [
  [/화난|화내|분노|짜증|씩씩/, '💢'], [/우는|울고|눈물|슬픈|엉엉|훌쩍/, '💧'], [/이불|자는|잠|졸린|꿀잠|누운/, '💤'],
  [/달리|뛰는|뛰어|질주|급한/, '💨'], [/놀란|깜짝|헉/, '❗'], [/하트|사랑|뽀뽀|안긴|안아/, '❤️'], [/웃는|신난|행복|기쁜|춤/, '✨'],
  [/부끄|수줍|발그레/, '☺️'], [/먹는|배고픈|냠/, '🍙'], [/꾸벅|감사|고마|미안|죄송/, '🙇'], [/인사|손 흔|안녕|하이/, '👋'],
  [/생각|궁금|갸웃/, '❓'], [/파이팅|화이팅|힘내/, '💪'], [/더운|땀/, '💦'], [/추운|덜덜/, '🥶'],
];
const STK_KAO = [
  [/화난|화내|분노|짜증/, '(＃`Д´)'], [/우는|눈물|슬픈|엉엉/, '(╥_╥)'], [/잠|졸린|이불|피곤/, '(－_－) zzZ'], [/놀란|깜짝|헉/, '(⊙_⊙)!'],
  [/부끄|수줍/, '(〃▽〃)'], [/꾸벅|감사|고마|미안|죄송/, 'm(_ _)m'], [/파이팅|화이팅|힘내/, '(ง •_•)ง'], [/웃|신난|행복|기쁜/, '(≧▽≦)'],
];
function sticker(text) {
  const t = String(text || '');
  const pick = (list) => { const f = list.find(([re]) => re.test(t)); return f ? f[1] : ''; };
  const animal = pick(STK_MAIN);
  const obj = pick(STK_OBJ);
  const act = pick(STK_SUB);
  if (animal) return { main: animal, sub: obj || act };
  if (obj) return { main: obj, sub: act === obj ? '' : act };
  if (act) return { main: act, sub: '' };
  return { main: pick(STK_KAO) || '(˶ᵔ ᵕ ᵔ˶)', kao: true };
}

function bubble(msg) {
  const k = `msg:${msg.id}`;
  const t = T(k, msg.text, '설명');
  const E = editing();
  if (msg.type === 'photo') {
    const src = !state.example && imgs.map.get('img:' + msg.id);
    return `<div class="att photo ${src ? 'has' : ''}">${src ? `<img src="${src}" alt="${esc(msg.text)}" />` : `<span>${ICON.photo}</span>`}
      ${E ? `<div class="att-tools"><label class="att-up"><input type="file" accept="image/*" hidden data-img="img:${msg.id}" />${src ? '사진 바꾸기' : '사진 넣기'}</label>${src ? `<button type="button" class="att-del" data-del="img:${msg.id}">빼기</button>` : ''}</div>` : ''}
      ${src && !E ? '' : `<p>${t || '사진'}</p>`}</div>`;
  }
  if (msg.type === 'emoji') {
    const st = sticker(msg.text);
    const src = !state.example && imgs.map.get('img:' + msg.id);
    const pic = src ? `<span class="emo has"><img src="${src}" alt="${esc(msg.text || '이모티콘')}" /></span>`
      : `<span class="emo ${st.kao ? 'kao' : ''}" aria-hidden="true"><b>${esc(st.main)}</b>${st.sub ? `<i>${esc(st.sub)}</i>` : ''}</span>`;
    const tools = E ? `<div class="att-tools"><label class="att-up"><input type="file" accept="image/*" hidden data-img="img:${msg.id}" data-raw="1" />${src ? '바꾸기' : '이미지 넣기'}</label>${src ? `<button type="button" class="att-del" data-del="img:${msg.id}">빼기</button>` : ''}</div>` : '';
    return `<div class="att emoji">${pic}${tools}<p>${t || '이모티콘'}</p></div>`;
  }
  if (msg.type === 'money') return `<div class="att money"><p class="mt">송금</p><p class="mv">${t}</p><p class="mf">받기 완료</p></div>`;
  if (msg.type === 'call') return `<div class="bub call"><span>${ICON.phone}</span>${t || '보이스톡'}</div>`;
  if (msg.type === 'missed') return `<div class="bub call missed"><span>${ICON.phone}</span>부재중 전화${msg.text || E ? ` · ${t}` : ''}</div>`;
  if (msg.type === 'file') return `<div class="att file"><span>${ICON.file}</span><p>${t || '링크'}</p></div>`;
  if (msg.type === 'gift') return `<div class="att file"><span>${ICON.gift}</span><p>${t || '선물'}</p></div>`;
  return `<div class="bub">${T(k, msg.text, '메시지')}</div>`;
}

function roomView(m, r) {
  if (!r) {
    return `<div class="room-empty"><span class="big1">1</span><p>왼쪽에서 대화방을 골라 몰래 열어 보세요.</p><p class="dim">${esc(m.me)}의 메신저 · 대화방 ${m.rooms.length}개</p>${editing() ? '<p class="dim">편집 중이에요. 대화방을 열면 말풍선을 바로 고칠 수 있어요.</p>' : ''}</div>`;
  }
  const out = [];
  let lastDay = '';
  const msgs = r.msgs;
  const E = editing();
  msgs.forEach((x, i) => {
    const dk = x.day ? x.day.toDateString() : x.date;
    if (dk !== lastDay) { out.push(`<p class="day"><span>${esc(dateLabel(x.day) || x.date)}</span></p>`); lastDay = dk; }
    if (r.kind === 'alert') {
      const ad = /^\s*[(（]?광고[)）]?/.test(x.title);
      const title = x.title.replace(/^\s*[(（]광고[)）]\s*/, '');
      out.push(`<div class="msg in alert">${avatar(m, r, 'sm')}<div class="col"><b class="who">${esc(r.name)}</b><div class="card">${ad ? '<span class="adtag">광고</span>' : ''}<p class="ct">${E ? T(`al:${x.id}:title`, x.title, '제목') : esc(title)}</p>${x.body || E ? `<p class="cb">${T(`al:${x.id}:body`, x.body, '본문')}</p>` : ''}${x.button || E ? `<span class="cbtn">${T(`al:${x.id}:button`, x.button, '버튼')}</span>` : ''}</div></div><time>${timeLabel(x.time)}</time></div>`);
      return;
    }
    const prev = msgs[i - 1];
    const next = msgs[i + 1];
    const dayOf = (a) => (a.day ? a.day.toDateString() : a.date);
    const same = (a, b) => a && b && a.who === b.who && a.mine === b.mine && dayOf(a) === dayOf(b);
    const first = !(same(prev, x) && toMin(x.time) - toMin(prev.time) <= 1);
    const lastOfRun = !(same(next, x) && next.time === x.time);
    const person = m.findPerson(x.who);
    const name = person ? person.saved : x.who;
    if (x.mine) {
      out.push(`<div class="msg out ${first ? 'first' : ''}"><div class="meta">${x.unread ? '<b class="one">1</b>' : ''}${lastOfRun ? `<time>${timeLabel(x.time)}</time>` : ''}</div>${bubble(x)}</div>`);
    } else {
      out.push(`<div class="msg in ${first ? 'first' : ''}">${first ? (E ? avatarEd(m, person ? person.name : x.who, 'sm') : (person ? profBtn(avatar(m, person.name, 'sm'), person.name) : avatar(m, x.who, 'sm'))) : '<span class="av sm ghost"></span>'}<div class="col">${first ? `<b class="who">${esc(name)}</b>` : ''}${bubble(x)}</div>${lastOfRun ? `<time>${timeLabel(x.time)}</time>` : ''}</div>`);
    }
  });
  const title = displayName(m, r);
  return `<header class="room-h">
      <button type="button" class="back" data-act="back" aria-label="목록으로">${ICON.back}</button>
      ${avatar(m, r, 'sm')}
      <div class="room-ht"><b>${esc(title)}${r.kind === 'group' ? ` <em>${r.members.length}</em>` : ''}</b>${r.kind === 'group' ? `<span>${esc(r.members.join(', '))}</span>` : r.person && r.person.status ? `<span>${esc(r.person.status)}</span>` : r.kind === 'alert' ? `<span>${esc((r.channel && r.channel.kind) || '알림')}</span>` : ''}</div>
    </header>
    <div class="msgs" id="msgs">${out.join('')}</div>
    ${E ? `<div class="input edit"><span class="field">말풍선을 눌러 고치고, 사진 칸과 프로필을 눌러 사진을 넣어요.</span><button type="button" class="ed-reset" data-act="resetEdits">수정 되돌리기</button><button type="button" class="ed-done" data-act="edit">완료</button></div>`
    : `<div class="input"><span class="plus" aria-hidden="true">+</span><span class="field">${r.kind === 'alert' ? '이 채널은 메시지를 보낼 수 없어요' : '몰래 보는 중이라 답장할 수 없어요'}</span><span class="send" aria-hidden="true">전송</span></div>`}`;
}

function profileOverlay(m) {
  if (!state.profile) return '';
  let p;
  if (state.profile === '__me') p = { name: m.me, saved: m.me, status: m.status, music: m.music, rel: '나', me: true };
  else p = m.people.find((x) => x.name === state.profile);
  if (!p) return '';
  const room = p.me ? m.rooms.find((r) => r.kind === 'self') : m.rooms.find((r) => (p.pc && r.pc) || (r.kind === 'dm' && r.person && r.person.name === p.name));
  return `<div class="ov" data-act="closeProfile"><div class="prof" role="dialog" aria-modal="true" aria-label="${esc(p.saved)} 프로필">
    <button type="button" class="x" data-act="closeProfile" aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></button>
    ${avatar(m, p.name, 'huge')}
    <p class="pn">${esc(p.saved)}</p>
    ${p.saved !== p.name ? `<p class="pr">${esc(p.name)}</p>` : ''}
    <p class="ps">${esc(p.status || '')}</p>
    ${p.music ? `<p class="pm">♪ ${esc(p.music)}</p>` : ''}
    ${p.rel && !p.me ? `<p class="prel">${esc(p.rel)}</p>` : ''}
    <div class="pa">${room ? `<button type="button" class="pbtn" data-room="${room.id}">${p.me ? '나와의 채팅' : '1:1 채팅'}</button>` : '<span class="pnone">이번 주 1:1 대화 없음</span>'}</div>
  </div></div>`;
}

function renderApp(keepScroll) {
  const m = model();
  const app = $('#app');
  const box0 = $('#msgs');
  const y = keepScroll && box0 ? box0.scrollTop : null;
  app.style.setProperty('--me', m.accent);
  app.style.setProperty('--me-ink', hexInk(m.accent));
  const room = m.rooms.find((r) => r.id === state.room) || null;
  const total = m.rooms.reduce((a, r) => a + r.unread, 0);
  app.dataset.open = room ? 'room' : 'list';
  app.classList.toggle('editing', editing());
  app.innerHTML = `<div class="ms">
    <nav class="rail" aria-label="메뉴">
      <button type="button" data-tab="friends" aria-pressed="${state.tab === 'friends'}" title="친구">${ICON.friends}<span>친구</span></button>
      <button type="button" data-tab="chats" aria-pressed="${state.tab === 'chats'}" title="채팅">${ICON.chats}<span>채팅</span>${total ? `<b class="nb">${total > 99 ? '99+' : total}</b>` : ''}</button>
      <span class="rail-sp"></span>
      ${state.example ? '' : `<button type="button" data-act="edit" aria-pressed="${editing()}" title="메시지 고치기 · 사진 넣기">${ICON.pen}<span>${editing() ? '편집 끝' : '편집'}</span></button>`}
      ${state.example ? '' : `<button type="button" data-act="share" title="공유 링크 복사 (글만)">${ICON.link}<span>링크</span></button>`}
      ${state.example ? '' : `<button type="button" data-act="export" title="사진까지 파일로 저장">${ICON.save}<span>파일</span></button>`}
      ${state.example ? '' : `<button type="button" data-act="list" title="지금까지 본 기록">${ICON.list}<span>기록</span></button>`}
      <button type="button" data-act="setup" title="${state.example ? '예시 닫기' : '나가고 새로 시작'}">${ICON.exit}<span>${state.example ? '닫기' : '나가기'}</span></button>
    </nav>
    <aside class="pane">${state.tab === 'friends' ? friendsPane(m) : chatsPane(m)}</aside>
    <main class="room">${roomView(m, room)}</main>
  </div>
  ${profileOverlay(m)}`;
  const box = $('#msgs');
  if (box) box.scrollTop = y != null ? y : box.scrollHeight;
  document.title = room ? `${displayName(m, room)} · UNREAD ONE` : 'UNREAD ONE';
}

const narrow = () => matchMedia('(max-width: 760px)').matches;

function openRoom(id) {
  if (narrow() && location.hash !== '#room') { state.room = id; location.hash = 'room'; }
  state.room = id;
  state.profile = null;
  const m = model();
  const r = m.rooms.find((x) => x.id === id);
  const had = r && r.unread && !state.edit;
  state.read.add(id);
  renderApp();
  if (had && !state.warned) {
    state.warned = true;
    toast('앗, 읽음 표시가 떠 버렸어요. 들키지 않게 조심하세요.');
  }
  const back = $('.room-h .back');
  if (back && matchMedia('(max-width: 760px)').matches) back.focus({ preventScroll: true });
}

function saveEd(el) {
  const v = el.innerText.replace(/ /g, ' ').replace(/\n+$/, '').trim();
  edits.set(el.dataset.k, v);
}

let edTimer = 0;
function onAppInput(e) {
  if (e.target.id === 'q') {
    state.q = e.target.value;
    const pos = e.target.selectionStart;
    renderApp();
    const q = $('#q');
    if (q) { q.focus(); q.setSelectionRange(pos, pos); }
    return;
  }
  const el = e.target.closest('.ed');
  if (el) { clearTimeout(edTimer); edTimer = setTimeout(() => saveEd(el), 300); }
}

async function onAppChange(e) {
  const t = e.target;
  if (!t.matches('[data-img]') || !t.files[0]) return;
  const key = t.dataset.img;
  const file = t.files[0];
  const keepRaw = t.dataset.raw && /^image\/(gif|png|webp)$/.test(file.type) && file.size <= 1.5 * 1024 * 1024;
  const url = keepRaw
    ? await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(file); })
    : await readImage(file, key.startsWith('av:') ? { max: 360, square: true } : t.dataset.raw ? { max: 360, png: true } : { max: 1080 });
  if (!url) { toast('사진을 읽지 못했어요.'); return; }
  if (!(await imgs.put(key, url))) toast('이 브라우저에 사진을 저장하지 못했어요. 지금 화면에서만 보여요.');
  renderApp(true);
}

function onAppClick(e) {
  const t = e.target;
  if (t.closest('.ed')) return;
  const tab = t.closest('[data-tab]');
  if (tab) { state.tab = tab.dataset.tab; renderApp(); return; }
  const prof = t.closest('[data-profile]');
  if (prof) { state.profile = prof.dataset.profile; renderApp(); const x = $('.prof .x'); if (x) x.focus(); return; }
  const roomBtn = t.closest('[data-room]');
  if (roomBtn) { openRoom(roomBtn.dataset.room); return; }
  const chip = t.closest('[data-filter]');
  if (chip) { state.filter = chip.dataset.filter; renderApp(); return; }
  const del = t.closest('[data-del]');
  if (del) { imgs.del(del.dataset.del).then(() => renderApp(true)); return; }
  const a = t.closest('[data-act]');
  if (!a) return;
  const act = a.dataset.act;
  if (act === 'closeProfile') { if (t === a || t.closest('.x')) { state.profile = null; renderApp(); } }
  else if (act === 'back') { if (location.hash === '#room') history.back(); else { state.room = null; renderApp(); } }
  else if (act === 'setup') goSetup();
  else if (act === 'list') goList();
  else if (act === 'share') share();
  else if (act === 'export') exportFile();
  else if (act === 'edit') {
    state.edit = !state.edit;
    renderApp(true);
    toast(state.edit ? '편집 중이에요. 말풍선을 눌러 고치고, 사진 칸과 프로필을 눌러 사진을 넣어요.' : '편집을 마쳤어요. 고친 내용은 이 브라우저에 저장돼요.');
  } else if (act === 'resetEdits') {
    const box = $('#resetEd');
    if (box) { box.remove(); return; }
    a.insertAdjacentHTML('beforebegin', '<span class="ed-confirm" id="resetEd">고친 글을 모두 원래대로 돌릴까요? <button type="button" data-act="resetYes">돌리기</button></span>');
  } else if (act === 'resetYes') {
    edits.reset();
    renderApp(true);
    toast('고친 글을 원래대로 돌렸어요. 사진은 그대로예요.');
  }
}

function show(view) {
  document.documentElement.classList.remove('boot-app');
  document.body.dataset.view = view;
  $('#setup').hidden = view !== 'setup';
  $('#list').hidden = view !== 'list';
  $('#app').hidden = view !== 'app';
  if (view !== 'app') $('#app').innerHTML = '';
  document.title = view === 'list' ? '기록 · UNREAD ONE' : 'UNREAD ONE';
}
function showSetup() {
  show('setup');
  $('#goErr').hidden = true;
  renderSetup();
  records.all().then((r) => { $('#recN').textContent = r.length ? String(r.length) : ''; });
}
function showApp() { show('app'); renderApp(); }
async function showList() {
  show('list');
  if (state.rid) newSession();
  state.recs = await records.all();
  for (const r of state.recs) {
    if (r.meta) continue;
    const parsed = {};
    for (const k of KINDS) { const x = r.raw && r.raw[k] ? parse(k, r.raw[k]) : null; parsed[k] = x && x.data ? x.data : null; }
    r.meta = meta(parsed);
    records.put(r);
  }
  state.delAsk = null;
  renderList();
}

const clearHash = () => { try { history.replaceState(null, '', location.pathname + location.search); } catch { location.hash = ''; } };

function goSetup() {
  state.example = null;
  state.room = null;
  state.profile = null;
  state.edit = false;
  newSession();
  clearHash();
  showSetup();
}

function goList() {
  state.example = null;
  state.edit = false;
  if (location.hash === '#list') showList();
  else location.hash = 'list';
}

async function openApp(example) {
  if (!example && !hasAny(state.parsed)) {
    const e = $('#goErr');
    e.textContent = '먼저 00 프로필 답부터 넣어 주세요.';
    e.hidden = false;
    return;
  }
  if (!example && !state.rid) {
    state.rid = records.newId();
    state.created = Date.now();
    await imgs.use(state.rid);
    if (!(await persist(true))) toast('이 브라우저에서는 기록을 저장할 수 없어요. 지금 화면에서만 볼 수 있어요.');
  }
  state.example = example ? buildExample() : null;
  state.room = null;
  state.tab = 'chats';
  state.read = new Set();
  state.warned = false;
  state.edit = false;
  location.hash = 'chat';
  showApp();
}

async function exportFile() {
  if (!hasAny(state.parsed)) return;
  await persist(true);
  const data = { app: 'unread-one', v: 1, raw: { ...state.raw }, edits: { ...edits.map }, imgs: Object.fromEntries(imgs.map) };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  a.download = `unread-one-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.json`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 4000);
  toast(`파일로 저장했어요 (${Math.max(1, Math.round(blob.size / 1024)).toLocaleString()}KB, 사진 ${imgs.map.size}장). 받은 사람은 기록에서 파일 불러오기로 열어요.`);
}

async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { data = null; }
  if (!data || data.app !== 'unread-one' || !data.raw || !KINDS.some((k) => data.raw[k])) { toast('UNREAD ONE 파일이 아니에요.'); return; }
  newSession();
  for (const k of KINDS) state.raw[k] = typeof data.raw[k] === 'string' ? data.raw[k] : '';
  edits.replace(data.edits);
  reparse();
  if (!hasAny(state.parsed)) { newSession(); toast('파일 안의 답을 읽지 못했어요.'); return; }
  state.rid = records.newId();
  state.created = Date.now();
  await imgs.use(state.rid);
  let saved = true;
  for (const [k, v] of Object.entries(data.imgs || {})) {
    if (/^(av|img):/.test(k) && typeof v === 'string' && v.startsWith('data:image/')) saved = (await imgs.put(k, v)) && saved;
  }
  if (!(await persist(true)) || !saved) toast('이 브라우저에서는 기록을 저장할 수 없어요. 지금 화면에서만 볼 수 있어요.');
  else toast('파일을 불러왔어요. 기록에도 남았어요.');
  openApp(false);
}

async function share() {
  if (!hasAny(state.parsed)) { toast('먼저 OOC 답을 넣어 주세요.'); return; }
  const payload = { v: 1, raw: {} };
  for (const k of KINDS) if (state.raw[k]) payload.raw[k] = state.raw[k];
  if (Object.keys(edits.map).length) payload.edits = edits.map;
  const url = location.href.split('#')[0] + '#r=' + (await encode(payload));
  const ok = await copyText(url);
  toast(ok ? `공유 링크를 복사했어요 (${url.length.toLocaleString()}자). 사진까지 보내려면 파일로 저장해요.` : '링크를 복사하지 못했어요.');
}

async function route() {
  const h = location.hash;
  if (h.startsWith('#r=')) {
    try {
      const obj = await decode(h.slice(3));
      newSession();
      for (const k of KINDS) state.raw[k] = (obj.raw && obj.raw[k]) || '';
      edits.replace(obj.edits);
      reparse();
      clearHash();
      openApp(false);
    } catch {
      clearHash();
      showSetup();
      toast('링크가 잘려서 열 수 없어요. 처음부터 넣어 주세요.');
    }
    return;
  }
  const was = document.body.dataset.view;
  if (h === '#list') { showList(); return; }
  if (/^#(room|chat|friends)/.test(h) && (state.example || hasAny(state.parsed))) {
    if (h !== '#room') state.room = null;
    if (was === 'app') renderApp(); else showApp();
    return;
  }
  if (h) clearHash();
  if (was === 'app') { state.example = null; state.room = null; state.profile = null; state.edit = false; newSession(); }
  showSetup();
}

function fmtDay(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function period(start) {
  const m = String(start || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (!m) return '';
  const a = new Date(+m[1], +m[2] - 1, +m[3]);
  const b = new Date(a.getTime() + 6 * 864e5);
  return `${a.getMonth() + 1}.${a.getDate()} – ${b.getMonth() + 1}.${b.getDate()}`;
}

function renderList() {
  const groups = new Map();
  for (const r of state.recs) {
    const name = (r.meta && r.meta.npc) || '이름 없음';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(r);
  }
  const body = !state.recs.length
    ? `<div class="ls-empty"><span class="big1">1</span><p>아직 본 메신저가 없어요.</p><p class="dim">${records.blocked ? '이 브라우저는 기록을 저장할 수 없어요. 사생활 보호 모드인지 확인해 주세요.' : 'OOC 답을 넣고 메신저를 열면 여기에 남아요.'}</p></div>`
    : [...groups].map(([name, list]) => {
      const acc = (list[0].meta && /^#[0-9A-F]{6}$/i.test(list[0].meta.accent) ? list[0].meta.accent : '#F2C14E');
      return `<section class="ls-g" aria-label="${esc(name)}">
        <header class="ls-gh"><span class="av" style="background:${acc};color:${hexInk(acc)}" aria-hidden="true"><b>${esc([...name][0] || '?')}</b></span><h2>${esc(name)}</h2><em>${list.length}</em></header>
        ${list.map((r) => {
          const mt = r.meta || {};
          const miss = KINDS.filter((k) => !(mt.steps || []).includes(k));
          const ask = state.delAsk === r.id;
          return `<div class="ls-row">
            <button type="button" class="ls-open" data-rec="${r.id}">
              <span class="ls-t"><b>${esc(mt.pc || '상대 없음')}</b>${mt.start ? `<em>${esc(period(mt.start))}</em>` : ''}</span>
              <span class="ls-d">대화방 ${mt.rooms || 0} · 알림 ${mt.alerts || 0}${miss.length ? ` · <i>${miss.map((k) => STEP[k].no).join(' ')} 안 넣음</i>` : ''}</span>
              <span class="ls-s">${esc(fmtDay(r.updated))} 저장</span>
            </button>
            <div class="ls-a">${ask
              ? `<span class="ls-ask">지울까요?</span><button type="button" class="danger" data-recdel-yes="${r.id}">지우기</button><button type="button" data-recdel-no>취소</button>`
              : `${miss.length ? `<button type="button" data-recadd="${r.id}">이어 넣기</button>` : ''}<button type="button" data-recdel="${r.id}">지우기</button>`}</div>
          </div>`;
        }).join('')}
      </section>`;
    }).join('');
  $('#list').innerHTML = `<div class="ls">
    <header class="ls-h"><div class="su-brand"><span class="logo1" aria-hidden="true">1</span><div class="ls-tt"><h1>기록${state.recs.length ? ` <em>${state.recs.length}</em>` : ''}</h1><span class="ls-n">이 브라우저에만 저장돼요</span></div></div><div class="ls-btns"><label class="ls-imp">파일 불러오기<input type="file" accept=".json,application/json" hidden id="impFile" /></label><button type="button" class="su-open" data-act="new">새로 빼 오기</button></div></header>
    <div class="ls-b">${body}</div>
  </div>`;
}

async function onListClick(e) {
  const t = e.target;
  const open = t.closest('[data-rec]');
  if (open) {
    const rec = state.recs.find((r) => r.id === open.dataset.rec);
    if (!rec) return;
    await loadRecord(rec);
    openApp(false);
    return;
  }
  const add = t.closest('[data-recadd]');
  if (add) {
    const rec = state.recs.find((r) => r.id === add.dataset.recadd);
    if (!rec) return;
    await loadRecord(rec);
    clearHash();
    showSetup();
    return;
  }
  const del = t.closest('[data-recdel]');
  if (del) { state.delAsk = del.dataset.recdel; renderList(); return; }
  if (t.closest('[data-recdel-no]')) { state.delAsk = null; renderList(); return; }
  const yes = t.closest('[data-recdel-yes]');
  if (yes) {
    await records.del(yes.dataset.recdelYes);
    if (state.rid === yes.dataset.recdelYes) newSession();
    state.recs = await records.all();
    state.delAsk = null;
    renderList();
    toast('기록을 지웠어요.');
    return;
  }
  if (t.closest('[data-act="new"]')) goSetup();
}

async function init() {
  newSession();
  await migrate(KINDS);
  $('#setup').addEventListener('click', onSetupClick);
  const ta = $('#suTa');
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 180) + 'px'; };
  ta.addEventListener('input', grow);
  ta.addEventListener('paste', () => setTimeout(async () => {
    if (ta.value.trim().length > 20 && (await accept(ta.value))) { ta.value = ''; grow(); }
  }, 0));
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#suForm').requestSubmit(); }
  });
  $('#suForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!ta.value.trim()) { ta.focus(); return; }
    if (await accept(ta.value)) { ta.value = ''; grow(); }
  });
  $('#openBtn').addEventListener('click', () => openApp(false));
  $('#exampleBtn').addEventListener('click', () => openApp(true));
  $('#exampleBtn2').addEventListener('click', () => openApp(true));
  $('#listBtn').addEventListener('click', goList);
  $('#resetBtn').addEventListener('click', () => { $('#resetConfirm').hidden = false; $('#resetYes').focus(); });
  $('#resetNo').addEventListener('click', () => { $('#resetConfirm').hidden = true; });
  $('#resetYes').addEventListener('click', () => {
    newSession();
    $('#resetConfirm').hidden = true;
    renderSetup();
    toast('입력을 비웠어요. 저장된 기록은 그대로예요.');
  });
  $('#list').addEventListener('click', onListClick);
  $('#list').addEventListener('change', (e) => { if (e.target.id === 'impFile' && e.target.files[0]) importFile(e.target.files[0]); });
  const app = $('#app');
  app.addEventListener('click', onAppClick);
  app.addEventListener('input', onAppInput);
  app.addEventListener('change', onAppChange);
  app.addEventListener('focusout', (e) => {
    const el = e.target.closest && e.target.closest('.ed');
    if (!el) return;
    clearTimeout(edTimer);
    saveEd(el);
    if (el.closest('.att.emoji')) renderApp(true);
  });
  app.addEventListener('keydown', (e) => {
    const el = e.target.closest && e.target.closest('.ed');
    if (el && e.key === 'Escape') el.blur();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.profile) { state.profile = null; renderApp(); }
  });
  window.addEventListener('hashchange', route);
  route();
}

init();
