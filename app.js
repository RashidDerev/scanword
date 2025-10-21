(() => {
  const $ = sel => document.querySelector(sel);
  const widthEl = $('#width');
  const heightEl = $('#height');
  const blackEl = $('#black');
  const fileEl = $('#dictFile');
  const noDupEl = $('#noDup');
  const solveBtn = $('#solveBtn');
  const resetBtn = $('#resetBtn');
  const exampleBtn = $('#exampleBtn');
  const copyTxtBtn = $('#copyTxtBtn');
  const statusEl = $('#status');
  const timingEl = $('#timing');
  const gridWrap = $('#gridWrap');
  const gridPre = $('#gridPre');
  const outText = $('#outText');

  function setStatus(text, ok=null) {
    statusEl.innerHTML = '';
    if (!text) return;
    const span = document.createElement('span');
    span.className = 'pill ' + (ok === null ? '' : (ok ? 'ok' : 'bad'));
    span.textContent = text;
    statusEl.appendChild(span);
  }
  function formatGrid(grid) {
    return grid.map(r => r.join(' ')).join('\n');
  }
  function renderGrid(grid) {
    gridWrap.innerHTML = '';
    const tbl = document.createElement('table');
    tbl.className = 'grid';
    const H = grid.length, W = grid[0].length;
    for (let r=0; r<H; r++) {
      const tr = document.createElement('tr');
      for (let c=0; c<W; c++) {
        const td = document.createElement('td');
        const ch = grid[r][c];
        if (ch === '#') { td.className = 'black'; }
        else if (ch !== '.') { td.textContent = ch.toUpperCase(); }
        tr.appendChild(td);
      }
      tbl.appendChild(tr);
    }
    gridWrap.appendChild(tbl);
  }
  function parseBlack(str, W, H) {
    if (!str) return [];
    return str.split(';').map(s => s.trim()).filter(Boolean).map(pair => {
      const [rs, cs] = pair.split(',').map(x => parseInt(x.trim(),10));
      if (Number.isFinite(rs) && Number.isFinite(cs) && rs>=0 && rs<H && cs>=0 && cs<W) return [rs, cs];
      return null;
    }).filter(Boolean);
  }
  function buildGrid(W,H,black) {
    const grid = Array.from({length:H}, () => Array.from({length:W}, () => '.'));
    for (const [r,c] of black) grid[r][c] = '#';
    return grid;
  }
  function findSlots(grid) {
    const H = grid.length, W = grid[0].length;
    const minLen = 2;
    const slots = [];
    let idCounter = 0;
    for (let r=0; r<H; r++) {
      let c = 0;
      while (c < W) {
        while (c < W && grid[r][c] === '#') c++;
        if (c >= W) break;
        const start = c;
        while (c < W && grid[r][c] !== '#') c++;
        const end = c;
        const len = end - start;
        if (len >= minLen) {
          const cells = [];
          for (let cc=start; cc<end; cc++) cells.push({r, c:cc, i: cc-start});
          slots.push({id:idCounter++, dir:'H', r, c:start, length:len, cells});
        }
      }
    }
    for (let c=0; c<W; c++) {
      let r = 0;
      while (r < H) {
        while (r < H && grid[r][c] === '#') r++;
        if (r >= H) break;
        const start = r;
        while (r < H && grid[r][c] !== '#') r++;
        const end = r;
        const len = end - start;
        if (len >= minLen) {
          const cells = [];
          for (let rr=start; rr<end; rr++) cells.push({r:rr, c, i: rr-start});
          slots.push({id:idCounter++, dir:'V', r:start, c, length:len, cells});
        }
      }
    }
    const cell2slots = new Map();
    for (const s of slots) {
      for (const cell of s.cells) {
        const key = cell.r + ',' + cell.c;
        if (!cell2slots.has(key)) cell2slots.set(key, []);
        cell2slots.get(key).push({slotId: s.id, idx: cell.i});
      }
    }
    const neighbors = new Map();
    for (const s of slots) neighbors.set(s.id, new Set());
    for (const arr of cell2slots.values()) {
      for (let i=0;i<arr.length;i++) {
        for (let j=i+1;j<arr.length;j++) {
          neighbors.get(arr[i].slotId).add(arr[j].slotId);
          neighbors.get(arr[j].slotId).add(arr[i].slotId);
        }
      }
    }
    return {slots, neighbors};
  }
  function slotPattern(slot, grid) {
    let s = '';
    for (const cell of slot.cells) {
      const ch = grid[cell.r][cell.c];
      s += (ch === '.' ? '.' : ch);
    }
    return s;
  }
  function candidatesForPattern(byLen, len, pattern, cache) {
    const key = len + '|' + pattern;
    if (cache.has(key)) return cache.get(key);
    const list = byLen.get(len) || [];
    const patt = pattern.split('');
    const out = [];
    outer: for (const w of list) {
      for (let i=0;i<len;i++) {
        const p = patt[i];
        if (p !== '.' && w[i] !== p) continue outer;
      }
      out.push(w);
    }
    cache.set(key, out);
    return out;
  }
  function placeWord(slot, grid, word, prev) {
    for (let i=0;i<slot.length;i++) {
      const {r,c} = slot.cells[i];
      prev.push([r,c,grid[r][c]]);
      grid[r][c] = word[i];
    }
  }
  function revertLetters(grid, prev) {
    while (prev.length) {
      const [r,c,ch] = prev.pop();
      grid[r][c] = ch;
    }
  }
  function solve(grid, slotsData, byLen, avoidDup=true) {
    const {slots, neighbors} = slotsData;
    const assignment = new Map();
    const used = new Set();
    const cache = new Map();
    function selectUnassigned() {
      let best = null;
      let bestDom = null;
      for (const s of slots) {
        if (assignment.has(s.id)) continue;
        const patt = slotPattern(s, grid);
        let dom = candidatesForPattern(byLen, s.length, patt, cache);
        if (avoidDup) dom = dom.filter(w => !used.has(w));
        if (dom.length === 0) return {slot: s, domain: []};
        if (!best || dom.length < bestDom.length) {
          best = s; bestDom = dom;
          if (dom.length === 1) break;
        }
      }
      return {slot: best, domain: bestDom};
    }
    function forwardCheck(slotId) {
      for (const nbId of neighbors.get(slotId)) {
        if (assignment.has(nbId)) continue;
        const nb = slots.find(s => s.id === nbId);
        const patt = slotPattern(nb, grid);
        let dom = candidatesForPattern(byLen, nb.length, patt, cache);
        if (avoidDup) dom = dom.filter(w => !used.has(w));
        if (dom.length === 0) return false;
      }
      return true;
    }
    function backtrack() {
      if (assignment.size === slots.length) return true;
      const pick = selectUnassigned();
      const s = pick.slot, domain = pick.domain;
      if (!s || domain.length === 0) return false;
      for (const w of domain) {
        const prev = [];
        placeWord(s, grid, w, prev);
        assignment.set(s.id, w);
        if (avoidDup) used.add(w);
        const ok = forwardCheck(s.id) && backtrack();
        if (ok) return true;
        assignment.delete(s.id);
        if (avoidDup) used.delete(w);
        revertLetters(grid, prev);
      }
      return false;
    }
    return backtrack();
  }
  function groupWordsByLen(words) {
    const map = new Map();
    for (const w of words) {
      if (!map.has(w.length)) map.set(w.length, []);
      map.get(w.length).push(w);
    }
    for (const [k, arr] of map) arr.sort();
    return map;
  }
  function normalizeWords(raw) {
    const out = [];
    const re = /^[a-z]+$/;
    for (const line of raw.split(/\r?\n/)) {
      const w = line.trim().toLowerCase();
      if (w && re.test(w) && w.length >= 2) out.push(w);
    }
    return out;
  }
  async function readFileText(file) {
    if (!file) return '';
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(fr.error || new Error('read error'));
      fr.readAsText(file, 'utf-8');
    });
  }

  resetBtn.addEventListener('click', () => {
    widthEl.value = 6;
    heightEl.value = 6;
    blackEl.value = '';
    fileEl.value = '';
    gridWrap.innerHTML = '';
    gridPre.textContent = '';
    gridPre.style.display = 'none';
    outText.textContent = '';
    copyTxtBtn.disabled = true;
    setStatus('Поля сброшены');
    timingEl.textContent = '';
  });

  exampleBtn.addEventListener('click', () => {
    widthEl.value = 6;
    heightEl.value = 6;
    blackEl.value = '0,4;0,5;1,0;1,1;1,2;1,3;1,5;2,0;2,1;4,0;4,4;5,4';
    noDupEl.checked = false;
    setStatus('Заполнен пример 6×6. Загрузите words.txt и нажмите «Решить».', true);
  });

  copyTxtBtn.addEventListener('click', async () => {
    const txt = gridPre.textContent;
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      setStatus('Сетка скопирована в буфер', true);
    } catch {
      setStatus('Не удалось скопировать', false);
    }
  });

  solveBtn.addEventListener('click', async () => {
    setStatus('Чтение словаря...');
    solveBtn.disabled = true; copyTxtBtn.disabled = true;
    gridWrap.innerHTML = ''; gridPre.textContent=''; gridPre.style.display='none'; outText.textContent='';
    timingEl.textContent='';
    try {
      const W = parseInt(widthEl.value, 10);
      const H = parseInt(heightEl.value, 10);
      if (!(Number.isFinite(W) && Number.isFinite(H) && W>0 && H>0)) {
        setStatus('Укажите корректные размеры', false);
        return;
      }
      const black = parseBlack(blackEl.value, W, H);
      const file = fileEl.files?.[0];
      const fileText = await readFileText(file);
      if (!fileText) { setStatus('Загрузите words.txt', false); return; }
      const words = normalizeWords(fileText);
      if (!words.length) { setStatus('Словарь пуст или невалиден', false); return; }
      const byLen = groupWordsByLen(words);
      const grid = buildGrid(W, H, black);
      const slotsData = findSlots(grid);
      if (!slotsData.slots.length) { setStatus('Нет слотов длиной ≥2 — проверьте чёрные клетки', false); return; }
      const t0 = performance.now();
      const gridCopy = grid.map(r => r.slice());
      const ok = solve(gridCopy, slotsData, byLen, noDupEl.checked);
      const t1 = performance.now();
      timingEl.textContent = ok ? `Время: ${(t1 - t0).toFixed(1)} мс` : '';
      if (!ok) { setStatus('Решение не найдено', false); outText.textContent='No solution found for the given sizes/blackcells/dictionary.'; return; }
      setStatus('Готово!', true);
      renderGrid(gridCopy);
      gridPre.textContent = formatGrid(gridCopy);
      gridPre.style.display = 'block';
      outText.textContent = 'Solved grid:';
      copyTxtBtn.disabled = false;
    } finally {
      solveBtn.disabled = false;
    }
  });
})();