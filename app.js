/* English Adventure — שיעורי אנגלית עם דמות מדברת, משחק קולי וזיהוי "רק אנגלית" */
'use strict';

/* ================= אחסון ================= */
const STORE_KEY = 'english-adventure-v1';
const IMG_KEY = 'english-adventure-char';
const DEFAULTS = {
  players: ['Noa', 'Maya'],
  totals: {},            // name -> points (all lessons)
  englishTotal: 0,       // team english-only points
  progress: {},          // lessonIndex -> {stars, best}
  settings: { charName: 'Tori', voice: '', rate: 0.9, speakHebrew: false, sensitivity: 5, guardInTeach: true },
};
function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (s.settings && s.settings.charName === 'Lily') s.settings.charName = 'Tori'; // השם הישן
    return { ...structuredClone(DEFAULTS), ...s, settings: { ...DEFAULTS.settings, ...(s.settings || {}) } };
  } catch (e) { return structuredClone(DEFAULTS); }
}
function saveState() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {} }
let state = loadState();

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const hasHebrew = (s) => /[֐-׿]/.test(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ================= דמות ================= */
const FALLBACK_CHAR = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 360">
 <ellipse cx="150" cy="345" rx="90" ry="12" fill="rgba(0,0,0,.15)"/>
 <ellipse cx="150" cy="215" rx="115" ry="130" fill="#ff8fc1"/>
 <ellipse cx="150" cy="250" rx="75" ry="85" fill="#ffd6e8"/>
 <path d="M55 110 L70 40 L110 95Z M245 110 L230 40 L190 95Z" fill="#ff5fa2"/>
 <circle cx="105" cy="150" r="42" fill="#fff"/><circle cx="195" cy="150" r="42" fill="#fff"/>
 <circle cx="112" cy="155" r="20" fill="#2b1055"/><circle cx="188" cy="155" r="20" fill="#2b1055"/>
 <circle cx="119" cy="147" r="7" fill="#fff"/><circle cx="195" cy="147" r="7" fill="#fff"/>
 <path d="M135 190 L165 190 L150 212Z" fill="#ffd23f"/>
 <ellipse cx="40" cy="230" rx="22" ry="55" fill="#ff5fa2" transform="rotate(20 40 230)"/>
 <ellipse cx="260" cy="230" rx="22" ry="55" fill="#ff5fa2" transform="rotate(-20 260 230)"/>
 <path d="M115 340 l-10 12 M130 340 l0 14 M185 340 l10 12 M170 340 l0 14" stroke="#ffd23f" stroke-width="6" stroke-linecap="round"/>
</svg>`);

function setCharImage() {
  const img = $('charImg');
  let stored = null;
  try { stored = localStorage.getItem(IMG_KEY); } catch (e) {}
  const useScene = (on) => {
    $('sceneBg').classList.toggle('hidden', !on);
    $('lesson').classList.toggle('scene', on);
  };
  useScene(false);
  if (stored) { img.onerror = null; img.src = stored; return; }
  // 1. דמות בלי רקע (images/character.png) — עדיפות ראשונה
  // 2. אם אין: תמונת סצנה עם רקע (images/scene.webp) שממלאת את כל המסך
  // 3. אם גם היא חסרה: ינשוף ברירת מחדל
  img.onerror = () => {
    img.onerror = null;
    const scene = $('sceneImg');
    scene.onload = () => useScene(true);
    scene.onerror = () => { img.src = FALLBACK_CHAR; };
    scene.src = 'images/scene.webp';
  };
  img.src = 'images/character.png';
}

/* ================= דיבור (TTS) ================= */
const Voice = {
  voices: [],
  load() {
    if (!window.speechSynthesis) return;
    const fill = () => { this.voices = speechSynthesis.getVoices(); fillVoiceSelect(); };
    fill();
    speechSynthesis.onvoiceschanged = fill;
  },
  // קולות נשיים בלבד
  isFemale(x) {
    if (/female/i.test(x.name)) return true;
    if (/\bmale\b/i.test(x.name)) return false;
    return /zira|jenny|aria|ava|emma|michelle|ana\b|sonia|libby|natasha|clara|hila|samantha|susan|hazel|heera|catherine|linda|karen|moira|tessa|victoria|allison|serena|fiona|joanna|salli|kimberly|ivy|kendra|amber|ashley|cora|elizabeth|jane|nancy|sara|google us english/i.test(x.name);
  },
  femaleEnglish() { return this.voices.filter((x) => x.lang.startsWith('en') && this.isFemale(x)); },
  pick(lang) {
    const v = this.voices;
    if (lang.startsWith('en')) {
      const fem = this.femaleEnglish();
      if (state.settings.voice) { const s = fem.find((x) => x.name === state.settings.voice); if (s) return s; }
      const prefs = [/Jenny|Aria|Ava|Emma|Michelle/i, /Google US English/i, /Google UK English Female/i, /Samantha|Zira/i];
      for (const p of prefs) { const f = fem.find((x) => p.test(x.name)); if (f) return f; }
      return fem.find((x) => x.lang === 'en-US') || fem[0] || null;
    }
    // עברית: רק קול נשי (למשל Hila). אם אין — לא מקריאים בעברית
    return v.find((x) => (x.lang.startsWith('he') || x.lang.startsWith('iw')) && this.isFemale(x));
  },
  speak(text, lang = 'en-US') {
    return new Promise((res) => {
      if (!window.speechSynthesis || !text) return setTimeout(res, 300);
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pick(lang);
      if (!v && lang.startsWith('he')) return res();
      if (v) u.voice = v;
      u.lang = lang;
      u.rate = lang.startsWith('en') ? Number(state.settings.rate) : 1;
      // אם אין במחשב קול נשי באנגלית — מגביהים את הקול של ברירת המחדל
      u.pitch = v ? 1.08 : 1.5;
      let done = false;
      const fin = () => { if (!done) { done = true; clearTimeout(t); res(); } };
      u.onend = fin; u.onerror = fin;
      const t = setTimeout(fin, 3000 + text.length * 140);
      speechSynthesis.speak(u);
    });
  },
  stop() { if (window.speechSynthesis) speechSynthesis.cancel(); },
};

/* ================= מיקרופון: עוצמת קול ================= */
const Mic = {
  ok: false, level: 0, floor: 0.01, analyser: null, data: null, ctx: null,
  async init() {
    if (this.ok) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const src = this.ctx.createMediaStreamSource(stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      src.connect(this.analyser);
      this.data = new Float32Array(this.analyser.fftSize);
      this.ok = true;
      return true;
    } catch (e) { console.warn('mic', e); return false; }
  },
  read() {
    if (!this.ok) return 0;
    this.analyser.getFloatTimeDomainData(this.data);
    let s = 0; for (const x of this.data) s += x * x;
    this.level = Math.sqrt(s / this.data.length);
    return this.level;
  },
  threshold() {
    const sens = Number(state.settings.sensitivity) || 5;       // 1..10
    const mult = 6 - sens * 0.4;                                 // 5.6 .. 2
    return Math.max(0.012, this.floor * mult);
  },
};

/* ================= זיהוי דיבור (באנגלית) ================= */
const Ear = {
  rec: null, supported: false, wanted: false, running: false, blocked: false, hushed: false,
  listeners: new Set(), finalHandlers: new Set(), ignoreUntil: 0,
  lastError: '', lastResult: 0, startedAt: 0, netFails: 0, quickEnds: 0, timer: 0,
  init() {
    this.SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.supported = !!this.SR;
    return this.supported;
  },
  // בכל הפעלה יוצרים "מזהה" חדש לגמרי — סשן ארוך אחד של Chrome הולך ונחלש עם הזמן
  _make() {
    const r = new this.SR();
    r.lang = 'en-US'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 5;
    r.onstart = () => { if (r !== this.rec) return; this.running = true; this.startedAt = Date.now(); };
    r.onresult = (e) => {
      if (r !== this.rec) return;
      this.lastResult = Date.now(); this.lastError = ''; this.netFails = 0; this.quickEnds = 0;
      if (Date.now() < this.ignoreUntil) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const alts = Array.from(res).map((a) => a.transcript);
        this.listeners.forEach((fn) => fn(alts, res.isFinal));
        if (res.isFinal) this.finalHandlers.forEach((fn) => fn(res[0].transcript, res[0].confidence));
      }
    };
    r.onerror = (e) => {
      if (r !== this.rec) return;
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      this.lastError = e.error;
      if (e.error === 'network') this.netFails++;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.blocked = true; this.wanted = false; }
    };
    r.onend = () => {
      if (r !== this.rec) return;
      this.running = false; this.rec = null;
      // אם הסשן נגמר מהר מאוד שוב ושוב — מאטים קצת, כדי ש-Chrome לא "יחסום" אותנו
      if (Date.now() - this.startedAt < 1500) this.quickEnds++; else this.quickEnds = 0;
      const wait = this.lastError === 'network' ? 2000 : Math.min(3000, 60 * Math.pow(2, this.quickEnds));
      this._schedule(wait);
    };
    return r;
  },
  _schedule(ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this._start(), ms); },
  _start() {
    if (!this.supported || this.rec || !this.wanted || this.hushed) return;
    this.rec = this._make(); this.startedAt = Date.now();
    try { this.rec.start(); } catch (e) { this.rec = null; this._schedule(500); }
  },
  _stop() {
    clearTimeout(this.timer);
    const r = this.rec; this.rec = null; this.running = false;
    if (r) try { r.abort(); } catch (e) {}
  },
  on() { this.wanted = true; this.hushed = false; this._start(); },
  off() { this.wanted = false; this._stop(); },
  // בזמן שהדמות מדברת — מכבים, ומיד אחרי — מתחילים סשן נקי
  hush() { this.hushed = true; this._stop(); },
  resume() { this.hushed = false; if (this.wanted) this._start(); },
  // אם הזיהוי "נתקע" (יש קול בחדר ואין תוצאות זמן רב) — מתחילים אותו מחדש
  kick() { if (this.rec) { this._stop(); this._schedule(50); } },
  status() {
    if (!this.supported) return { cls: 'bad', text: '❌ הדפדפן לא תומך בזיהוי דיבור — פתחי ב-Chrome' };
    if (this.blocked) return { cls: 'bad', text: '❌ אין הרשאה למיקרופון' };
    if (this.lastError === 'network' && this.netFails >= 2) return { cls: 'bad', text: '❌ אין חיבור לזיהוי הדיבור של Google (אולי הסינון חוסם)' };
    if (this.lastError === 'audio-capture') return { cls: 'bad', text: '❌ לא נמצא מיקרופון' };
    if (this.hushed) return { cls: '', text: '🗣️ טורי מדברת…' };
    if (!this.wanted) return { cls: '', text: '🎤 המיקרופון כבוי' };
    if (Date.now() - this.lastResult < 4000) return { cls: 'ok', text: '🟢 שומעת אתכן' };
    return { cls: 'ok', text: '🎤 מקשיבה…' };
  },
};

/* ================= התאמת מילים ================= */
const ALIASES = {
  sea: ['see', 'c'], sun: ['son'], buy: ['by', 'bye'], sell: ['cell'], hour: ['our'], eyes: ['ice', "i's", 'ayes'],
  ears: ['years'], nose: ['knows', "no's"], tree: ['three'], three: ['tree', 'free', 'tri'], read: ['red', 'reed'], break: ['brake'], new: ['knew'],
  flower: ['flour'], plane: ['plain'], aunt: ['ant', "aren't"], rice: ['rise'], bored: ['board'], pay: ['pei'],
  week: ['weak'], 'ice cream': ['icecream', 'i scream'], pajamas: ['pyjamas'], hi: ['high'], hair: ['hare'],
  draw: ['drew', 'drawl'], wash: ['wish'], sad: ['set'], vet: ['bet', 'vat'], sing: ['sang', 'seeing'],
  'ride a bike': ['ride bike', 'ride the bike', 'riding a bike'], 'post office': ['postoffice'],
  'police officer': ['policeofficer', 'police'], bag: ['back'], cook: ['cooke'], hat: ['hot'], leg: ['lag', 'lake'],
};
function norm(s) { return s.toLowerCase().replace(/[^a-z'\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
// "שלד צלילי" — מקל על מבטא ישראלי (th→d, w→v, c→k וכו'). האות הראשונה נשמרת.
function phon(s) {
  s = s.replace(/s$/, '').replace(/th/g, 'd').replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k').replace(/q/g, 'k').replace(/z/g, 's').replace(/w/g, 'v').replace(/x/g, 'ks')
    .replace(/gh/g, '').replace(/(.)\1+/g, '$1');
  return s[0] + s.slice(1).replace(/[aeiouyh]/g, '');
}
function tokenOk(tok, w) {
  if (tok === w || tok === w + 's' || tok + 's' === w || tok === w + 'es') return true;
  if (w.length >= 4 && lev(tok, w) <= 1 && tok[0] === w[0]) return true;
  if (w.length >= 5 && lev(tok, w) <= 1) return true;
  if (w.length >= 7 && lev(tok, w) <= 2) return true;
  if (w.length >= 5 && tok.length >= 3) {
    const a = phon(tok), b = phon(w);
    if (b.length >= 2 && (a === b || (b.length >= 4 && lev(a, b) <= 1))) return true;
  }
  return false;
}
function heard(alts, target) {
  const t = norm(target);
  const forms = [t, ...(ALIASES[t] || [])];
  return alts.some((a) => {
    const n = norm(a);
    if (!n) return false;
    const toks = n.split(' ');
    const joined = n.replace(/ /g, '');
    return forms.some((f) => {
      if ((' ' + n + ' ').includes(' ' + f + ' ')) return true;
      if (f.length >= 5 && joined.includes(f.replace(/ /g, ''))) return true;
      return f.split(' ').every((w) => toks.some((k) => tokenOk(k, w)));
    });
  });
}

/* ================= שומר "רק אנגלית" ================= */
// מילים בעברית שהמזהה האנגלי נוטה "לשמוע" כשמדברים עברית
// (מילים שהן גם מילים באנגלית, כמו at / lo / ma, הוצאו — הן גרמו לטעויות)
const HEBREWISH = new Set(['sababa', 'yalla', 'yallah', 'beseder', 'toda', 'todah', 'achla', 'walla', 'wallah', 'stam', 'eize', 'eizeh', 'lama', 'ata', 'zot', 'bevakasha', 'motek', 'achi', 'kapara', 'yofi', 'betach', 'nachon', 'eich', 'efo', 'eifo', 'naim', 'shtok', 'tishtok', 'tishtki', 'ein', 'yesh', 'kama']);
// כל דקה שבה נשמעה אנגלית ולא נשמעה עברית = 2 נקודות לקבוצה.
// דקה שבה נשמעה עברית (או שלא דיברו בכלל) = 0 נקודות. אין הורדת נקודות.
const MINUTE_MS = 60000;
const MINUTE_POINTS = 2;
const Guard = {
  active: false, finals: [], speechStart: 0, lastVoice: 0, voiced: 0, lastTick: 0,
  cb: {}, cur: null, session: 0,
  newMinute() { return { english: false, hebrew: false, elapsed: 0, strikes: 0 }; },
  start(cb) {
    this.cb = cb || {}; this.session++;
    this.active = true; this.speechStart = 0; this.voiced = 0; this.finals = [];
    this.cur = this.newMinute(); this.lastTick = Date.now();
    this.emit();
  },
  stop() { this.active = false; this.speechStart = 0; },
  emit() { if (this.cb.onStatus) this.cb.onStatus(this.cur); },
  markEnglish(rec) {
    const was = rec.english; rec.english = true;
    if (rec === this.cur && !was) this.emit();
    if (this.cb.onEnglish) this.cb.onEnglish();
  },
  markHebrew(rec) {
    rec.hebrew = true;
    if (rec === this.cur) this.emit();
    if (this.cb.onHebrew) this.cb.onHebrew(rec === this.cur);
  },
  undoHebrew() {
    if (!this.active || !this.cur.hebrew) return false;
    this.cur.hebrew = false; this.emit(); return true;
  },
  handleFinal(text, conf) {
    const words = norm(text).split(' ').filter(Boolean);
    if (!words.length) return;
    const heb = words.filter((w) => HEBREWISH.has(w)).length;
    const hebrewish = heb > 0 && heb / words.length >= 0.5;
    const english = !hebrewish && (conf === 0 || conf >= 0.3);
    this.finals.push({ t: Date.now(), english });
    if (!this.active) return;
    if (english) this.markEnglish(this.cur);
    else if (hebrewish) this.markHebrew(this.cur);
  },
  // נקרא כל 60ms. muted = הדמות מדברת; paused = השיעור מושהה (השעון עוצר)
  tick(muted, paused) {
    const lvl = Mic.read();
    const th = Mic.threshold();
    const now = Date.now();
    const dt = Math.min(now - this.lastTick, 1000); this.lastTick = now;
    if (lvl < th) Mic.floor = Math.min(0.03, Mic.floor * 0.98 + Math.max(lvl, 0.002) * 0.02);
    if (!this.active) { this.speechStart = 0; this.voiced = 0; return lvl; }
    if (!paused) {
      this.cur.elapsed += dt;
      if (this.cur.elapsed >= MINUTE_MS) this.rollover();
    }
    if (muted) { this.speechStart = 0; this.voiced = 0; return lvl; }
    if (lvl > th) {
      if (!this.speechStart) { this.speechStart = now; this.segRec = this.cur; }
      this.lastVoice = now; this.voiced += dt;
    } else if (this.speechStart && now - this.lastVoice > 700) {
      const seg = { start: this.speechStart, end: this.lastVoice, voiced: this.voiced, rec: this.segRec };
      this.speechStart = 0; this.voiced = 0;
      if (seg.voiced >= 1200) setTimeout(() => this.judge(seg), 2500);
    }
    return lvl;
  },
  rollover() {
    const rec = this.cur, s = this.session;
    this.cur = this.newMinute(); this.emit();
    // מחכים רגע — תוצאות הזיהוי מגיעות באיחור קטן
    setTimeout(() => {
      if (s !== this.session) return;
      if (this.cb.onMinute) this.cb.onMinute(rec.english && !rec.hebrew, rec);
    }, 2500);
  },
  judge(seg) {
    if (!this.active) return;
    // אם שירות הזיהוי לא עובד — לא מענישים (אי אפשר לדעת מה נאמר)
    if (Ear.lastError === 'network' || !Ear.running && Date.now() - Ear.lastResult > 15000) return;
    const rel = this.finals.filter((f) => f.t >= seg.start - 500 && f.t <= seg.end + 2500);
    if (rel.some((f) => f.english)) return;
    // דיבור ארוך שלא זוהה כאנגלית = "חשד". רק כמה חשדות באותה דקה נחשבים עברית
    // (רעש, צחוק או הזזת כיסא לא יפסלו דקה שלמה)
    const rec = seg.rec || this.cur;
    rec.strikes = (rec.strikes || 0) + 1;
    const sens = Number(state.settings.sensitivity) || 5;
    const need = sens >= 8 ? 1 : sens >= 4 ? 2 : 3;
    if (rec.strikes >= need) this.markHebrew(rec);
  },
};

/* ================= זרימת השיעור ================= */
class Cancelled extends Error {}
const Flow = { token: 0, paused: false, skip: false, speaking: false, manualCorrect: false };
function alive(tok) { if (tok !== Flow.token) throw new Cancelled(); }
async function holdIfPaused(tok) { while (Flow.paused) { await sleep(150); alive(tok); } }

let L = null; // current lesson session

function setTalking(on) { $('charWrap').classList.toggle('talking', on); $('lesson').classList.toggle('talking', on); }
function setBubble(en, he) { $('bEn').textContent = en || ''; $('bHe').textContent = he || ''; }
async function say(tok, en, he, { heSpeak = true } = {}) {
  alive(tok); await holdIfPaused(tok);
  Flow.skip = false;
  setBubble(en, he);
  Flow.speaking = true;
  Ear.ignoreUntil = Date.now() + 60000;
  Ear.hush();
  setTalking(true);
  await Voice.speak(en, 'en-US');
  if (!Flow.skip && heSpeak && he && state.settings.speakHebrew) { alive(tok); await Voice.speak(he, 'he-IL'); }
  setTalking(false);
  Flow.speaking = false;
  Ear.ignoreUntil = Date.now() + 250;
  Ear.resume();
  alive(tok);
  await sleep(250);
}

function listenFor(tok, target, ms, label, { onHalf } = {}) {
  return new Promise((resolve, reject) => {
    const bar = $('listenbar');
    bar.classList.add('on');
    $('lbText').textContent = label;
    $('lbHeard').textContent = '';
    Flow.skip = false; Flow.manualCorrect = false;
    const t0 = Date.now(); let pausedFor = 0; let pauseStart = 0; let half = false;
    const fn = (alts, isFinal) => {
      $('lbHeard').textContent = alts[0];
      if (heard(alts, target)) { if (Guard.active) Guard.markEnglish(Guard.cur); finish(true); }
    };
    Ear.listeners.add(fn);
    const iv = setInterval(() => {
      if (tok !== Flow.token) { cleanup(); reject(new Cancelled()); return; }
      if (Flow.paused) { if (!pauseStart) pauseStart = Date.now(); return; }
      if (pauseStart) { pausedFor += Date.now() - pauseStart; pauseStart = 0; }
      if (Flow.manualCorrect) { if (Guard.active) Guard.markEnglish(Guard.cur); return finish(true); }
      if (Flow.skip) return finish(false);
      const el = Date.now() - t0 - pausedFor;
      $('lbTimer').style.width = Math.min(100, (el / ms) * 100) + '%';
      if (!half && el > ms / 2) { half = true; onHalf && onHalf(); }
      if (el >= ms) finish(false);
    }, 100);
    function cleanup() { clearInterval(iv); Ear.listeners.delete(fn); bar.classList.remove('on'); $('lbTimer').style.width = '0'; }
    function finish(ok) { cleanup(); resolve(ok); }
  });
}

function popText(text, bad = false) {
  const s = document.createElement('span');
  s.textContent = text; if (bad) s.className = 'bad';
  $('pop').appendChild(s);
  setTimeout(() => s.remove(), 1400);
}
function confetti(n = 80) {
  const colors = ['#ff5fa2', '#ffd23f', '#2ec27e', '#4f7cff', '#8a4fff'];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('div');
    c.className = 'confetti';
    c.style.left = Math.random() * 100 + 'vw';
    c.style.background = pick(colors);
    c.style.animationDuration = 2 + Math.random() * 2.5 + 's';
    c.style.animationDelay = Math.random() * 0.8 + 's';
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 6000);
  }
}

function sayName(n) { return hasHebrew(n) ? '' : n; }
function playersList() { const p = state.players.filter((x) => x && x.trim()); return p.length ? p : ['Girls']; }

function renderChips(turn = -1) {
  $('playerChips').innerHTML = L.players.map((p, i) =>
    `<div class="chip ${i === turn ? 'turn' : ''}">👧 ${esc(p)} <b>${L.scores[i]}</b></div>`).join('');
  updateTeamScore();
}
function addPlayerPoints(i, n) { L.scores[i] += n; renderChips(L.turn); }
let lastTeam = 0;
function updateTeamScore() {
  if (!L) return;
  const total = L.scores.reduce((a, b) => a + b, 0) + L.english;
  $('teamTotal').textContent = total;
  if (total !== lastTeam) { const t = $('teamScore'); t.classList.remove('bump'); void t.offsetWidth; t.classList.add('bump'); }
  lastTeam = total;
}

function guardOn() {
  $('englishMeter').classList.remove('hidden');
  Guard.start({
    onStatus: renderMinuteState,
    onHebrew: (isCurrent) => {
      if (!isCurrent) return;
      const m = $('englishMeter'); m.classList.remove('alert'); void m.offsetWidth; m.classList.add('alert'); setTimeout(() => m.classList.remove('alert'), 1500);
      popText('🤫 English only, please!', true);
    },
    onMinute: (ok, rec) => {
      L.minutes++;
      if (ok) {
        L.goodMinutes++; L.english += MINUTE_POINTS;
        $('emPoints').textContent = L.english; updateTeamScore();
        popText(`⏱ +${MINUTE_POINTS} דקה של אנגלית!`);
      } else {
        popText(rec.hebrew ? '⏱ הדקה לא נספרה — נשמעה עברית' : '⏱ הדקה לא נספרה — לא שמעתי אנגלית', true);
      }
    },
  });
}
function renderMinuteState(m) {
  const el = $('minuteState'); if (!el || !m) return;
  el.className = 'minute-state ' + (m.hebrew ? 'bad' : m.english ? 'good' : '');
  el.textContent = m.hebrew ? '🔴 נשמעה עברית — הדקה הזו לא תיספר'
    : m.english ? '🟢 רק אנגלית — ממשיכות כך!'
    : '⚪ מחכה לשמוע אנגלית…';
}
function guardOff() { Guard.stop(); }

/* ---------- כרטיסים ---------- */
function showCard(html, cls = '') { const c = $('card'); c.className = 'card ' + cls; c.innerHTML = html; }
function hideCard() { $('card').className = 'card hidden'; $('options').innerHTML = ''; }
function teachCard(w) {
  showCard(`<div class="emoji">${w.emoji}</div><div class="word" dir="ltr">${esc(w.en)}</div><div class="he">${esc(w.he)}</div>
    <div class="sent" dir="ltr">${esc(w.s)}</div><div class="sent-he">${esc(w.sHe)}</div>`);
}
function blankSentence(w) {
  const re = new RegExp('\\b' + w.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(s|es)?\\b', 'i');
  return re.test(w.s) ? esc(w.s).replace(re, '<span class="blank">&nbsp;?&nbsp;</span>') : null;
}
function showOptions(words, correct, clickable) {
  const opts = shuffle([correct, ...shuffle(words.filter((x) => x !== correct)).slice(0, 2)]);
  $('options').innerHTML = opts.map((o) => `<button class="opt ${clickable ? 'clickable' : ''}" dir="ltr" data-w="${esc(o.en)}">${esc(o.en)}</button>`).join('');
  if (clickable) $('options').querySelectorAll('.opt').forEach((b) => b.onclick = () => {
    if (b.dataset.w === correct.en) Flow.manualCorrect = true; else { b.style.opacity = .4; }
  });
}
function markGoodOption(w) { $('options').querySelectorAll('.opt').forEach((b) => { if (b.dataset.w === w.en) b.classList.add('good'); }); }

/* ---------- השיעור עצמו ---------- */
async function runLesson(idx) {
  const tok = ++Flow.token;
  Voice.stop(); Flow.paused = false; $('pausedOverlay').classList.add('hidden');
  const lesson = LESSONS[idx];
  const cn = state.settings.charName || 'Tori';
  L = { idx, lesson, players: playersList(), scores: playersList().map(() => 0), english: 0, minutes: 0, goodMinutes: 0, turn: -1, correct: 0, rounds: 0 };
  showScreen('lesson');
  $('lessonTitle').innerHTML = `<span dir="ltr">Lesson ${idx + 1}: ${esc(lesson.title)}</span> · ${esc(lesson.he)}`;
  $('charName').textContent = cn; $('sceneName').textContent = cn;
  $('emPoints').textContent = '0';
  $('endOverlay').classList.add('hidden');
  $('minuteBar').style.width = '0';
  $('minuteState').className = 'minute-state';
  $('minuteState').textContent = '⚪ הספירה תתחיל בקרוב…';
  lastTeam = 0; hideCard(); renderChips();
  const micOk = Ear.init() && (await Mic.init());
  if (micOk) Ear.on();
  L.mic = micOk && !Ear.blocked;
  if (state.settings.guardInTeach && L.mic) guardOn();
  if (!L.mic) { $('minuteState').className = 'minute-state bad'; $('minuteState').textContent = '🎤 המיקרופון לא פעיל — הדקות לא נספרות'; }

  try {
    const names = L.players.map(sayName).filter(Boolean);
    const hi = names.length ? `Hello ${names.join(' and ')}!` : 'Hello, girls!';
    await say(tok, `${hi} I am ${cn}.`, 'שלום בנות! אני ' + cn + '.');
    await say(tok, `Today we will learn ten new words about ${lesson.title.toLowerCase()}.`, `היום נלמד עשר מילים חדשות בנושא: ${lesson.he}.`);
    await say(tok, 'Remember: in this game we speak only English!', 'זכרו: במשחק הזה מדברים רק אנגלית! כל דקה של אנגלית בלבד שווה 2 נקודות.');
    if (!L.mic) await say(tok, 'I cannot hear you, so the teacher can press the space key for a correct answer.', 'המיקרופון לא פעיל — אפשר ללחוץ על רווח כשהתשובה נכונה, או ללחוץ על התשובה.');

    // ---- שלב 1: לימוד המילים ----
    for (let i = 0; i < lesson.words.length; i++) {
      const w = lesson.words[i];
      teachCard(w);
      await say(tok, w.en + '.', w.he, { heSpeak: true });
      await say(tok, w.s, w.sHe);
      await say(tok, `Now you! Say: ${w.en}!`, `עכשיו אתן! תגידו: ${w.en}`);
      let ok = await listenFor(tok, w.en, 7000, `Say: ${w.en}`);
      if (!ok && !Flow.skip) {
        await say(tok, `Listen again: ${w.en}. ${w.en}!`, 'עוד פעם: ' + w.he);
        ok = await listenFor(tok, w.en, 6000, `Say: ${w.en}`);
      }
      if (ok) {
        $('card').classList.add('correct');
        popText('⭐ +2');
        L.scores = L.scores.map((s) => s + 2); renderChips();
        await say(tok, pick(['Great job!', 'Excellent!', 'Perfect!', 'Wow, very good!', 'Yes! Well done!']), '');
      }
    }
    hideCard();

    // ---- שלב 2: המשחק ----
    await say(tok, "Now it's game time!", 'עכשיו — משחק! כל אחת בתורה עונה בקול, באנגלית.');
    await say(tok, 'Every minute you speak only English, the team gets two points. If I hear Hebrew, that minute gets no points!', 'כל דקה שבה מדברים בחדר רק אנגלית — הקבוצה מקבלת 2 נקודות. אם אשמע עברית, הדקה הזו לא נספרת!');
    if (L.mic && !Guard.active) guardOn();

    const order = shuffle(lesson.words);
    const types = ['picture', 'hebrew', 'sentence'];
    for (let r = 0; r < order.length; r++) {
      const w = order[r];
      L.turn = r % L.players.length; renderChips(L.turn);
      const pname = L.players[L.turn];
      let type = types[r % 3];
      const blanked = blankSentence(w);
      if (type === 'sentence' && !blanked) type = 'picture';
      $('options').innerHTML = '';
      let q, qHe;
      if (type === 'picture') {
        showCard(`<div class="q" dir="ltr">What is this?</div><div class="emoji">${w.emoji}</div><div class="hintletters" id="hintL" dir="ltr"></div>`);
        q = 'What is this?'; qHe = 'מה זה? תגידי באנגלית.';
      } else if (type === 'hebrew') {
        showCard(`<div class="q" dir="ltr">How do you say it in English?</div><div class="big-he">${esc(w.he)}</div><div class="hintletters" id="hintL" dir="ltr"></div>`);
        q = 'How do you say this in English?'; qHe = 'איך אומרים את זה באנגלית?';
      } else {
        showCard(`<div class="q" dir="ltr">Which word is missing?</div><div class="sent" dir="ltr">${blanked}</div><div class="sent-he">${esc(w.sHe)}</div>`);
        q = 'Which word is missing?'; qHe = 'איזו מילה חסרה?';
        showOptions(lesson.words, w, !L.mic);
      }
      const nm = sayName(pname);
      await say(tok, `${nm ? nm + ', ' : ''}your turn! ${q}`, `${pname}, תורך! ${qHe}`);
      let hinted = false;
      if (!L.mic && type !== 'sentence') showOptions(lesson.words, w, true);
      const ok = await listenFor(tok, w.en, 12000, `${pname}: answer in English`, {
        onHalf: () => {
          hinted = true;
          if (type !== 'sentence') {
            const h = $('hintL'); if (h) h.textContent = w.en.split('').map((c, i) => (i === 0 || c === ' ' ? c : '_')).join('');
            if (L.mic) showOptions(lesson.words, w, false);
          }
        },
      });
      L.rounds++;
      if (ok) {
        L.correct++;
        const pts = hinted ? 5 : 10;
        $('card').classList.add('correct'); markGoodOption(w);
        addPlayerPoints(L.turn, pts); popText(`🎉 +${pts}`);
        await say(tok, pick([`Yes! ${w.en}! Great job!`, `Correct! ${w.en}!`, `Amazing! It is ${w.en}!`]), w.he);
      } else {
        $('card').classList.add('wrong'); markGoodOption(w);
        await say(tok, `The answer is: ${w.en}. Everybody, say ${w.en}!`, `התשובה: ${w.en} — ${w.he}`);
        const again = await listenFor(tok, w.en, 5000, `Say: ${w.en}`);
        if (again) { addPlayerPoints(L.turn, 2); popText('+2'); }
      }
      await sleep(400); alive(tok);
    }
    L.turn = -1; renderChips();
    guardOff(); hideCard();
    await finishLesson(tok);
  } catch (e) {
    if (!(e instanceof Cancelled)) console.error(e);
  } finally {
    setTalking(false);
  }
}

async function finishLesson(tok) {
  const ratio = L.rounds ? L.correct / L.rounds : 0;
  const stars = ratio >= 0.9 ? 3 : ratio >= 0.6 ? 2 : 1;
  const prev = state.progress[L.idx] || { stars: 0, best: 0 };
  const total = L.scores.reduce((a, b) => a + b, 0) + L.english;
  state.progress[L.idx] = { stars: Math.max(prev.stars, stars), best: Math.max(prev.best, total) };
  L.players.forEach((p, i) => { state.totals[p] = (state.totals[p] || 0) + L.scores[i]; });
  state.englishTotal = (state.englishTotal || 0) + L.english;
  saveState();
  confetti();
  const winner = L.scores.length > 1 ? L.scores.indexOf(Math.max(...L.scores)) : -1;
  $('endBox').innerHTML = `
    <h2>🏆 כל הכבוד!</h2>
    <div class="big-stars">${'⭐'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
    <p>${L.correct} מתוך ${L.rounds} תשובות נכונות</p>
    <div class="results">
      ${L.players.map((p, i) => `<div class="res-row"><span>👧 ${esc(p)}${i === winner && L.scores.filter((s) => s === L.scores[i]).length === 1 ? ' 👑' : ''}</span><b>${L.scores[i]}</b></div>`).join('')}
      ${L.mic ? `<div class="res-row"><span>⏱ דקות של אנגלית בלבד: ${L.goodMinutes} מתוך ${L.minutes}</span><b>+${L.english}</b></div>` : ''}
    </div>
    <div class="row" style="justify-content:center">
      <button class="btn" id="btnAgain">🔁 שוב</button>
      ${L.idx < LESSONS.length - 1 ? '<button class="btn" id="btnNext">➡ השיעור הבא</button>' : ''}
      <button class="btn ghost" id="btnHome">🏠 לכל השיעורים</button>
    </div>`;
  $('endOverlay').classList.remove('hidden');
  const idx = L.idx;
  $('btnAgain').onclick = () => runLesson(idx);
  if ($('btnNext')) $('btnNext').onclick = () => runLesson(idx + 1);
  $('btnHome').onclick = () => exitLesson();
  try { await say(tok, `Great work today! You got ${stars} ${stars === 1 ? 'star' : 'stars'}. See you next time. Bye bye!`, 'עבודה מעולה היום! נתראה בפעם הבאה!'); } catch (e) {}
}

function exitLesson() {
  Flow.token++; Flow.paused = false;
  Voice.stop(); Ear.off(); guardOff();
  $('pausedOverlay').classList.add('hidden');
  $('endOverlay').classList.add('hidden');
  renderHome(); showScreen('home');
}

/* ================= מסכים ================= */
function showScreen(id) { document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id)); }

function renderHome() {
  const t = state.totals;
  const chips = playersList().map((p) => `<div class="total-chip">👧 ${esc(p)}: <b>${t[p] || 0}</b></div>`).join('');
  $('totals').innerHTML = chips + `<div class="total-chip">🗣️ נקודות אנגלית: <b>${state.englishTotal || 0}</b></div>`;
  $('lessonGrid').innerHTML = LESSONS.map((l, i) => {
    const p = state.progress[i];
    const st = p ? '⭐'.repeat(p.stars) + '☆'.repeat(3 - p.stars) : '☆☆☆';
    return `<button class="lcard ${p ? 'done' : ''}" data-i="${i}"><span class="num">${i + 1}</span>
      <div class="ic">${l.icon}</div><div class="t-en" dir="ltr">${esc(l.title)}</div><div class="t-he">${esc(l.he)}</div><div class="stars">${st}</div></button>`;
  }).join('');
  $('lessonGrid').querySelectorAll('.lcard').forEach((b) => b.onclick = () => runLesson(Number(b.dataset.i)));
}

/* ---------- הגדרות ---------- */
function fillVoiceSelect() {
  const sel = $('voiceSelect'); if (!sel) return;
  const en = Voice.femaleEnglish();
  sel.innerHTML = `<option value="">${en.length ? 'אוטומטי (הקול הנשי הטוב ביותר)' : 'לא נמצא קול נשי באנגלית במחשב'}</option>` + en.map((v) => `<option value="${esc(v.name)}">${esc(v.name)} (${v.lang})</option>`).join('');
  sel.value = state.settings.voice || '';
  // אזהרה במסך הבית אם אין קול נשי באנגלית בדפדפן הזה
  const warn = $('voiceWarn');
  if (warn) warn.classList.toggle('hidden', !(Voice.voices.length && !en.length));
}
function testVoice() {
  const prev = state.settings.voice;
  state.settings.voice = $('voiceSelect').value;
  state.settings.rate = Number($('rateInput').value);
  const v = Voice.pick('en-US');
  $('voiceInfo').textContent = v
    ? `🔊 משמיעה עכשיו: ${v.name}`
    : `⚠️ לא נמצא קול נשי באנגלית בדפדפן הזה (נמצאו ${Voice.voices.length} קולות). נסי לפתוח ב-Chrome או ב-Edge.`;
  Voice.stop();
  Voice.speak(`Hi girls! My name is ${$('charNameInput').value.trim() || 'Tori'}. Let's learn English together!`);
  state.settings.voice = prev;
}
function openSettings() {
  for (let i = 0; i < 4; i++) $('pn' + i).value = state.players[i] || '';
  const s = state.settings;
  $('charNameInput').value = s.charName;
  $('rateInput').value = s.rate; $('rateVal').textContent = s.rate;
  $('sensInput').value = s.sensitivity; $('sensVal').textContent = s.sensitivity;
  $('speakHe').checked = !!s.speakHebrew;
  $('guardInTeach').checked = !!s.guardInTeach;
  fillVoiceSelect();
  $('settingsModal').classList.remove('hidden');
}
function saveSettings() {
  state.players = [0, 1, 2, 3].map((i) => $('pn' + i).value.trim()).filter(Boolean);
  const s = state.settings;
  s.charName = $('charNameInput').value.trim() || 'Tori';
  s.rate = Number($('rateInput').value);
  s.sensitivity = Number($('sensInput').value);
  s.speakHebrew = $('speakHe').checked;
  s.guardInTeach = $('guardInTeach').checked;
  s.voice = $('voiceSelect').value;
  saveState(); renderHome();
  $('settingsModal').classList.add('hidden');
  Voice.speak(`Hi! I am ${s.charName}.`);
}
function loadCharFile(file) {
  const r = new FileReader();
  r.onload = () => {
    const img = new Image();
    img.onload = () => {
      const max = 700, k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/png');
      try { localStorage.setItem(IMG_KEY, url); } catch (e) { alert('התמונה גדולה מדי לשמירה. נסי תמונה קטנה יותר, או שימי אותה בתיקייה images בשם character.png'); }
      setCharImage();
    };
    img.src = r.result;
  };
  r.readAsDataURL(file);
}

/* ---------- בדיקת מיקרופון ---------- */
let micTestOn = false;
async function openMicTest() {
  $('micModal').classList.remove('hidden');
  $('mtVerdict').textContent = 'מאתחל…';
  const ok = Ear.init() && (await Mic.init());
  if (!ok) { $('mtVerdict').textContent = '❌ אין גישה למיקרופון או שהדפדפן לא תומך בזיהוי דיבור. נסי ב-Chrome.'; return; }
  micTestOn = true;
  Ear.on();
  $('mtVerdict').textContent = 'דברי עכשיו…';
  Guard.start({
    onEnglish: () => { $('mtVerdict').innerHTML = '<span style="color:var(--green)">✅ זוהתה אנגלית!</span>'; },
    onHebrew: () => { $('mtVerdict').innerHTML = '<span style="color:var(--red)">🤫 זה לא נשמע כמו אנגלית</span>'; },
  });
  Ear.listeners.add(micTestListener);
}
function micTestListener(alts) { $('mtHeard').textContent = alts[0] || '…'; }
function closeMicTest() {
  micTestOn = false; Guard.stop(); Ear.listeners.delete(micTestListener);
  if (!$('lesson').classList.contains('active')) Ear.off();
  $('micModal').classList.add('hidden');
}

/* ================= לולאה כללית ================= */
function loop() {
  const muted = Flow.speaking || Date.now() < Ear.ignoreUntil || Flow.paused;
  const lvl = Mic.ok ? Guard.tick(muted, Flow.paused) : 0;
  const pct = Math.min(100, (lvl / 0.15) * 100);
  if ($('micLevel')) $('micLevel').style.width = pct + '%';
  if (Guard.active && Guard.cur && $('minuteBar')) {
    $('minuteBar').style.width = Math.min(100, (Guard.cur.elapsed / MINUTE_MS) * 100) + '%';
  }
  // מצב זיהוי הדיבור + "החייאה" אם הזיהוי נתקע
  const now = Date.now();
  if (now - (loop.lastSt || 0) > 400) {
    loop.lastSt = now;
    const st = Ear.status(), el = $('srStatus');
    if (el) { el.className = 'sr-status ' + st.cls; el.textContent = st.text; }
    if (Ear.wanted && Ear.running && !muted && now - Guard.lastVoice < 1500 &&
        now - Math.max(Ear.lastResult, Ear.startedAt) > 12000) { Ear.startedAt = now; Ear.kick(); }
  }
  if (micTestOn) {
    const st = Ear.status();
    if (st.cls === 'bad' && $('mtVerdict').dataset.err !== st.text) { $('mtVerdict').dataset.err = st.text; $('mtVerdict').innerHTML = `<span style="color:var(--red)">${st.text}</span>`; }
    $('mtLevel').style.width = pct + '%';
    $('mtThresh').style.left = Math.min(100, (Mic.threshold() / 0.15) * 100) + '%';
  }
}

/* ================= אירועים ================= */
function wire() {
  Ear.finalHandlers.add((t, c) => Guard.handleFinal(t, c));
  $('charImg').parentElement.id = 'charWrap';
  $('btnSettings').onclick = openSettings;
  $('btnVoiceTest').onclick = testVoice;
  $('btnCloseSettings').onclick = () => $('settingsModal').classList.add('hidden');
  $('btnSaveSettings').onclick = saveSettings;
  $('rateInput').oninput = (e) => $('rateVal').textContent = e.target.value;
  $('sensInput').oninput = (e) => { $('sensVal').textContent = e.target.value; state.settings.sensitivity = Number(e.target.value); };
  $('charFile').onchange = (e) => e.target.files[0] && loadCharFile(e.target.files[0]);
  $('btnCharReset').onclick = () => { try { localStorage.removeItem(IMG_KEY); } catch (e) {} setCharImage(); };
  $('btnReset').onclick = () => {
    if (!confirm('למחוק את כל הנקודות והכוכבים?')) return;
    state.totals = {}; state.englishTotal = 0; state.progress = {}; saveState(); renderHome();
  };
  $('btnMicTest').onclick = openMicTest;
  $('btnCloseMic').onclick = closeMicTest;
  $('btnExit').onclick = exitLesson;
  $('btnPause').onclick = togglePause;
  $('btnResume').onclick = togglePause;
  $('btnSkip').onclick = doSkip;
  document.addEventListener('keydown', (e) => {
    if (!$('lesson').classList.contains('active')) return;
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); Flow.manualCorrect = true; }
    else if (e.key === 'n' || e.key === 'N' || e.key === 'מ') doSkip();
    else if (e.key === 'p' || e.key === 'P' || e.key === 'פ') togglePause();
    else if ((e.key === 'h' || e.key === 'H' || e.key === 'י') && Guard.active) Guard.markHebrew(Guard.cur);
    else if ((e.key === 'u' || e.key === 'U' || e.key === 'ו') && Guard.undoHebrew()) popText('↩ הסימון בוטל — הדקה עדיין נספרת');
    else if (e.key === 'Escape') exitLesson();
  });
}
function doSkip() { Flow.skip = true; Voice.stop(); }
function togglePause() {
  Flow.paused = !Flow.paused;
  $('pausedOverlay').classList.toggle('hidden', !Flow.paused);
  if (Flow.paused) { Voice.stop(); Ear.off(); } else if (L && L.mic) Ear.on();
}

wire();
setCharImage();
Voice.load();
renderHome();
setInterval(loop, 60);
