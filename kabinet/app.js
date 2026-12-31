/* Кабінет Юлії: клієнти, анкети, конструктор рекомендацій.
   Усі дані приходять із Google Таблиці через Apps Script лише після входу; у цьому файлі даних немає. */
(() => {
'use strict';
const API = 'https://script.google.com/macros/s/AKfycbzeRszDyO1zubxPFndqFhQSD-liPLe7PiLysVy4N-LyOYUrtaM4jkMzzDYQSscEpyhq/exec';
const KEY = 'hale-kab-token', DRAFT = 'hale-kab-draft-', OUTRO = 'hale-kab-outro';
const $ = id => document.getElementById(id), view = $('view');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
let token = store.get(KEY) || '', clients = null, lib = null, cur = null, filter = 'open', query = '', doc = null, sel = 0, nav = 0, tab = 'anketa';
const phone = matchMedia('(max-width:820px)');
const inTelegram = !!(window.TelegramWebview || window.TelegramWebviewProxy) || /Telegram/i.test(navigator.userAgent);

/* ── звʼязок ── */
async function api(name, data) {
  let r;
  try { r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...data, api: name, token }) }); r = await r.json(); }
  catch (e) { throw new Error('Немає звʼязку. Перевірте інтернет і спробуйте ще раз.'); }
  if (r.error === 'auth') { forget(); login('Увійдіть ще раз.'); throw new Error(''); }
  if (r.error) throw new Error(r.error);
  return r;
}
let tt;
function toast(m) { if (!m) return; $('toast').textContent = m; clearTimeout(tt); tt = setTimeout(() => { $('toast').textContent = ''; }, 4500); }
async function busy(btn, label, fn) {
  const was = btn.textContent; btn.disabled = true; btn.textContent = label;
  try { return await fn(); } catch (e) { toast(e.message); } finally { btn.disabled = false; btn.textContent = was; }
}
/* Вихід прибирає з пристрою і чернетки: у них дані клієнтів */
function forget() { token = ''; clients = lib = cur = doc = null; store.del(KEY); try { Object.keys(localStorage).filter(k => k.startsWith(DRAFT)).forEach(k => localStorage.removeItem(k)); } catch (e) {} }

/* ── дрібниці ── */
const date = s => s ? new Date(s).toLocaleDateString('uk-UA') : '';
const days = s => s ? Math.floor((Date.now() - new Date(s)) / 864e5) : 0;
const wait = s => days(s) ? days(s) + ' дн.' : 'сьогодні';
const stat = s => `<span class="tag ${s === 'Надано' ? 'd' : s ? 'w' : ''}">${esc(s || 'Нова')}</span>`;
const bar = p => `<span class="bar"><svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="${Math.max(0, Math.min(100, Math.round(p * 100)))}" height="6" fill="#C0764E"/></svg></span>`;
const signsOf = v => String(v).split(/; (?=[A-ZА-ЯІЇЄҐ«])/);
const GROUPS = [['ШКТ', ['ШКТ:']], ['Печінка та жовчний', ['Печінка:']], ['Лімфа', ['Лімфа:']], ['Більш детальна оцінка стану', ['Детальна оцінка стану']], ['Залізодефіцит', ['Залізодефіцит:']], ['Жіноче здоровʼя', ['Жіноче:', 'Виділення:']], ['Язик', ['Язик']]];
const MULTI = /: позначено$|^Язик$|^Печінка: (гормональні порушення|судини та шкіра|жовчний|самопочуття)$|^Жіноче: діагнози$|^Виділення:/;
const inGroup = (k, g) => g[1].some(p => k.startsWith(p));

/* ── вхід ── */
function login(msg) {
  $('top').hidden = true;
  view.innerHTML = `<form class="login" id="lf"><h1>Кабінет HALE</h1><div><label for="pw">Пароль</label><input id="pw" type="password" autocomplete="current-password" required></div><p class="err" id="le" role="alert">${esc(msg || '')}</p><button class="go" id="lb">Увійти</button></form>`;
  $('lf').onsubmit = e => { e.preventDefault(); busy($('lb'), 'Входимо…', async () => {
    try { const r = await api('login', { password: $('pw').value }); token = r.token; store.set(KEY, token); route(); }
    catch (x) { if ($('le')) $('le').textContent = x.message; }
  }); };
  $('pw').focus();
}

