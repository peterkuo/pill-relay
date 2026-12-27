'use strict';

(() => {
  const SLOTS = ['morning', 'noon', 'evening', 'bedtime'];
  const SLOT_COLOR = {
    morning: { fg: '#92400e', bg: '#fef3c7', band: '#d97706' },
    noon:    { fg: '#115e59', bg: '#ccfbf1', band: '#0f766e' },
    evening: { fg: '#1e40af', bg: '#dbeafe', band: '#1d4ed8' },
    bedtime: { fg: '#4c1d95', bg: '#ede9fe', band: '#6d28d9' }
  };

  function makeSlotSvg(slot) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'ico');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const add = (tag, attrs) => {
      const n = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      svg.appendChild(n);
    };
    if (slot === 'morning') {
      add('circle', { cx: '12', cy: '12', r: '4' });
      add('path', { d: 'M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1' });
    } else if (slot === 'noon') {
      add('circle', { cx: '12', cy: '12', r: '5' });
      add('path', { d: 'M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4' });
    } else if (slot === 'evening') {
      add('path', { d: 'M17 18a5 5 0 0 0-10 0' });
      add('path', { d: 'M12 9V5M4.2 10.2l1.4 1.4M1 18h22M18.4 11.6l1.4-1.4' });
    } else {
      add('path', { d: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z' });
    }
    return svg;
  }
  const LANG_KEY = 'pill-relay.language';
  const STATE_KEY = 'pill-relay.state';
  const DEFAULT_TIMES = { morning: '08:00', noon: '12:30', evening: '18:00', bedtime: '21:30' };
  const MAX_BITS = 30;
  const SHARE_BASE = 'https://peterkuo.github.io/pill-relay/';

  const el = id => document.getElementById(id);

  // Safe persistence helpers (direct method pattern for archive isolation).
  function storageGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function storageSet(key, val) {
    try { localStorage.setItem(key, val); return true; } catch { return false; }
  }
  function storageRemove(key) {
    try { localStorage.removeItem(key); } catch {}
  }

  function todayCompact() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}${m}${day}`;
  }

  function fmtDate(compact) {
    if (!/^\d{8}$/.test(compact || '')) return todayCompact();
    return `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
  }

  function defaultCaregiverLang(uiLang) {
    return uiLang === 'zh-TW' || uiLang === 'zh-CN' ? 'id' : 'zh-TW';
  }

  function freshState(uiLang) {
    return {
      schemaVersion: 1,
      date: todayCompact(),
      seq: 1,
      mask: 0,
      caregiverLang: defaultCaregiverLang(uiLang),
      slotTimes: { ...DEFAULT_TIMES },
      items: []
    };
  }

  let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
  const savedLang = storageGet(LANG_KEY);
  if (!choice) choice = matchLanguage(savedLang);
  let activeLang = choice || detectLanguage(navigator.languages, navigator.language);

  function t(key, vars) {
    const dict = messages[activeLang] || messages.en;
    let str = dict[key] !== undefined ? dict[key] : (messages.en[key] !== undefined ? messages.en[key] : key);
    if (vars) {
      for (const [k, v] of Object.entries(vars)) str = str.replaceAll('{' + k + '}', String(v));
    }
    return str;
  }

  function carePack(code) {
    return CARE_LABELS[code] || CARE_LABELS.en;
  }

  function loadState() {
    const raw = storageGet(STATE_KEY);
    if (!raw) return freshState(activeLang);
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return freshState(activeLang);
      const items = Array.isArray(parsed.items) ? parsed.items.filter(it =>
        it && typeof it.id === 'string' && Array.isArray(it.slots) && it.slots.length > 0 &&
        typeof it.dose === 'string' && typeof it.photo === 'string' && it.photo.startsWith('data:image/')
      ).slice(0, 16) : [];
      const slotTimes = { ...DEFAULT_TIMES };
      if (parsed.slotTimes && typeof parsed.slotTimes === 'object') {
        for (const s of SLOTS) {
          if (/^\d{2}:\d{2}$/.test(parsed.slotTimes[s] || '')) slotTimes[s] = parsed.slotTimes[s];
        }
      }
      const date = /^\d{8}$/.test(parsed.date || '') ? parsed.date : todayCompact();
      const mask = Number.isInteger(parsed.mask) && parsed.mask >= 0 ? parsed.mask : 0;
      const seq = Number.isInteger(parsed.seq) && parsed.seq >= 1 ? parsed.seq : 1;
      const caregiverLang = Object.hasOwn(CARE_LABELS, parsed.caregiverLang) ? parsed.caregiverLang : defaultCaregiverLang(activeLang);
      return { schemaVersion: 1, date, seq, mask, caregiverLang, slotTimes, items };
    } catch {
      return freshState(activeLang);
    }
  }

  let state = loadState();
  let filterSlot = 'all';
  let undoSnapshot = null;
  let undoTimer = null;
  let toastTimer = null;
  let rolledNewDay = false;

  if (state.date !== todayCompact()) {
    state.date = todayCompact();
    state.mask = 0;
    state.seq = 1;
    rolledNewDay = true;
  }

  function saveState() {
    const ok = storageSet(STATE_KEY, JSON.stringify(state));
    if (!ok) showToast(t('storageFull'));
    return ok;
  }

  // Global error escape hatch (defensive frontend).
  function showErrorBar() {
    const bar = el('errorBar');
    if (bar) bar.hidden = false;
  }
  window.addEventListener('error', showErrorBar);
  window.addEventListener('unhandledrejection', showErrorBar);

  // Toast helper (Top Layer via popover="manual" so <dialog> never obscures it).
  function hideToast() {
    const node = el('toast');
    if (!node) return;
    try {
      if (typeof node.hidePopover === 'function' && node.matches(':popover-open')) {
        node.hidePopover();
      }
    } catch {}
    node.hidden = true;
  }

  function showToast(msg) {
    const node = el('toast');
    if (!node) return;
    node.textContent = msg;
    node.hidden = false;
    try {
      if (typeof node.showPopover === 'function') {
        if (!node.matches(':popover-open')) node.showPopover();
      }
    } catch {}
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 2600);
  }

  function showRelayBanner(msg) {
    const banner = el('relayBanner');
    const text = el('relayBannerMsg');
    if (!banner || !text) return;
    text.textContent = msg;
    banner.hidden = false;
  }

  function hideRelayBanner() {
    const banner = el('relayBanner');
    if (banner) banner.hidden = true;
  }

  function setRelayWarnBox(warnings) {
    const box = el('relayWarnBox');
    if (!box) return;
    if (warnings && warnings.length > 0) {
      box.textContent = warnings.join('\n');
      box.hidden = false;
    } else {
      box.textContent = '';
      box.hidden = true;
    }
  }

  function setUndo(label, prevMask, prevSeq, prevItems) {
    undoSnapshot = {
      mask: prevMask,
      seq: prevSeq,
      items: prevItems ? JSON.parse(JSON.stringify(prevItems)) : null
    };
    el('undoMsg').textContent = label;
    el('undoBar').hidden = false;
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => {
      el('undoBar').hidden = true;
      undoSnapshot = null;
    }, 6000);
  }

  // Canonical flattening of (item, slot) pairs to deterministic bitmask indices.
  function buildOccurrences() {
    const list = [];
    for (const slot of SLOTS) {
      for (const item of state.items) {
        if (item.slots.includes(slot)) {
          if (list.length < MAX_BITS) list.push({ slot, item, bit: list.length });
        }
      }
    }
    return list;
  }

  function crc8(str) {
    let crc = 0;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) & 0xff;
      for (let b = 0; b < 8; b++) {
        crc = (crc & 0x80) ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
      }
    }
    return crc.toString(16).toUpperCase().padStart(2, '0');
  }

  function encodeRelayCode(overrideMask) {
    const occ = buildOccurrences();
    const mask = (overrideMask === undefined ? state.mask : overrideMask) & ((1 << Math.min(occ.length, MAX_BITS)) - 1);
    const body = `PR1:${state.date}:${occ.length}:${state.seq}:${mask.toString(16).toUpperCase()}`;
    return `${body}:${crc8(body)}`;
  }

  function parseRelayCode(raw) {
    if (typeof raw !== 'string') return null;
    const clean = raw.trim().toUpperCase();
    const m = /^(PR1:(\d{8}):(\d{1,2}):(\d{1,6}):([0-9A-F]{1,8})):([0-9A-F]{2})$/.exec(clean);
    if (!m) return null;
    const [, body, date, countStr, seqStr, hexMask, check] = m;
    if (crc8(body) !== check) return null;
    const count = Number(countStr);
    const seq = Number(seqStr);
    const mask = parseInt(hexMask, 16);
    if (!Number.isInteger(count) || count < 0 || count > MAX_BITS || !Number.isInteger(seq) || seq < 0 || !Number.isFinite(mask) || mask < 0) return null;
    return { date, count, seq, mask, raw: clean };
  }

  // Render inline **bold** safely using DOM nodes (R034).
  function renderRichText(node, text) {
    node.textContent = '';
    const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
    for (const part of parts) {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(2, -2);
        node.appendChild(strong);
      } else if (part) {
        node.appendChild(document.createTextNode(part));
      }
    }
  }

  // Language & UI translation setup.
  const languageSel = el('language');
  languageSel.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) languageSel.add(new Option(text.name, code));

  const careSel = el('caregiverLang');
  for (const [code, pack] of Object.entries(CARE_LABELS)) {
    careSel.add(new Option(pack.label, code));
  }

  function translate() {
    activeLang = choice || detectLanguage(navigator.languages, navigator.language);
    const dict = messages[activeLang];
    document.documentElement.lang = activeLang;
    document.documentElement.dir = activeLang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('appName');
    languageSel.options[0].textContent = dict.auto;
    languageSel.value = choice || 'auto';
    careSel.value = state.caregiverLang;

    for (const id of ['language', 'help', 'close']) {
      const node = el(id);
      if (node) node.setAttribute('aria-label', dict[id]);
    }
    el('editorClose').setAttribute('aria-label', dict.close);
    el('cardClose').setAttribute('aria-label', dict.close);
    el('icsClose').setAttribute('aria-label', dict.close);
    el('relayClose').setAttribute('aria-label', dict.close);
    el('relayBannerClose').setAttribute('aria-label', dict.close);
    el('moreAppsLink').setAttribute('aria-label', t('otherAppsAria'));
    el('doseInput').placeholder = t('dosePlaceholder');
    el('noteInput').placeholder = t('notePlaceholder');
    el('relayPasteInput').placeholder = t('relayCodePlaceholder');

    for (const btn of document.querySelectorAll('[data-preset-key]')) {
      const label = t(btn.dataset.presetKey);
      btn.textContent = label;
      btn.dataset.preset = label;
    }

    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (['helpFlow', 'helpPrivacy', 'helpSafety'].includes(key)) {
        renderRichText(node, t(key));
      } else {
        node.textContent = t(key);
      }
    }
    // Re-apply bilingual option text in selects cleanly
    el('mealSelect').options[0].textContent = t('mealAfter');
    el('mealSelect').options[1].textContent = t('mealBefore');
    el('mealSelect').options[2].textContent = t('mealAny');
    el('typeSelect').options[0].textContent = t('typePill');
    el('typeSelect').options[1].textContent = t('typeCapsule');
    el('typeSelect').options[2].textContent = t('typeSyringe');
    el('typeSelect').options[3].textContent = t('typeLiquid');
    el('typeSelect').options[4].textContent = t('typeTopical');
    el('importModeSelect').options[0].textContent = t('modeMerge');
    el('importModeSelect').options[1].textContent = t('modeReplace');

    el('version').textContent = RELEASE;
    if (el('activeVersion')) el('activeVersion').textContent = RELEASE;
    renderBoard();
    if (el('relayDialog').open) updateRelayDisplay();
  }

  languageSel.onchange = () => {
    choice = matchLanguage(languageSel.value);
    if (choice) storageSet(LANG_KEY, choice);
    else storageRemove(LANG_KEY);
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };
  window.addEventListener('languagechange', () => { if (!choice) translate(); });

  careSel.onchange = () => {
    state.caregiverLang = careSel.value;
    saveState();
    renderBoard();
    if (el('cardDialog').open) renderSopCard();
  };

  // Sample realistic macro medication image generator (100% local, zero camera needed).
  function makeSamplePhoto(kind) {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 240;
    const ctx = c.getContext('2d');

    // Warm tabletop gradient backdrop
    const bg = ctx.createRadialGradient(160, 110, 20, 160, 120, 210);
    if (kind === 'syringe') {
      bg.addColorStop(0, '#eef5f3');
      bg.addColorStop(1, '#cad9d4');
    } else if (kind === 'capsule') {
      bg.addColorStop(0, '#f5efe6');
      bg.addColorStop(1, '#ddd2c0');
    } else if (kind === 'liquid') {
      bg.addColorStop(0, '#f3f1eb');
      bg.addColorStop(1, '#d3cfc4');
    } else {
      bg.addColorStop(0, '#eef1f6');
      bg.addColorStop(1, '#cdd5e2');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 320, 240);

    // Subtle tabletop grid lines to imply real macro mat
    ctx.strokeStyle = 'rgba(0,0,0,0.05)';
    ctx.lineWidth = 1;
    for (let x = 20; x < 320; x += 28) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 240); ctx.stroke();
    }
    for (let y = 20; y < 240; y += 28) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(320, y); ctx.stroke();
    }

    if (kind === 'pill') {
      // Soft shadow
      ctx.fillStyle = 'rgba(20,30,40,0.20)';
      ctx.beginPath(); ctx.ellipse(164, 134, 64, 52, 0, 0, Math.PI * 2); ctx.fill();
      // White scored tablet
      const grad = ctx.createRadialGradient(142, 96, 10, 160, 120, 66);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.75, '#f2f4f7');
      grad.addColorStop(1, '#cfd6df');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(160, 120, 62, 50, -0.06, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#b4beca';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Score line
      ctx.strokeStyle = '#cbd2db';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(106, 114); ctx.lineTo(214, 126); ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(106, 118); ctx.lineTo(214, 130); ctx.stroke();
      // Subtle stamp
      ctx.fillStyle = '#9aa5b1';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('A 10', 160, 102);
    } else if (kind === 'capsule') {
      ctx.save();
      ctx.translate(160, 120);
      ctx.rotate(-0.42);
      ctx.fillStyle = 'rgba(40,24,10,0.22)';
      ctx.beginPath(); ctx.roundRect(-84, -26, 174, 68, 34); ctx.fill();
      // Cream half
      const g1 = ctx.createLinearGradient(0, -34, 0, 34);
      g1.addColorStop(0, '#fffdf5'); g1.addColorStop(0.5, '#f1e7d0'); g1.addColorStop(1, '#cbb996');
      ctx.fillStyle = g1;
      ctx.beginPath(); ctx.roundRect(-88, -34, 96, 68, [34, 0, 0, 34]); ctx.fill();
      // Terracotta half
      const g2 = ctx.createLinearGradient(0, -34, 0, 34);
      g2.addColorStop(0, '#e67d57'); g2.addColorStop(0.45, '#b84321'); g2.addColorStop(1, '#7c2410');
      ctx.fillStyle = g2;
      ctx.beginPath(); ctx.roundRect(-2, -34, 90, 68, [0, 34, 34, 0]); ctx.fill();
      // Gloss highlight
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.beginPath(); ctx.roundRect(-72, -23, 144, 12, 6); ctx.fill();
      ctx.restore();
    } else if (kind === 'syringe') {
      // Horizontal oral syringe with red 3.5 mL marker
      ctx.fillStyle = 'rgba(15,35,30,0.16)';
      ctx.beginPath(); ctx.roundRect(24, 118, 272, 46, 10); ctx.fill();
      // Plunger rod
      ctx.fillStyle = '#dce3e0';
      ctx.fillRect(18, 124, 176, 18);
      ctx.fillStyle = '#9aa8a3';
      ctx.fillRect(14, 102, 12, 62);
      // Syringe liquid inside barrel
      const barrelX = 64, barrelY = 104, barrelW = 200, barrelH = 56;
      const liqEnd = 204; // 3.5 mL mark
      ctx.fillStyle = '#f59e0b66';
      ctx.fillRect(barrelX + 8, barrelY + 6, liqEnd - barrelX - 8, barrelH - 12);
      // Rubber stopper
      ctx.fillStyle = '#2d3b36';
      ctx.fillRect(liqEnd - 4, barrelY + 5, 16, barrelH - 10);
      // Clear barrel outline
      ctx.strokeStyle = '#4f635d';
      ctx.lineWidth = 3;
      ctx.strokeRect(barrelX, barrelY, barrelW, barrelH);
      // Nozzle
      ctx.fillStyle = '#e5ece9';
      ctx.fillRect(barrelX + barrelW, barrelY + 18, 34, 20);
      ctx.strokeRect(barrelX + barrelW, barrelY + 18, 34, 20);
      // Tick marks (0 to 5 mL)
      ctx.fillStyle = '#1f2b26';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (let i = 0; i <= 5; i++) {
        const tx = barrelX + 18 + i * 33;
        ctx.strokeStyle = '#1f2b26';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(tx, barrelY + 4); ctx.lineTo(tx, barrelY + 20); ctx.stroke();
        ctx.fillText(String(i), tx, barrelY + 37);
      }
      // Red highlight arrow at 3.5 mL
      const rx = barrelX + 18 + 3.5 * 33;
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(rx, barrelY - 26); ctx.lineTo(rx, barrelY + barrelH + 14); ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText('3.5 mL', rx, barrelY - 34);
    } else {
      // Blue oval bedtime pill with soft rim
      ctx.fillStyle = 'rgba(20,30,60,0.22)';
      ctx.beginPath(); ctx.ellipse(164, 134, 72, 42, 0.14, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createRadialGradient(140, 102, 10, 160, 120, 76);
      g.addColorStop(0, '#93c5fd'); g.addColorStop(0.55, '#2563eb'); g.addColorStop(1, '#1e3a8a');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(160, 120, 70, 40, 0.14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.beginPath(); ctx.ellipse(142, 104, 34, 11, 0.14, 0, Math.PI * 2); ctx.fill();
    }

    // Small ruler scale bar in corner (implies macro size reference)
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fillRect(14, 206, 82, 22);
    ctx.strokeStyle = '#1f2b26';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(22, 220); ctx.lineTo(88, 220); ctx.moveTo(22, 214); ctx.lineTo(22, 220); ctx.moveTo(88, 214); ctx.lineTo(88, 220); ctx.stroke();
    ctx.fillStyle = '#1f2b26';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MACRO', 55, 216);

    return c.toDataURL('image/jpeg', 0.86);
  }

  function loadDemoData() {
    const isZh = activeLang === 'zh-TW' || activeLang === 'zh-CN';
    const prevMask = state.mask;
    const prevSeq = state.seq;
    const prevItems = state.items;
    state.items = [
      {
        id: 'demo-1',
        slots: ['morning', 'evening'],
        meal: 'after',
        type: 'pill',
        dose: isZh ? '1 顆（白色圓片）' : '1 white tablet',
        note: isZh ? '配溫開水' : 'With warm water',
        photo: makeSamplePhoto('pill')
      },
      {
        id: 'demo-2',
        slots: ['morning'],
        meal: 'before',
        type: 'capsule',
        dose: isZh ? '1 顆（橘白膠囊）' : '1 capsule',
        note: isZh ? '飯前 30 分鐘' : '30 min before meal',
        photo: makeSamplePhoto('capsule')
      },
      {
        id: 'demo-3',
        slots: ['noon'],
        meal: 'after',
        type: 'syringe',
        dose: '3.5 mL',
        note: isZh ? '對齊紅線・慢餵' : 'Align red line · slow',
        photo: makeSamplePhoto('syringe')
      },
      {
        id: 'demo-4',
        slots: ['bedtime'],
        meal: 'any',
        type: 'pill',
        dose: isZh ? '半顆／1 顆（藍色）' : '1 blue oval tablet',
        note: isZh ? '睡前服用' : 'Before sleep',
        photo: makeSamplePhoto('liquid')
      }
    ];
    state.mask = 1; // Check off first morning item so progress & relay QR look immediately alive!
    state.seq = 2;
    saveState();
    setUndo(t('demoLoaded'), prevMask, prevSeq, prevItems);
    renderBoard();
    showToast(t('demoLoaded'));
  }

  // Render checklist board grouped by time slot.
  function renderBoard() {
    el('todayDate').textContent = fmtDate(state.date);
    const occ = buildOccurrences();
    const total = occ.length;
    let done = 0;
    for (const o of occ) {
      if ((state.mask >> o.bit) & 1) done++;
    }
    el('progressText').textContent = `${done} / ${total} ${t('progressLabel')}`;
    el('progressFill').style.width = total ? `${Math.round((done / total) * 100)}%` : '0%';

    // Update slot tabs active class
    for (const btn of document.querySelectorAll('.slot-tab')) {
      btn.classList.toggle('active', btn.dataset.slot === filterSlot);
    }

    const board = el('board');
    board.replaceChildren();
    const empty = el('emptyState');
    const hasItems = state.items.length > 0;
    el('statusStrip').hidden = !hasItems;
    el('slotTabs').hidden = !hasItems;
    el('actionBar').hidden = !hasItems;
    if (!hasItems) {
      empty.hidden = false;
      board.hidden = true;
      return;
    }
    empty.hidden = true;
    board.hidden = false;

    const p1 = carePack(activeLang);
    const p2 = carePack(state.caregiverLang);
    const showDual = state.caregiverLang !== activeLang;

    for (const slot of SLOTS) {
      if (filterSlot !== 'all' && filterSlot !== slot) continue;
      const entries = occ.filter(o => o.slot === slot);
      if (entries.length === 0) continue;

      const sec = document.createElement('section');
      sec.className = 'slot-section';

      const head = document.createElement('div');
      head.className = 'slot-header ' + slot;
      const titleSpan = document.createElement('span');
      const mainLabel = p1[slot] || t('slot' + slot[0].toUpperCase() + slot.slice(1));
      titleSpan.appendChild(makeSlotSvg(slot));
      titleSpan.appendChild(document.createTextNode(mainLabel + (showDual ? ` / ${p2[slot]}` : '')));
      const meta = document.createElement('small');
      const slotDone = entries.filter(o => (state.mask >> o.bit) & 1).length;
      meta.textContent = `${state.slotTimes[slot]} · ${slotDone}/${entries.length}`;
      head.append(titleSpan, meta);
      sec.appendChild(head);

      const list = document.createElement('div');
      list.className = 'dose-list';

      for (const o of entries) {
        const checked = Boolean((state.mask >> o.bit) & 1);
        const card = document.createElement('article');
        card.className = 'dose-card' + (checked ? ' is-given' : '');

        const img = document.createElement('img');
        img.className = 'dose-thumb';
        img.setAttribute('src', o.item.photo);
        img.alt = o.item.dose;
        img.onclick = () => openEditor(o.item.id);

        const body = document.createElement('div');
        body.className = 'dose-meta';
        const dTitle = document.createElement('div');
        dTitle.className = 'dose-title';
        dTitle.textContent = o.item.dose;

        const dSub = document.createElement('div');
        dSub.className = 'dose-sub';
        const mealTxt = p1[o.item.meal] + (showDual ? `/${p2[o.item.meal]}` : '');
        const typeTxt = p1[o.item.type] + (showDual ? `/${p2[o.item.type]}` : '');
        dSub.textContent = `${typeTxt} · ${mealTxt}`;
        body.append(dTitle, dSub);

        if (o.item.note) {
          const noteEl = document.createElement('span');
          noteEl.className = 'dose-note';
          noteEl.textContent = o.item.note;
          body.appendChild(noteEl);
        }

        const acts = document.createElement('div');
        acts.className = 'dose-actions';
        const chk = document.createElement('button');
        chk.type = 'button';
        chk.className = 'check-btn' + (checked ? ' checked' : '');
        chk.setAttribute('aria-pressed', String(checked));
        chk.textContent = checked ? `✓ ${t('given')}` : `○ ${t('markGiven')}`;
        chk.onclick = () => toggleBit(o.bit, o.item.dose, checked);

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'edit-mini-btn';
        editBtn.textContent = t('editItem');
        editBtn.onclick = () => openEditor(o.item.id);

        acts.append(chk, editBtn);
        card.append(img, body, acts);
        list.appendChild(card);
      }

      sec.appendChild(list);
      board.appendChild(sec);
    }
  }

  function toggleBit(bit, label, wasChecked) {
    const prevMask = state.mask;
    const prevSeq = state.seq;
    if (wasChecked) state.mask = state.mask & ~(1 << bit);
    else state.mask = state.mask | (1 << bit);
    state.seq = (state.seq + 1) & 0xffff;
    saveState();
    setUndo(`${wasChecked ? t('markGiven') : t('given')}: ${label}`, prevMask, prevSeq, null);
    renderBoard();
  }

  // Camera streams management.
  let editorStream = null;
  let scanStream = null;
  let scanTimer = null;

  function stopStream(stream) {
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
  }
  function stopEditorCam() {
    stopStream(editorStream);
    editorStream = null;
    el('camWrap').hidden = true;
  }
  function stopScanCam() {
    clearInterval(scanTimer);
    scanTimer = null;
    stopStream(scanStream);
    scanStream = null;
    el('scanWrap').hidden = true;
  }

  // Editor state (privacy crop + irreversible blur mask).
  let editingId = null;
  let sourceImage = null;
  let redactMode = false;
  let syringeGuide = false;
  let blurStrokes = []; // normalized [0..1] circles on cropCanvas
  let painting = false;
  let editorSlots = new Set(['morning']);

  function setSlotChipUI() {
    for (const btn of document.querySelectorAll('[data-edit-slot]')) {
      btn.setAttribute('aria-pressed', String(editorSlots.has(btn.dataset.editSlot)));
    }
  }

  function loadImageFromDataUrl(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.setAttribute('src', dataUrl);
    });
  }

  function drawCropCanvas() {
    const canvas = el('cropCanvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#e7e4db';
    ctx.fillRect(0, 0, w, h);
    if (!sourceImage) return;

    const zoom = Number(el('zoomRange').value) / 100;
    const panX = Number(el('panXRange').value) / 100;
    const panY = Number(el('panYRange').value) / 100;

    // Cover-fit source image scaled by zoom, defaulting to 1.42x so outer PII borders vanish.
    const iw = sourceImage.naturalWidth || sourceImage.width;
    const ih = sourceImage.naturalHeight || sourceImage.height;
    const baseScale = Math.max(w / iw, h / ih);
    const scale = baseScale * zoom;
    const dw = iw * scale;
    const dh = ih * scale;
    const maxShiftX = Math.max(0, (dw - w) / 2);
    const maxShiftY = Math.max(0, (dh - h) / 2);
    const dx = (w - dw) / 2 - panX * maxShiftX * 2;
    const dy = (h - dh) / 2 - panY * maxShiftY * 2;
    ctx.drawImage(sourceImage, dx, dy, dw, dh);

    // Apply irreversible mosaic blur blocks where user painted.
    for (const s of blurStrokes) {
      const cx = Math.round(s.x * w);
      const cy = Math.round(s.y * h);
      const r = Math.round(s.r * w);
      const bx0 = Math.max(0, cx - r);
      const by0 = Math.max(0, cy - r);
      const bw = Math.min(w, cx + r) - bx0;
      const bh = Math.min(h, cy + r) - by0;
      const step = 8;
      for (let py = by0; py < by0 + bh; py += step) {
        for (let px = bx0; px < bx0 + bw; px += step) {
          const sample = ctx.getImageData(Math.min(w - 1, px), Math.min(h - 1, py), 1, 1).data;
          ctx.fillStyle = `rgb(${Math.round(sample[0] * 0.72)},${Math.round(sample[1] * 0.72)},${Math.round(sample[2] * 0.72)})`;
          ctx.fillRect(px, py, step, step);
        }
      }
    }

    if (syringeGuide) {
      ctx.save();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
      ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
      ctx.stroke();
      ctx.restore();
    }
  }

  function applyAutoEdgeMask() {
    // Mask outer top/bottom strip where prescription bag names or barcodes often sit.
    const band = [];
    for (let x = 0.05; x <= 0.96; x += 0.1) {
      band.push({ x, y: 0.06, r: 0.08 });
      band.push({ x, y: 0.94, r: 0.08 });
    }
    blurStrokes.push(...band);
    drawCropCanvas();
  }

  async function setEditorPhoto(dataUrl, resetZoom) {
    try {
      sourceImage = await loadImageFromDataUrl(dataUrl);
      blurStrokes = [];
      if (resetZoom) {
        el('zoomRange').value = '142';
        el('panXRange').value = '0';
        el('panYRange').value = '0';
      }
      el('cropWrap').hidden = false;
      drawCropCanvas();
    } catch {
      showToast(t('needPhoto'));
    }
  }

  function openEditor(itemId) {
    stopEditorCam();
    editingId = itemId || null;
    sourceImage = null;
    blurStrokes = [];
    redactMode = false;
    el('redactToggleBtn').setAttribute('aria-pressed', 'false');
    el('cropCanvas').classList.remove('is-redacting', 'is-dragging');
    if (editingId) {
      const it = state.items.find(x => x.id === editingId);
      if (!it) return;
      el('editorTitle').textContent = t('editItem');
      editorSlots = new Set(it.slots);
      el('mealSelect').value = it.meal;
      el('typeSelect').value = it.type;
      el('doseInput').value = it.dose;
      el('noteInput').value = it.note || '';
      syringeGuide = it.type === 'syringe';
      el('syringeGuideBtn').setAttribute('aria-pressed', String(syringeGuide));
      el('deleteItemBtn').hidden = false;
      setEditorPhoto(it.photo, false);
      el('zoomRange').value = '100';
      el('panXRange').value = '0';
      el('panYRange').value = '0';
    } else {
      el('editorTitle').textContent = t('addItem');
      editorSlots = new Set([filterSlot === 'all' ? 'morning' : filterSlot]);
      el('mealSelect').value = 'after';
      el('typeSelect').value = 'pill';
      el('doseInput').value = t('presetOneTab');
      el('noteInput').value = '';
      syringeGuide = false;
      el('syringeGuideBtn').setAttribute('aria-pressed', 'false');
      el('cropWrap').hidden = true;
      el('deleteItemBtn').hidden = true;
    }
    setSlotChipUI();
    el('editorDialog').showModal();
  }

  // Paint blur strokes (when redact brush is on) or drag directly to pan crop framing.
  const cropCanvas = el('cropCanvas');
  let draggingCrop = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragBasePanX = 0;
  let dragBasePanY = 0;

  function paintAt(ev) {
    if (!redactMode || !sourceImage) return;
    const rect = cropCanvas.getBoundingClientRect();
    const x = (ev.clientX - rect.left) / rect.width;
    const y = (ev.clientY - rect.top) / rect.height;
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) {
      blurStrokes.push({ x, y, r: 0.08 });
      drawCropCanvas();
    }
  }
  cropCanvas.addEventListener('pointerdown', ev => {
    if (!sourceImage) return;
    if (redactMode) {
      painting = true;
      paintAt(ev);
    } else {
      draggingCrop = true;
      dragStartX = ev.clientX;
      dragStartY = ev.clientY;
      dragBasePanX = Number(el('panXRange').value);
      dragBasePanY = Number(el('panYRange').value);
      cropCanvas.classList.add('is-dragging');
      try { cropCanvas.setPointerCapture(ev.pointerId); } catch {}
    }
  });
  cropCanvas.addEventListener('pointermove', ev => {
    if (painting) {
      paintAt(ev);
    } else if (draggingCrop && sourceImage) {
      const rect = cropCanvas.getBoundingClientRect();
      const dx = ev.clientX - dragStartX;
      const dy = ev.clientY - dragStartY;
      const nextX = Math.max(-50, Math.min(50, Math.round(dragBasePanX - (dx / Math.max(1, rect.width)) * 100)));
      const nextY = Math.max(-50, Math.min(50, Math.round(dragBasePanY - (dy / Math.max(1, rect.height)) * 100)));
      el('panXRange').value = String(nextX);
      el('panYRange').value = String(nextY);
      drawCropCanvas();
    }
  });
  function stopCropPointer() {
    painting = false;
    draggingCrop = false;
    cropCanvas.classList.remove('is-dragging');
  }
  window.addEventListener('pointerup', stopCropPointer);
  window.addEventListener('pointercancel', stopCropPointer);

  el('camStartBtn').onclick = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast(t('camUnavailable'));
      return;
    }
    try {
      editorStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false
      });
      el('camVideo').srcObject = editorStream;
      el('camWrap').hidden = false;
    } catch {
      showToast(t('camUnavailable'));
    }
  };
  el('camStopBtn').onclick = stopEditorCam;
  el('snapBtn').onclick = () => {
    const v = el('camVideo');
    if (!v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    const dataUrl = c.toDataURL('image/jpeg', 0.9);
    stopEditorCam();
    setEditorPhoto(dataUrl, true);
  };

  el('photoFile').onchange = ev => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      stopEditorCam();
      setEditorPhoto(String(reader.result), true);
    };
    reader.readAsDataURL(file);
    ev.target.value = '';
  };

  el('samplePhotoBtn').onclick = () => {
    stopEditorCam();
    const kind = el('typeSelect').value === 'syringe' ? 'syringe'
      : el('typeSelect').value === 'capsule' ? 'capsule'
      : el('typeSelect').value === 'liquid' ? 'liquid' : 'pill';
    setEditorPhoto(makeSamplePhoto(kind), false);
    el('zoomRange').value = '100';
    drawCropCanvas();
  };

  el('zoomRange').oninput = drawCropCanvas;
  el('panXRange').oninput = drawCropCanvas;
  el('panYRange').oninput = drawCropCanvas;
  el('redactToggleBtn').onclick = () => {
    redactMode = !redactMode;
    el('redactToggleBtn').setAttribute('aria-pressed', String(redactMode));
    el('cropCanvas').classList.toggle('is-redacting', redactMode);
  };
  el('autoMaskEdgeBtn').onclick = applyAutoEdgeMask;
  el('clearMaskBtn').onclick = () => { blurStrokes = []; drawCropCanvas(); };
  el('syringeGuideBtn').onclick = () => {
    syringeGuide = !syringeGuide;
    el('syringeGuideBtn').setAttribute('aria-pressed', String(syringeGuide));
    drawCropCanvas();
  };

  el('typeSelect').onchange = () => {
    if (el('typeSelect').value === 'syringe') {
      syringeGuide = true;
      el('syringeGuideBtn').setAttribute('aria-pressed', 'true');
      drawCropCanvas();
    }
  };

  for (const btn of document.querySelectorAll('[data-edit-slot]')) {
    btn.onclick = () => {
      const s = btn.dataset.editSlot;
      if (editorSlots.has(s)) editorSlots.delete(s);
      else editorSlots.add(s);
      setSlotChipUI();
    };
  }
  for (const btn of document.querySelectorAll('[data-preset]')) {
    btn.onclick = () => { el('doseInput').value = btn.dataset.preset; };
  }

  el('editorCancelBtn').onclick = () => { stopEditorCam(); el('editorDialog').close(); };
  el('editorDialog').addEventListener('close', () => { stopEditorCam(); sourceImage = null; });

  el('saveItemBtn').onclick = () => {
    if (editorSlots.size === 0) return showToast(t('needSlot'));
    if (!sourceImage) return showToast(t('needPhoto'));
    // Burn crop + blur irreversibly without syringe crosshair overlay!
    const prevGuide = syringeGuide;
    syringeGuide = false;
    drawCropCanvas();
    const cropped = el('cropCanvas').toDataURL('image/jpeg', 0.78);
    syringeGuide = prevGuide;
    const dose = el('doseInput').value.trim() || t('presetOneTab');
    const note = el('noteInput').value.trim();
    const item = {
      id: editingId || ('d-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6)),
      slots: SLOTS.filter(s => editorSlots.has(s)),
      meal: el('mealSelect').value,
      type: el('typeSelect').value,
      dose,
      note,
      photo: cropped
    };
    if (editingId) {
      const idx = state.items.findIndex(x => x.id === editingId);
      if (idx >= 0) state.items[idx] = item;
    } else {
      state.items.push(item);
    }
    state.seq = (state.seq + 1) & 0xffff;
    sourceImage = null; // discard full-res original immediately!
    saveState();
    el('editorDialog').close();
    renderBoard();
    showToast(t('itemSaved'));
  };

  el('deleteItemBtn').onclick = () => {
    if (!editingId) return;
    const prevMask = state.mask;
    const prevSeq = state.seq;
    const prevItems = state.items;
    state.items = state.items.filter(x => x.id !== editingId);
    state.seq = (state.seq + 1) & 0xffff;
    saveState();
    setUndo(t('itemDeleted'), prevMask, prevSeq, prevItems);
    el('editorDialog').close();
    renderBoard();
    showToast(t('itemDeleted'));
  };

  // Draw QR matrix onto any canvas with crisp white quiet zone.
  function drawQrToCanvas(canvas, text, targetSize) {
    const mat = QrEncode(text, { ecc: 'quartile', border: 3 });
    const modules = mat.length;
    const scale = Math.max(2, Math.floor((targetSize || 280) / modules));
    const side = modules * scale;
    canvas.width = side;
    canvas.height = side;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, side, side);
    ctx.fillStyle = '#111816';
    for (let y = 0; y < modules; y++) {
      for (let x = 0; x < modules; x++) {
        if (mat[y][x]) ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
    return mat;
  }

  // Build High-Contrast Bilingual Care SOP Card PNG (1080px wide).
  async function renderSopCard() {
    const canvas = el('sopCanvas');
    const W = 1080;
    const occ = buildOccurrences();
    const p1 = carePack(activeLang);
    const p2 = carePack(state.caregiverLang);
    const showDual = state.caregiverLang !== activeLang;

    const groups = SLOTS.map(slot => ({
      slot,
      items: occ.filter(o => o.slot === slot)
    })).filter(g => g.items.length > 0);

    // Preload cropped photos
    const imgMap = new Map();
    for (const item of state.items) {
      try { imgMap.set(item.id, await loadImageFromDataUrl(item.photo)); } catch {}
    }

    const headerH = 178;
    const warnH = 82;
    const footerH = 310;
    let bodyH = 24;
    for (const g of groups) {
      bodyH += 68 + g.items.length * 144 + 22;
    }
    if (!groups.length) bodyH = 180;
    const H = headerH + warnH + bodyH + footerH;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#f6f4ee';
    ctx.fillRect(0, 0, W, H);

    // Header band
    ctx.fillStyle = '#1f5c4b';
    ctx.fillRect(0, 0, W, headerH);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px system-ui, "Noto Sans TC", sans-serif';
    ctx.fillText(t('appName'), 48, 82);
    ctx.font = '600 28px system-ui, "Noto Sans TC", sans-serif';
    ctx.fillStyle = '#d1fae5';
    ctx.fillText(`${fmtDate(state.date)}  ·  ${p1.label}${showDual ? ' / ' + p2.label : ''}`, 48, 134);
    // Completion badge on right
    const doneCount = occ.filter(o => (state.mask >> o.bit) & 1).length;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.roundRect(W - 258, 48, 210, 82, 18); ctx.fill();
    ctx.fillStyle = '#1f5c4b';
    ctx.font = 'bold 42px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${doneCount} / ${occ.length}`, W - 153, 104);
    ctx.textAlign = 'left';

    // High-contrast safety warning bar (vector triangle icon, no OS emoji)
    ctx.fillStyle = '#fef2f2';
    ctx.fillRect(0, headerH, W, warnH);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, headerH + warnH); ctx.lineTo(W, headerH + warnH); ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(62, headerH + 22);
    ctx.lineTo(80, headerH + 56);
    ctx.lineTo(44, headerH + 56);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', 62, headerH + 51);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#991b1b';
    ctx.font = 'bold 30px system-ui, "Noto Sans TC", sans-serif';
    ctx.fillText(`${p1.warn}${showDual ? '  |  ' + p2.warn : ''}`, 94, headerH + 52);

    let y = headerH + warnH + 24;
    for (const g of groups) {
      const col = SLOT_COLOR[g.slot];
      // Slot band
      ctx.fillStyle = col.bg;
      ctx.beginPath(); ctx.roundRect(36, y, W - 72, 62, 14); ctx.fill();
      ctx.fillStyle = col.band;
      ctx.beginPath(); ctx.roundRect(36, y, 16, 62, [14, 0, 0, 14]); ctx.fill();
      ctx.fillStyle = col.fg;
      ctx.beginPath(); ctx.arc(82, y + 31, 9, 0, Math.PI * 2); ctx.fill();
      ctx.font = 'bold 34px system-ui, "Noto Sans TC", sans-serif';
      const sLabel = `${p1[g.slot]}${showDual ? ' / ' + p2[g.slot] : ''}`;
      ctx.fillText(sLabel, 106, y + 43);
      ctx.textAlign = 'right';
      ctx.font = 'bold 30px system-ui, sans-serif';
      ctx.fillText(state.slotTimes[g.slot], W - 64, y + 42);
      ctx.textAlign = 'left';
      y += 72;

      for (const o of g.items) {
        const checked = Boolean((state.mask >> o.bit) & 1);
        ctx.fillStyle = checked ? '#ecfdf5' : '#ffffff';
        ctx.strokeStyle = checked ? '#1f5c4b' : '#d6d3c8';
        ctx.lineWidth = checked ? 4 : 2;
        ctx.beginPath(); ctx.roundRect(36, y, W - 72, 128, 16); ctx.fill(); ctx.stroke();

        // Macro thumbnail
        const photo = imgMap.get(o.item.id);
        ctx.save();
        ctx.beginPath(); ctx.roundRect(54, y + 12, 140, 104, 12); ctx.clip();
        if (photo) ctx.drawImage(photo, 54, y + 12, 140, 104);
        ctx.restore();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(54, y + 12, 140, 104, 12); ctx.stroke();

        // Text details
        ctx.fillStyle = '#1f2b26';
        ctx.font = 'bold 36px system-ui, "Noto Sans TC", sans-serif';
        ctx.fillText(o.item.dose, 218, y + 50);
        ctx.fillStyle = '#475569';
        ctx.font = '600 24px system-ui, "Noto Sans TC", sans-serif';
        const sub = `${p1[o.item.type]}${showDual ? '/' + p2[o.item.type] : ''} · ${p1[o.item.meal]}${showDual ? '/' + p2[o.item.meal] : ''}`;
        ctx.fillText(sub, 218, y + 84);
        if (o.item.note) {
          ctx.fillStyle = '#334155';
          ctx.font = '500 22px system-ui, "Noto Sans TC", sans-serif';
          ctx.fillText(o.item.note, 218, y + 114);
        }

        // Check status badge
        ctx.fillStyle = checked ? '#1f5c4b' : '#ffffff';
        ctx.strokeStyle = '#1f5c4b';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.roundRect(W - 228, y + 26, 170, 76, 16); ctx.fill(); ctx.stroke();
        ctx.fillStyle = checked ? '#ffffff' : '#1f5c4b';
        ctx.font = 'bold 28px system-ui, "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(checked ? `✓ ${p1.given}` : `☐ ${p1.todo}`, W - 143, y + 74);
        ctx.textAlign = 'left';

        y += 140;
      }
      y += 22;
    }

    // Footer with low-density Relay QR Code (guaranteed high contrast & wide quiet zone)
    const fy = H - footerH;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, fy, W, footerH);
    ctx.strokeStyle = '#d6d3c8';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, fy); ctx.lineTo(W, fy); ctx.stroke();

    const code = encodeRelayCode();
    ctx.fillStyle = '#1f2b26';
    ctx.font = 'bold 34px system-ui, "Noto Sans TC", sans-serif';
    ctx.fillText('Pill Relay · ' + t('relayTitle'), 48, fy + 68);
    ctx.fillStyle = '#475569';
    ctx.font = '500 25px system-ui, "Noto Sans TC", sans-serif';
    ctx.fillText(t('cardPrivacy'), 48, fy + 116);
    ctx.fillStyle = '#1f5c4b';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(code, 48, fy + 168);
    ctx.fillStyle = '#64748b';
    ctx.font = '500 22px system-ui, "Noto Sans TC", sans-serif';
    ctx.fillText('Scan or import this card in Pill Relay to sync ✓', 48, fy + 216);
    ctx.fillText('Verify against original prescription · by TaiOne', 48, fy + 256);

    // Draw low-density QR at bottom-right
    const qrCanvas = document.createElement('canvas');
    drawQrToCanvas(qrCanvas, code, 240);
    const qSize = 236;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(W - qSize - 46, fy + 36, qSize + 12, qSize + 12);
    ctx.drawImage(qrCanvas, W - qSize - 40, fy + 42, qSize, qSize);
  }

  function downloadDataUrl(url, filename) {
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function downloadTextFile(text, mime, filename) {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    downloadDataUrl(url, filename);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // RFC 5545 .ics alarm generator (zero patient PII).
  function generateIcs() {
    const occ = buildOccurrences();
    const dStr = state.date;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//TaiOne//Pill Relay//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];
    for (const slot of SLOTS) {
      const items = occ.filter(o => o.slot === slot);
      if (!items.length) continue;
      const [hh, mm] = (state.slotTimes[slot] || DEFAULT_TIMES[slot]).split(':');
      const p1 = carePack(activeLang);
      const p2 = carePack(state.caregiverLang);
      const summary = `Pill Relay · ${p1[slot]}${state.caregiverLang !== activeLang ? '/' + p2[slot] : ''} (${items.length})`;
      const desc = items.map(o => `${o.item.dose} (${p1[o.item.meal]})`).join('\\n');
      lines.push(
        'BEGIN:VEVENT',
        `UID:pill-relay-${slot}-${dStr}@taione.local`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${dStr}T${hh}${mm}00`,
        'DURATION:PT15M',
        'RRULE:FREQ=DAILY',
        `SUMMARY:${summary}`,
        `DESCRIPTION:${desc}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT5M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${summary}`,
        'END:VALARM',
        'BEGIN:VALARM',
        'TRIGGER:PT0M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${summary}`,
        'END:VALARM',
        'END:VEVENT'
      );
    }
    lines.push('END:VCALENDAR', '');
    return lines.join('\r\n');
  }

  // Share helpers (R053: main-page share button).
  function buildShareUrl() {
    const code = encodeRelayCode();
    return `${SHARE_BASE}?lang=${encodeURIComponent(activeLang)}#relay=${encodeURIComponent(code)}`;
  }

  async function copyText(text, okMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(okMsg || t('copied'));
    } catch {
      const dlg = el('copyFallbackDialog');
      const input = el('copyFallbackInput');
      if (dlg && input && typeof dlg.showModal === 'function') {
        input.value = String(text ?? '');
        if (!dlg.open) dlg.showModal();
        input.focus();
        input.select();
      }
    }
  }

  async function shareSopCard() {
    const canvas = el('sopCanvas');
    if (navigator.canShare && canvas.toBlob) {
      const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
      if (blob) {
        const file = new File([blob], `pill-relay-${state.date}.png`, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ title: t('appName'), text: t('shareMsg'), files: [file] });
            return;
          } catch {}
        }
      }
    }
    downloadDataUrl(canvas.toDataURL('image/png'), `pill-relay-${state.date}.png`);
    showToast(t('pngDownloaded'));
  }

  // Relay QR dialog & import.
  function updateRelayDisplay() {
    const code = encodeRelayCode();
    el('relayCodeText').textContent = code;
    drawQrToCanvas(el('relayQrCanvas'), code, 260);
  }

  function applyImportedCode(raw) {
    const parsed = parseRelayCode(raw);
    if (!parsed) {
      setRelayWarnBox([t('relayInvalid')]);
      showToast(t('relayInvalid'));
      return false;
    }
    const mode = el('importModeSelect').value;
    const prevMask = state.mask;
    const prevSeq = state.seq;
    const occCount = buildOccurrences().length;
    const validBits = occCount ? ((1 << occCount) - 1) : 0;

    const warnings = [];
    if (parsed.date !== state.date) {
      warnings.push(t('relayDateWarn', { date: fmtDate(parsed.date) }));
    }
    if (parsed.count !== occCount && occCount > 0) {
      warnings.push(t('relayMismatchWarn', { a: parsed.count, b: occCount }));
    }
    if (mode === 'replace') state.mask = parsed.mask & validBits;
    else state.mask = (state.mask | parsed.mask) & validBits;
    state.seq = Math.max(state.seq, parsed.seq) + 1;
    saveState();

    let checkedNow = 0;
    for (let i = 0; i < occCount; i++) if ((state.mask >> i) & 1) checkedNow++;
    setUndo(t('relaySuccess', { count: checkedNow }), prevMask, prevSeq, null);
    renderBoard();
    updateRelayDisplay();

    // Persist safety warnings in dedicated alert containers so success toast never overwrites them.
    setRelayWarnBox(warnings);
    if (warnings.length > 0) {
      showRelayBanner(warnings.join(' '));
    } else {
      hideRelayBanner();
    }
    showToast(t('relaySuccess', { count: checkedNow }));
    return true;
  }

  async function decodeQrFromImageElement(img) {
    const maxDim = 960;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const scale = Math.min(1, maxDim / Math.max(iw, ih));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(iw * scale));
    c.height = Math.max(1, Math.round(ih * scale));
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    const found = QrDecode(data);
    if (found) return found;
    // Try original size if downscaled card had crisp small QR
    if (scale < 1) {
      const c2 = document.createElement('canvas');
      c2.width = iw;
      c2.height = ih;
      const ctx2 = c2.getContext('2d');
      ctx2.drawImage(img, 0, 0);
      return QrDecode(ctx2.getImageData(0, 0, iw, ih));
    }
    return null;
  }

  // Event bindings.
  for (const btn of document.querySelectorAll('.slot-tab')) {
    btn.onclick = () => {
      filterSlot = btn.dataset.slot;
      renderBoard();
    };
  }

  el('addItemBtn').onclick = () => openEditor(null);
  el('emptyAddBtn').onclick = () => openEditor(null);
  el('loadDemoBtn').onclick = loadDemoData;

  el('exportCardBtn').onclick = async () => {
    if (!state.items.length) return showToast(t('emptyTitle'));
    await renderSopCard();
    el('cardDialog').showModal();
  };
  el('downloadPngBtn').onclick = () => {
    downloadDataUrl(el('sopCanvas').toDataURL('image/png'), `pill-relay-${state.date}.png`);
    showToast(t('pngDownloaded'));
  };
  el('shareCardBtn').onclick = shareSopCard;

  el('exportIcsBtn').onclick = () => {
    if (!state.items.length) return showToast(t('emptyTitle'));
    el('timeMorning').value = state.slotTimes.morning;
    el('timeNoon').value = state.slotTimes.noon;
    el('timeEvening').value = state.slotTimes.evening;
    el('timeBedtime').value = state.slotTimes.bedtime;
    el('icsDialog').showModal();
  };
  el('icsCancelBtn').onclick = () => el('icsDialog').close();
  el('downloadIcsBtn').onclick = () => {
    state.slotTimes.morning = el('timeMorning').value || DEFAULT_TIMES.morning;
    state.slotTimes.noon = el('timeNoon').value || DEFAULT_TIMES.noon;
    state.slotTimes.evening = el('timeEvening').value || DEFAULT_TIMES.evening;
    state.slotTimes.bedtime = el('timeBedtime').value || DEFAULT_TIMES.bedtime;
    saveState();
    downloadTextFile(generateIcs(), 'text/calendar;charset=utf-8', `pill-relay-${state.date}.ics`);
    el('icsDialog').close();
    renderBoard();
    showToast(t('icsDownloaded'));
  };

  el('relayQrBtn').onclick = () => {
    stopScanCam();
    setRelayWarnBox([]);
    updateRelayDisplay();
    el('relayPasteInput').value = '';
    el('relayDialog').showModal();
  };
  el('relayBannerClose').onclick = hideRelayBanner;
  el('relayDialog').addEventListener('close', stopScanCam);
  el('copyCodeBtn').onclick = () => copyText(encodeRelayCode(), t('copied'));
  el('copyLinkBtn').onclick = () => copyText(buildShareUrl(), t('copied'));
  el('importRelayBtn').onclick = () => {
    const val = el('relayPasteInput').value.trim();
    if (!val) return showToast(t('relayInvalid'));
    applyImportedCode(val);
  };

  el('qrImageInput').onchange = ev => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const img = await loadImageFromDataUrl(String(reader.result));
        const decoded = await decodeQrFromImageElement(img);
        if (!decoded) return showToast(t('relayNoQr'));
        el('relayPasteInput').value = decoded;
        applyImportedCode(decoded);
      } catch {
        showToast(t('relayNoQr'));
      }
    };
    reader.readAsDataURL(file);
    ev.target.value = '';
  };

  el('scanCamBtn').onclick = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return showToast(t('camUnavailable'));
    }
    try {
      scanStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      const video = el('scanVideo');
      video.srcObject = scanStream;
      el('scanWrap').hidden = false;
      const tmp = document.createElement('canvas');
      const tCtx = tmp.getContext('2d');
      scanTimer = setInterval(() => {
        if (!video.videoWidth || !video.videoHeight) return;
        const scale = Math.min(1, 560 / Math.max(video.videoWidth, video.videoHeight));
        tmp.width = Math.round(video.videoWidth * scale);
        tmp.height = Math.round(video.videoHeight * scale);
        tCtx.drawImage(video, 0, 0, tmp.width, tmp.height);
        const found = QrDecode(tCtx.getImageData(0, 0, tmp.width, tmp.height));
        if (found) {
          stopScanCam();
          el('relayPasteInput').value = found;
          applyImportedCode(found);
        }
      }, 320);
    } catch {
      showToast(t('camUnavailable'));
    }
  };
  el('scanStopBtn').onclick = stopScanCam;

  el('undoBtn').onclick = () => {
    if (!undoSnapshot) return;
    state.mask = undoSnapshot.mask;
    state.seq = undoSnapshot.seq;
    if (undoSnapshot.items) state.items = undoSnapshot.items;
    undoSnapshot = null;
    clearTimeout(undoTimer);
    el('undoBar').hidden = true;
    saveState();
    renderBoard();
  };

  el('help').onclick = () => el('helpDialog').showModal();
  let confirmClearResolve = null;
  function askClearConfirm() {
    const dlg = el('confirmDialog');
    if (!dlg || typeof dlg.showModal !== 'function') return Promise.resolve(false);
    if (confirmClearResolve) {
      const prev = confirmClearResolve;
      confirmClearResolve = null;
      prev(false);
    }
    return new Promise(resolve => {
      confirmClearResolve = resolve;
      dlg.onclose = () => {
        const done = confirmClearResolve;
        confirmClearResolve = null;
        if (done) done(dlg.returnValue === 'ok');
      };
      dlg.returnValue = 'cancel';
      dlg.showModal();
      el('confirmCancelBtn')?.focus();
    });
  }

  el('clearAllBtn').onclick = async () => {
    if (!(await askClearConfirm())) return;
    const prevMask = state.mask;
    const prevSeq = state.seq;
    const prevItems = state.items;
    storageRemove(STATE_KEY);
    state = freshState(activeLang);
    el('helpDialog').close();
    hideRelayBanner();
    setUndo(t('itemDeleted'), prevMask, prevSeq, prevItems);
    renderBoard();
    showToast(t('itemDeleted'));
  };
  el('confirmCancelBtn').onclick = () => el('confirmDialog').close('cancel');
  el('confirmOkBtn').onclick = () => el('confirmDialog').close('ok');
  el('confirmDialog').addEventListener('click', ev => {
    if (ev.target === el('confirmDialog')) el('confirmDialog').close('cancel');
  });
  el('copyFallbackDoneBtn').onclick = () => el('copyFallbackDialog').close();
  el('copyFallbackDialog').addEventListener('click', ev => {
    if (ev.target === el('copyFallbackDialog')) el('copyFallbackDialog').close();
  });
  el('errorResetBtn').onclick = () => {
    storageRemove(STATE_KEY);
    state = freshState(activeLang);
    el('errorBar').hidden = true;
    renderBoard();
  };

  // Keyboard shortcuts: Esc closes open dialog naturally; '?' opens Help when not typing.
  document.addEventListener('keydown', ev => {
    if (ev.key === '?' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!el('helpDialog').open) {
        ev.preventDefault();
        el('helpDialog').showModal();
      }
    }
  });

  // Expose minimal read-only state hook for automated tests and site.js update guard.
  window.__pillRelay = {
    getState: () => ({ ...state, occurrenceCount: buildOccurrences().length, code: encodeRelayCode() }),
    encodeRelayCode,
    parseRelayCode,
    generateIcs,
    renderSopCard,
    decodeQrFromImageElement,
    makeSamplePhoto,
    applyImportedCode
  };

  // Parse incoming #relay= hash fragment cleanly once.
  function checkHashRelay() {
    const hash = location.hash || '';
    const m = /#relay=([^&]+)/.exec(hash);
    if (!m) return;
    const raw = decodeURIComponent(m[1]);
    if (location.protocol !== 'file:') {
      history.replaceState(null, '', location.pathname + location.search);
    }
    if (state.items.length > 0) {
      applyImportedCode(raw);
    } else {
      const parsed = parseRelayCode(raw);
      if (parsed) {
        showRelayBanner(t('relayEmptyGuide', { date: fmtDate(parsed.date), count: parsed.count }));
      } else {
        showToast(t('relayInvalid'));
      }
    }
  }

  translate();
  checkHashRelay();
  if (rolledNewDay) {
    saveState();
    showToast(t('newDayNotice'));
  }
})();