/* ── маршрути: #K-0012, #library ── */
async function route() {
  document.body.classList.remove('lock');
  if (!token) return login();
  const h = decodeURIComponent(location.hash.slice(1)), my = ++nav;
  $('top').hidden = false;
  $('n-list').toggleAttribute('aria-current', h !== 'library'); $('n-lib').toggleAttribute('aria-current', h === 'library');
  view.innerHTML = '<p class="load">Завантаження…</p>'; window.scrollTo(0, 0);
  try {
    if (h === 'library') { lib = (await api('lib')).blocks; if (my === nav) drawLib(); }
    else if (/^(K|TEST)-\d+$/.test(h)) {
      const [c, l] = await Promise.all([api('client', { no: h }), lib ? null : api('lib')]);
      if (my !== nav) return;
      if (l) lib = l.blocks; cur = c; sel = c.surveys.length - 1; tab = 'anketa'; openDoc(); drawClient();
    } else { clients = (await api('list')).clients; if (my === nav) drawList(); }
  } catch (e) { if (my === nav && token) { view.innerHTML = `<div class="stack"><p class="err">${esc(e.message)}</p><div><button type="button" id="again">Спробувати ще раз</button></div></div>`; $('again').onclick = route; } }
}
const go = h => { if (location.hash.slice(1) === h) route(); else location.hash = h; };

/* ── список ── */
function drawList() {
  const real = clients.filter(c => !c.test), n = f => real.filter(f).length;
  const F = [['open', 'Чекають', c => !c.test && c.status !== 'Надано'], ['done', 'Надано', c => !c.test && c.status === 'Надано'], ['all', 'Усі', c => !c.test], ['test', 'Тестові', c => c.test]];
  view.innerHTML = `<div class="stack"><h1>Клієнти</h1>
<div><label for="q">Пошук за імʼям, телефоном, ніком або номером</label><input id="q" type="search" value="${esc(query)}"></div>
<div class="row slide">${F.map(f => `<button type="button" class="sm" data-f="${f[0]}" aria-pressed="${filter === f[0]}">${f[1]} · ${f[0] === 'test' ? clients.filter(f[2]).length : n(f[2])}</button>`).join('')}</div><div id="rows"></div></div>`;
  const rows = () => {
    const q = query.trim().toLowerCase(), dg = q.replace(/\D/g, '').replace(/^0/, '');
    let l = q ? clients.filter(c => (c.name + ' ' + c.no + ' @' + c.tg).toLowerCase().includes(q) || (dg.length > 3 && c.phone.includes(dg))) : clients.filter(F.find(f => f[0] === filter)[2]);
    l = l.slice().sort((a, b) => filter === 'open' && !q ? new Date(a.date) - new Date(b.date) : new Date(b.date) - new Date(a.date));
    $('rows').innerHTML = l.length ? `<ul class="list">${l.map(c => `<li><button type="button" data-go="${esc(c.no)}"><span><span class="nm">${esc(c.name)}</span><br><span class="mut">${esc(c.no)}${c.count > 1 ? ' · анкета №' + c.count : ''}${c.attention ? ' · <span class="warn">особлива увага</span>' : ''}</span></span><span class="gl">${esc(c.goal || c.top.join(', ') || 'Запит не вказано')}</span><span>${stat(c.status)}<br><span class="mut">${c.status === 'Надано' ? date(c.date) : wait(c.date)}</span></span></button></li>`).join('')}</ul>` : `<p class="load">${q ? 'Нікого не знайдено.' : filter === 'open' ? 'Ніхто не чекає, усі рекомендації надано.' : 'Поки порожньо.'}</p>`;
  };
  rows();
  $('q').oninput = e => { query = e.target.value; rows(); };
  view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; query = ''; drawList(); });
}

/* ── картка клієнта ── */
function drawClient() {
  const c = cur, s = c.surveys[sel], p = sel ? c.surveys[sel - 1] : null, A = Object.fromEntries(s.answers);
  const facts = [['Вік', 'вік', ''], ['Оцінка здоровʼя, 1–10', 'здоровʼя', ' / 10'], ['Стрес, 1–10', 'стрес', ' / 10'], ['Сон, годин', 'сон, годин', ''], ['Вага, кг', 'вага, кг', ''], ['Зріст, см', 'зріст, см', '']].filter(f => A[f[0]]);
  const used = facts.map(f => f[0]).concat('Головний запит');
  const blocks = GROUPS.map(g => {
    const b = s.blocks.find(x => x[0] === g[0]), o = p && p.blocks.find(x => x[0] === g[0]), an = s.answers.filter(a => inGroup(a[0], g));
    an.forEach(a => used.push(a[0]));
    return { name: g[0], hit: b ? b[1] : null, tot: b ? b[2] : 0, old: o ? o[1] : null, an };
  }).sort((a, b) => (b.tot ? b.hit / b.tot : -1) - (a.tot ? a.hit / a.tot : -1));
  const full = blocks.filter(b => b.an.length), empty = blocks.filter(b => !b.an.length).map(b => b.name);
  const rest = s.answers.filter(a => !used.includes(a[0])), first = ['Діагнози', 'Ліки й добавки'];
  let dyn = '';
  if (p && p.signs && s.signs) {
    const has = (l, k) => l.some(x => x[0] === k), gone = p.signs.filter(x => !has(s.signs, x[0])), came = s.signs.filter(x => !has(p.signs, x[0]));
    const ul = l => `<ul>${l.map(x => `<li>${esc(x[1])}</li>`).join('')}</ul>`;
    dyn = `<section class="sig stack"><h2>Що змінилося з ${date(p.date)}</h2>${gone.length ? `<div><span class="dn">Зникло</span>${ul(gone)}</div>` : ''}${came.length ? `<div><span class="up">Зʼявилося</span>${ul(came)}</div>` : ''}${gone.length || came.length ? '' : '<p>Ознаки ті самі.</p>'}</section>`;
  }
  const tg = /^[a-z0-9_]{4,32}$/i.test(c.tg) ? 'https://t.me/' + c.tg : /^\d{10,15}$/.test(c.phone) ? 'https://t.me/+' + c.phone : '';
  view.innerHTML = `<div class="stack">
<div class="row sp"><div><h1>${esc(c.name)}</h1><p class="mut">${esc(c.no)}${c.phone ? ' · +' + esc(c.phone) : ''}${c.tg ? ' · @' + esc(c.tg) : ''}${tg ? ` · <a href="${tg}" target="_blank" rel="noopener noreferrer">Написати в Telegram</a>` : ''}</p></div>
<div class="row seg" role="group" aria-label="Статус анкети">${[['', 'Нова'], ['В роботі', 'В роботі'], ['Надано', 'Надано']].map(x => `<button type="button" class="sm" data-st="${x[0]}" aria-pressed="${s.status === x[0]}">${x[1]}</button>`).join('')}</div></div>
${c.surveys.length > 1 ? `<div class="row slide" role="group" aria-label="Анкета">${c.surveys.map((x, i) => `<button type="button" class="sm" data-sv="${i}" aria-pressed="${i === sel}">№${i + 1} · ${date(x.date)}</button>`).join('')}</div>` : `<p class="mut">Анкета від ${date(s.date)}</p>`}
${c.check ? `<p class="chk">Перевірити: ${esc(c.check)}</p>` : ''}${s.attention ? `<p class="attn">Особлива увага: ${esc(s.attention)}</p>` : ''}
<div class="tabs" role="group" aria-label="Розділ"><button type="button" data-tab="anketa">Анкета</button><button type="button" data-tab="rec">Рекомендації</button></div>
<div class="cols" id="cols"><div class="stack" id="ank">
${A['Головний запит'] ? `<div><span class="lb">Запит</span><p class="goal">${esc(A['Головний запит'])}</p></div>` : ''}
${facts.length ? `<div class="facts">${facts.map(f => `<div><b>${esc(A[f[0]])}${f[2]}</b>${f[1]}</div>`).join('')}</div>` : ''}
${first.some(k => A[k]) ? `<div>${first.filter(k => A[k]).map(k => `<p class="kv"><span>${k}:</span> ${esc(A[k])}</p>`).join('')}</div>` : ''}
<section><h2>Точка А</h2><p class="mut">Спершу блоки, де позначено найбільше</p>
${full.map((b, i) => `<details${i < 2 ? ' open' : ''}><summary><span>${esc(b.name)}</span>${b.tot ? bar(b.hit / b.tot) : '<span></span>'}<span class="n${b.old != null && b.old !== b.hit ? b.hit < b.old ? ' dn' : ' up' : ''}">${b.tot ? (b.old != null ? b.old + ' → ' + b.hit : b.hit + ' з ' + b.tot) : ''}</span></summary><div class="ans">${b.an.map(a => MULTI.test(a[0]) ? `<ul>${signsOf(a[1]).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p class="kv"><span>${esc(a[0].replace(/^[^:]+: /, '').replace(/^./, m => m.toUpperCase()))}:</span> ${esc(a[1])}</p>`).join('')}</div></details>`).join('')}
${empty.length ? `<p class="mut">Без відповідей: ${esc(empty.join(', '))}</p>` : ''}</section>
${dyn}
${rest.length ? `<details><summary class="pl">Спосіб життя та решта відповідей</summary><div class="ans">${rest.filter(a => !first.includes(a[0])).map(a => `<p class="kv"><span>${esc(a[0])}:</span> ${esc(a[1])}</p>`).join('')}</div></details>` : ''}
${c.test ? '' : `<div><label for="notes">Нотатки (клієнт їх не бачить)</label><textarea id="notes" rows="4">${esc(c.notes)}</textarea><div class="row"><button type="button" class="sm" id="ns">Зберегти нотатки</button></div></div>`}
</div><div id="build"></div></div></div><div class="dock" id="dock"><button type="button" class="go" id="dockb"></button></div>`;
  view.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => setTab(b.dataset.tab));
  $('dockb').onclick = () => tab === 'anketa' ? setTab('rec') : $('pdf').click();
  view.querySelectorAll('[data-sv]').forEach(b => b.onclick = () => { sel = +b.dataset.sv; drawClient(); });
  view.querySelectorAll('[data-st]').forEach(b => b.onclick = () => busy(b, '…', () => setStatus(b.dataset.st)));
  if ($('ns')) $('ns').onclick = () => busy($('ns'), 'Зберігаємо…', async () => { const text = $('notes').value; await api('notes', { no: c.no, text }); c.notes = text; toast('Нотатки збережено'); });
  const on = view.querySelector('.slide [aria-pressed=true]'); if (on) on.parentNode.scrollLeft = on.offsetLeft - 16;
  drawDoc(); setTab(tab, true);
}
/* На телефоні анкета й рекомендації — дві вкладки; кожна памʼятає, де її прогорнули */
const scrolls = {};
function setTab(t, quiet) {
  if (!quiet) scrolls[tab] = scrollY;
  tab = t; $('cols').dataset.tab = t;
  view.querySelectorAll('[data-tab]').forEach(b => { if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', b.dataset.tab === t); });
  $('dockb').textContent = t === 'anketa' ? 'До рекомендацій' : 'Створити PDF';
  if (t === 'rec') $('build').querySelectorAll('textarea').forEach(grow);
  if (!quiet && phone.matches) window.scrollTo(0, scrolls[t] || 0);
}
async function setStatus(st) {
  const s = cur.surveys[sel], n = $('notes');
  await api('status', { id: s.id, status: st }); s.status = st; clients = null;
  if (n) cur.notes = n.value;
  drawClient(); toast('Статус: ' + (st || 'Нова'));
}

/* ── конструктор ── */
function blank() { return { id: '', name: cur.name, title: 'Персональні рекомендації', intro: 'Вітаю! Я переглянула вашу анкету й підготувала рекомендації для вас.', items: [], outro: store.get(OUTRO) || 'Рухайтеся маленькими кроками. Якщо щось незрозуміло, напишіть мені.\nЮлія' }; }
function openDoc() {
  scrolls.anketa = scrolls.rec = 0;
  let d = null; try { d = JSON.parse(store.get(DRAFT + cur.no) || 'null'); } catch (e) {}
  doc = d && Array.isArray(d.items) ? d : blank();
}
const keep = () => store.set(DRAFT + cur.no, JSON.stringify(doc));
const grow = t => { if (!t.offsetParent) return; const y = scrollY; t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px'; if (scrollY !== y) window.scrollTo(0, y); };
function drawDoc() {
  const el = $('build'); if (!el) return;
  el.innerHTML = `<div class="doc"><div class="row sp"><h2>Рекомендації</h2><button type="button" class="sm" id="new">Почати заново</button></div>
${cur.recs.length ? `<div><span class="lb">Раніше створені</span><div class="row">${cur.recs.map((r, i) => `<button type="button" class="sm" data-rec="${i}"${r.doc ? '' : ' disabled'}>${date(r.date)}</button>`).join('')}</div></div>` : ''}
<div><label for="d-name">Імʼя у файлі</label><input id="d-name" data-d="name" value="${esc(doc.name)}"></div>
<div><label for="d-intro">Вступ</label><textarea id="d-intro" data-d="intro" rows="3">${esc(doc.intro)}</textarea></div>
<div id="items">${doc.items.map((x, i) => `<div class="item"><div class="row sp"><span class="mut">Блок ${i + 1}</span><span class="row"><button type="button" class="sm ic" data-mv="${i},-1" aria-label="Підняти блок ${i + 1}"${i ? '' : ' disabled'}>↑</button><button type="button" class="sm ic" data-mv="${i},1" aria-label="Опустити блок ${i + 1}"${i < doc.items.length - 1 ? '' : ' disabled'}>↓</button><button type="button" class="sm" data-rm="${i}">Прибрати</button></span></div>
<input class="t" aria-label="Назва блоку ${i + 1}" data-t="${i}" value="${esc(x.title)}" placeholder="Назва"><textarea aria-label="Текст блоку ${i + 1}" data-x="${i}" rows="4" placeholder="Текст. Рядок, що починається з «- », стане пунктом списку.">${esc(x.text)}</textarea><div><button type="button" class="sm" data-tolib="${i}">Зберегти в бібліотеку</button></div></div>`).join('')}</div>
<div class="row addb"><button type="button" id="openpick">Додати з бібліотеки</button><button type="button" id="own">Написати свій блок</button></div>
<div class="sheet" id="sheet"><div class="row sp sheeth"><h2>Бібліотека</h2><button type="button" class="sm" id="closepick">Готово</button></div><label for="pq">Знайти готовий блок</label><input id="pq" type="search" placeholder="Назва, розділ або слово з тексту"><div class="pick" id="pick"></div></div>
<div><label for="d-outro">Завершення й підпис</label><textarea id="d-outro" data-d="outro" rows="3">${esc(doc.outro)}</textarea></div>
<div class="row"><button type="button" class="go" id="pdf">Створити PDF</button><button type="button" id="save">Зберегти чернетку</button></div><div id="after"></div></div>`;
  el.querySelectorAll('textarea').forEach(grow);
  const pick = () => {
    const q = $('pq').value.trim().toLowerCase(), l = lib.filter(b => !q || (b.group + ' ' + b.title + ' ' + b.text).toLowerCase().includes(q)).sort((a, b) => a.group.localeCompare(b.group, 'uk') || a.title.localeCompare(b.title, 'uk', { numeric: true }));
    $('pick').innerHTML = l.length ? l.map(b => `<button type="button" data-add="${esc(b.id)}"><span class="mut">${esc(b.group)}</span>${doc.items.some(x => x.lib === b.id) ? '<span class="tag d in">Додано</span>' : ''}<br>${esc(b.title)}</button>`).join('') : `<p class="mut" id="pe">${lib.length ? 'Нічого не знайдено.' : 'Бібліотека порожня. Напишіть свій блок і натисніть «Зберегти в бібліотеку».'}</p>`;
    $('pick').querySelectorAll('[data-add]').forEach(b => b.onclick = () => addLib(b.dataset.add));
  };
  const add = x => { doc.items.push(x); keep(); drawDoc(); const t = el.querySelector(`[data-t="${doc.items.length - 1}"]`); t.scrollIntoView({ block: 'center' }); t.focus({ preventScroll: true }); };
  const addLib = id => {
    const x = lib.find(y => y.id === id), q = $('pq').value, st = $('pick').scrollTop, top = $('pick').getBoundingClientRect().top, open = $('sheet').classList.contains('open');
    doc.items.push({ title: x.title, text: x.text, lib: x.id, group: x.group }); keep(); drawDoc();
    $('pq').value = q; $('pq').oninput(); if (open) { $('sheet').classList.add('open'); document.body.classList.add('lock'); }
    else window.scrollBy(0, $('pick').getBoundingClientRect().top - top);
    $('pick').scrollTop = st; const b = [...$('pick').querySelectorAll('[data-add]')].find(y => y.dataset.add === id); if (b) b.focus({ preventScroll: true });
    toast('Додано: ' + x.title);
  };
  const sheet = on => { $('sheet').classList.toggle('open', on); document.body.classList.toggle('lock', on); };
  $('openpick').onclick = () => { sheet(true); $('closepick').focus(); };
  $('closepick').onclick = () => { sheet(false); $('openpick').focus(); };
  $('sheet').onkeydown = e => { if (e.key === 'Escape') { sheet(false); $('openpick').focus(); } };
  pick(); $('pq').oninput = pick;
  $('own').onclick = () => add({ title: '', text: '' });
  el.oninput = e => { const t = e.target; if (t.dataset.d) doc[t.dataset.d] = t.value; else if (t.dataset.t) doc.items[+t.dataset.t].title = t.value; else if (t.dataset.x) doc.items[+t.dataset.x].text = t.value; else return; if (t.dataset.d === 'outro') store.set(OUTRO, t.value); if (t.tagName === 'TEXTAREA') grow(t); keep(); };
  el.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { const [i, d] = b.dataset.mv.split(',').map(Number); const x = doc.items.splice(i, 1)[0]; doc.items.splice(i + d, 0, x); keep(); drawDoc(); });
  el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { doc.items.splice(+b.dataset.rm, 1); keep(); drawDoc(); });
  el.querySelectorAll('[data-tolib]').forEach(b => b.onclick = () => { const x = doc.items[+b.dataset.tolib]; busy(b, 'Зберігаємо…', async () => { const group = x.group || 'Загальне', r = await api('libSave', { group, title: x.title, text: x.text }); lib.push({ id: r.id, group, title: x.title, text: x.text }); pick(); toast('Додано в бібліотеку, розділ «' + group + '»'); }); });
  el.querySelectorAll('[data-rec]').forEach(b => b.onclick = () => { const r = cur.recs[+b.dataset.rec]; if (doc.items.length && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Замінити поточний текст?'; return; } doc = JSON.parse(JSON.stringify(r.doc)); doc.id = r.id; keep(); drawDoc(); });
  $('new').onclick = e => { const b = e.currentTarget; if (doc.items.length && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Точно очистити?'; return; } doc = blank(); keep(); drawDoc(); };
  $('save').onclick = () => busy($('save'), 'Зберігаємо…', async () => { await saveDoc(); toast('Збережено'); });
  $('pdf').onclick = () => {
    if (!doc.items.some(x => x.title.trim() || x.text.trim())) return toast('Додайте хоча б один блок');
    busy($('pdf'), 'Створюємо…', async () => { const blob = await makePdf(doc); let warn = ''; try { await saveDoc(); } catch (e) { warn = e.message; } after(blob, warn); });
  };
}
async function saveDoc() {
  const r = await api('recSave', { no: cur.no, survey: cur.surveys[sel].id, id: doc.id, doc });
  doc.id = r.id; keep();
  const rec = { id: r.id, date: new Date().toISOString(), doc: JSON.parse(JSON.stringify(doc)) }, i = cur.recs.findIndex(x => x.id === r.id);
  if (i < 0) cur.recs.push(rec); else cur.recs[i] = rec;
}
let url;
function after(blob, warn) {
  if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob);
  const fn = ('Рекомендації ' + doc.name).replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 80) + '.pdf', file = new File([blob], fn, { type: 'application/pdf' });
  const can = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  $('after').innerHTML = `<div class="stack"><p>Файл готовий. ${can ? 'Надішліть його клієнту або збережіть.' : 'Завантажте його й надішліть клієнту.'}</p>${inTelegram && !can ? '<p class="chk">Ви відкрили кабінет усередині Telegram, тут файл може не зберегтися. Відкрийте цю сторінку в Safari або Chrome.</p>' : ''}${warn ? `<p class="err">Копію не збережено: ${esc(warn)}</p>` : ''}<div class="row">${can ? '<button type="button" class="go" id="share">Надіслати</button>' : ''}<button type="button" id="dl">Завантажити</button><button type="button" id="done">Позначити «Надано»</button></div></div>`;
  if (can) $('share').onclick = () => navigator.share({ files: [file] }).catch(e => { if (e.name !== 'AbortError') toast('Не вдалося відкрити меню. Натисніть «Завантажити».'); });
  $('dl').onclick = () => { const a = document.createElement('a'); a.href = url; a.download = fn; document.body.append(a); a.click(); a.remove(); };
  $('done').onclick = () => busy($('done'), '…', () => setStatus('Надано'));
  $('after').scrollIntoView({ block: phone.matches ? 'center' : 'nearest' });
}

/* ── PDF у стилі HALE ── */
let ready;
function pdfReady() {
  return ready || (ready = (async () => {
    await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'pdfmake.min.js'; s.onload = ok; s.onerror = () => no(new Error('Не вдалося завантажити PDF-модуль')); document.head.append(s); });
    const vfs = {};
    await Promise.all(['Onest-Regular.ttf', 'Onest-SemiBold.ttf', 'Literata-Regular.ttf'].map(async f => {
      const r = await fetch(f); if (!r.ok) throw new Error('Не вдалося завантажити шрифт');
      const u = new Uint8Array(await r.arrayBuffer()); let b = ''; for (let i = 0; i < u.length; i += 8192) b += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); vfs[f] = btoa(b);
    }));
    window.pdfMake.vfs = vfs;
    window.pdfMake.fonts = { Onest: { normal: 'Onest-Regular.ttf', bold: 'Onest-SemiBold.ttf', italics: 'Onest-Regular.ttf', bolditalics: 'Onest-SemiBold.ttf' }, Literata: { normal: 'Literata-Regular.ttf', bold: 'Literata-Regular.ttf', italics: 'Literata-Regular.ttf', bolditalics: 'Literata-Regular.ttf' } };
  })().catch(e => { ready = null; throw e; }));
}
/* Символи, яких немає у шрифті PDF; емодзі прибираємо, щоб не було порожніх квадратів */
const plain = t => String(t || '').normalize('NFC').replace(/⅓/g, '1/3').replace(/⅔/g, '2/3').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/€/g, 'EUR').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').replace(/ {2,}/g, ' ');
/* «- пункт» → список; рядок із «:» у кінці або короткий рядок над абзацом → підзаголовок; решта → абзаци */
function rich(text) {
  const out = []; let ul = null;
  const L = plain(text).split('\n'), head = (l, i) => l.trim().length < 90 && (/:$/.test(l.trim()) || ((!i || !L[i - 1].trim()) && (L[i + 1] || '').trim() && !/[.!?;,…]$/.test(l.trim()) && !/^\d+[.)]/.test(l.trim())));
  L.forEach((l, i) => {
    const m = l.match(/^\s*[-•–]\s+(.*)$/);
    if (m) { if (!ul) out.push(ul = { ul: [], markerColor: '#C0764E', margin: [0, 2, 0, 4] }); ul.ul.push({ text: m[1], margin: [0, 1, 0, 2] }); }
    else { ul = null; if (l.trim()) out.push(head(l, i) ? { text: l.trim(), bold: true, color: '#042C29', margin: [0, out.length ? 6 : 0, 0, 3] } : { text: l.trim(), margin: [0, 0, 0, 5] }); }
  });
  return out;
}
async function makePdf(d) {
  await pdfReady();
  /* Довгий блок переходить на іншу сторінку, тому без білої картки: інакше текст торкався б її краю */
  const small = x => x.text.length < 1400 && x.text.split('\n').length < 28;
  const card = (x, i) => ({ margin: [0, 0, 0, 12], unbreakable: small(x), table: { widths: ['*'], body: [[{ fillColor: small(x) ? '#FFFFFF' : null, margin: small(x) ? [18, 14, 18, 12] : [0, 8, 0, 4], stack: [
    { columns: [{ width: 26, text: String(i + 1), font: 'Literata', fontSize: 17, color: '#C0764E' }, { width: '*', text: plain(x.title) || ' ', font: 'Literata', fontSize: 17, color: '#042C29' }], margin: [0, 0, 0, 7] }, ...rich(x.text)] }]] },
    layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0 } });
  const def = {
    pageSize: 'A4', pageMargins: [48, 48, 48, 56], info: { title: 'Рекомендації', author: 'HALE' },
    background: (p, s) => ({ canvas: [{ type: 'rect', x: 0, y: 0, w: s.width, h: s.height, color: '#F7F6F1' }, ...(p === 1 ? [{ type: 'rect', x: 0, y: 0, w: s.width, h: 226, color: '#E4EDE0' }] : [])] }),
    footer: (p, n) => ({ margin: [48, 18, 48, 0], columns: [{ text: 'Юлія Кравченко, натуропат · halecare.club', fontSize: 9, color: '#5C6353' }, { text: p + ' / ' + n, alignment: 'right', fontSize: 9, color: '#5C6353', width: 50 }] }),
    defaultStyle: { font: 'Onest', fontSize: 11, lineHeight: 1.35, color: '#3A4034' },
    content: [
      { columns: [{ text: 'HALE', font: 'Literata', fontSize: 20, characterSpacing: 4, color: '#042C29' }, { text: new Date().toLocaleDateString('uk-UA'), alignment: 'right', fontSize: 10, color: '#5C6353', margin: [0, 8, 0, 0] }] },
      { text: 'Клуб сімейного здоровʼя', fontSize: 9, color: '#5C6353', margin: [0, 0, 0, 22] },
      { text: plain(d.title) || 'Персональні рекомендації', font: 'Literata', fontSize: 27, lineHeight: 1.05, color: '#042C29' },
      { text: plain(d.name) || ' ', font: 'Literata', fontSize: 20, color: '#96522E', margin: [0, 4, 0, 52] },
      ...rich(d.intro), { text: '', margin: [0, 0, 0, 8] },
      ...d.items.filter(x => x.title.trim() || x.text.trim()).map(card),
      { stack: rich(d.outro), margin: [0, 6, 0, 0], unbreakable: true }
    ]
  };
  return new Promise((ok, no) => { try { window.pdfMake.createPdf(def).getBlob(ok); } catch (e) { no(new Error('Не вдалося створити PDF')); } });
}

/* ── бібліотека ── */
function drawLib(edit) {
  const groups = [...new Set(lib.map(b => b.group))].sort((a, b) => a.localeCompare(b, 'uk')), e = edit || { id: '', group: '', title: '', text: '' };
  view.innerHTML = `<div class="stack"><div><h1>Бібліотека</h1><p class="mut">Готові блоки, з яких складаються рекомендації. Рядок, що починається з «- », у PDF стане пунктом списку, а рядок із «:» в кінці стане підзаголовком.</p></div>
${lib.length && !e.id ? '<div class="newb"><button type="button" class="go" id="newb">Новий блок</button></div>' : ''}
<div class="cols"><form class="doc${lib.length && !e.id ? ' fold' : ''}" id="lf"><h2>${e.id ? 'Змінити блок' : 'Новий блок'}</h2><div><label for="lg">Розділ</label><input id="lg" list="lgs" value="${esc(e.group)}" placeholder="Наприклад, ШКТ"><datalist id="lgs">${groups.map(g => `<option value="${esc(g)}">`).join('')}</datalist></div><div><label for="lt">Назва</label><input id="lt" value="${esc(e.title)}" required></div><div><label for="lx">Текст</label><textarea id="lx" rows="8" required>${esc(e.text)}</textarea></div><div class="row"><button class="go" id="ls">Зберегти блок</button>${e.id ? '<button type="button" id="lc">Скасувати</button>' : ''}</div></form>
<div>${lib.length > 5 ? '<label for="lq">Пошук у бібліотеці</label><input id="lq" type="search">' : ''}${lib.length ? groups.map(g => `<section class="lg"><h2>${esc(g)}</h2>${lib.filter(b => b.group === g).map(b => `<div class="libi"><h3>${esc(b.title)}</h3><p class="tx">${esc(b.text)}</p><div class="row"><button type="button" class="sm" data-ed="${esc(b.id)}">Змінити</button><button type="button" class="sm" data-del="${esc(b.id)}">Видалити</button></div></div>`).join('')}</section>`).join('') : '<p class="load">Поки порожньо. Додайте перший блок.</p>'}</div></div></div>`;
  if (e.id) window.scrollTo(0, 0);
  $('lf').onsubmit = ev => { ev.preventDefault(); busy($('ls'), 'Зберігаємо…', async () => { const b = { id: e.id, group: $('lg').value.trim() || 'Загальне', title: $('lt').value.trim(), text: $('lx').value.trim() }; b.id = (await api('libSave', b)).id; const i = lib.findIndex(x => x.id === b.id); if (i < 0) lib.push(b); else lib[i] = b; drawLib(); toast('Блок збережено'); }); };
  if ($('lq')) $('lq').oninput = ev => { const q = ev.target.value.trim().toLowerCase(); view.querySelectorAll('.lg').forEach(g => { const n = g.querySelector('h2').textContent.toLowerCase().includes(q); let any = false; g.querySelectorAll('.libi').forEach(i => { i.hidden = !(n || i.querySelector('h3').textContent.toLowerCase().includes(q) || i.querySelector('.tx').textContent.toLowerCase().includes(q)); any = any || !i.hidden; }); g.hidden = !any; }); };
  if ($('newb')) $('newb').onclick = () => { $('lf').classList.remove('fold'); $('newb').hidden = true; $('lg').focus(); };
  if ($('lc')) $('lc').onclick = () => drawLib();
  view.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => drawLib(lib.find(x => x.id === b.dataset.ed)));
  view.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Точно видалити?'; return; } busy(b, '…', async () => { await api('libDelete', { id: b.dataset.del }); lib = lib.filter(x => x.id !== b.dataset.del); drawLib(); toast('Блок видалено'); }); });
}

/* ── старт ── */
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
$('logout').onclick = async () => { try { await api('logout'); } catch (e) {} forget(); history.replaceState(null, '', location.pathname); login(); };
window.addEventListener('hashchange', route);
route();
})();
