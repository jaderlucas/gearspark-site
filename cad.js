// Mini-CAD 2D Elétrico (auditor-nbr5410.html)
(() => {
  const canvas = document.getElementById('cadCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const API = 'https://proj.gearspark.com.br/api/v1';

  const HEIGHT_MAP = { baixa: 0.30, media: 1.10, alta: 2.10, quadro: 1.50 };
  const CIRC_COLORS = ['#22d3ee', '#f5b731', '#22c55e', '#a78bfa', '#fb7185', '#38bdf8', '#f97316', '#84cc16'];

  let tool = 'quadro';
  let pxPerMeter = 40;
  let offsetX = 40;
  let offsetY = 40;
  let bgImage = null;
  let bgWidthM = 12;
  let calibrating = false;
  let calPts = [];
  let panning = false;
  let panStart = { x: 0, y: 0 };
  let selectedUid = null;
  let selectedConduitIdx = -1;
  let draggingUid = null;
  let dragOrigin = null;
  let dragPushed = false;
  let linkFirstUid = null;
  let orthoEnabled = false;
  let snapEnabled = true;
  let hoverWorld = null;
  let lastAuditTrechos = [];

  const MAX_HISTORY = 30;
  let undoStack = [];
  let redoStack = [];

  let circuits = [
    { id: 'C1', descricao: 'Iluminação Geral', tipo: 'iluminacao', fases: 'F+N', tensao_v: 127, possui_dr: false, circuitos_agrupados: 2 },
    { id: 'C2', descricao: 'TUG Secas (Sala/Quartos)', tipo: 'tug', fases: 'F+N', tensao_v: 127, possui_dr: true, circuitos_agrupados: 2 },
    { id: 'C3', descricao: 'TUG Cozinha / Molhada', tipo: 'tug', fases: 'F+N', tensao_v: 127, possui_dr: true, circuitos_agrupados: 2 },
    { id: 'C4', descricao: 'Chuveiro 5500W', tipo: 'tue', fases: '2F', tensao_v: 220, possui_dr: true, circuitos_agrupados: 2 },
  ];
  let points = [];
  let conduits = [];
  let conduitFirstUid = null;

  const elPe = document.getElementById('cadPeDireito');
  const elScale = document.getElementById('cadScale');
  const elAlt = document.getElementById('ptAltura');
  const elPot = document.getElementById('ptPotencia');
  const elCirc = document.getElementById('ptCircuito');
  const elCmd = document.getElementById('ptComando');
  const elPtCmdType = document.getElementById('ptCmdType');
  const elPtCmdTypeWrap = document.getElementById('ptCmdTypeWrap');
  const elMolh = document.getElementById('ptMolhada');
  const elLbl = document.getElementById('ptLabel');
  const elHint = document.getElementById('cadHint');
  const elCoords = document.getElementById('cadCoords');
  const circListEl = document.getElementById('circList');
  const elConduitDiam = document.getElementById('conduitDiamSelect');
  const elOrthoBtn = document.getElementById('orthoBtn');
  const elSnapBtn = document.getElementById('snapBtn');
  const elUndoBtn = document.getElementById('undoBtn');
  const elRedoBtn = document.getElementById('redoBtn');
  const elInsp = document.getElementById('cadInspector');
  const elInspTitle = document.getElementById('inspTitle');
  const elInspCmd = document.getElementById('inspCmd');
  const elInspCmdWrap = document.getElementById('inspCmdWrap');
  const elInspCmdMultiWrap = document.getElementById('inspCmdMultiWrap');
  const elInspCmdType = document.getElementById('inspCmdType');
  const elInspCmdTypeWrap = document.getElementById('inspCmdTypeWrap');
  const elInspCirc = document.getElementById('inspCirc');
  const elInspCircWrap = document.getElementById('inspCircWrap');
  const elInspPot = document.getElementById('inspPot');
  const elInspPotWrap = document.getElementById('inspPotWrap');
  const elInspDiam = document.getElementById('inspDiam');
  const elInspDiamWrap = document.getElementById('inspDiamWrap');
  const elInspWarn = document.getElementById('inspWarn');

  function parseCmds(str) {
    return String(str || '').split(/[,;\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  }

  function nextFreeCmd() {
    const used = new Set();
    points.forEach((p) => parseCmds(p.comando).forEach((c) => used.add(c)));
    const alpha = 'abcdefghijklmnopqrstuvwxyz';
    for (let i = 0; i < alpha.length; i++) {
      if (!used.has(alpha[i])) return alpha[i];
    }
    return `k${used.size + 1}`;
  }

  function getExistingCommandsSummary() {
    const map = {};
    points.forEach((p) => {
      if (p.kind !== 'luz' && p.kind !== 'interruptor') return;
      parseCmds(p.comando).forEach((cmd) => {
        if (!map[cmd]) map[cmd] = { cmd, luzes: [], ints: 0, totalVa: 0 };
        if (p.kind === 'luz') {
          map[cmd].luzes.push(p.label || p.circuito_id || 'Luz');
          map[cmd].totalVa += Number(p.potencia_va || 0);
        } else {
          map[cmd].ints += 1;
        }
      });
    });
    return Object.values(map).sort((a, b) => a.cmd.localeCompare(b.cmd));
  }

  function formatCmdOptionLabel(item) {
    const luzTxt = item.luzes.length ? `${item.luzes.slice(0, 2).join(', ')} (${Math.round(item.totalVa)}VA)` : 'sem luz';
    return `[${item.cmd}] — ${luzTxt} · ${item.ints} int.`;
  }

  function syncCommandDropdowns() {
    if (!elCmd) return;
    const prev = elCmd.value;
    const list = getExistingCommandsSummary();
    const firstLabel = tool === 'luz'
      ? `➕ Novo comando (auto: ${nextFreeCmd()})`
      : (tool === 'interruptor' ? '— Ligar depois com 🔗' : '— Apenas para Luz/Interruptor');
    elCmd.innerHTML = `<option value="">${firstLabel}</option>` +
      list.map((it) => `<option value="${it.cmd}">${formatCmdOptionLabel(it)}</option>`).join('');
    elCmd.disabled = !(tool === 'luz' || tool === 'interruptor');
    if (list.some((it) => it.cmd === prev)) elCmd.value = prev;
  }

  function snapshotState() {
    return JSON.stringify({ points, conduits });
  }

  function updateUndoRedoButtons() {
    if (elUndoBtn) elUndoBtn.disabled = undoStack.length === 0;
    if (elRedoBtn) elRedoBtn.disabled = redoStack.length === 0;
  }

  function pushHistory() {
    const snap = snapshotState();
    if (undoStack.length && undoStack[undoStack.length - 1] === snap) return;
    undoStack.push(snap);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = [];
    updateUndoRedoButtons();
  }

  function restoreSnapshot(snap) {
    const parsed = JSON.parse(snap);
    points = parsed.points || [];
    conduits = parsed.conduits || [];
    selectedUid = null;
    selectedConduitIdx = -1;
    conduitFirstUid = null;
    linkFirstUid = null;
    lastAuditTrechos = [];
    if (elInsp) elInsp.hidden = true;
    syncCommandDropdowns();
    draw();
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push(snapshotState());
    if (redoStack.length > MAX_HISTORY) redoStack.shift();
    restoreSnapshot(undoStack.pop());
    updateUndoRedoButtons();
  }

  function redo() {
    if (!redoStack.length) return;
    undoStack.push(snapshotState());
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    restoreSnapshot(redoStack.pop());
    updateUndoRedoButtons();
  }

  function updateCoordsText(wx = 0, wy = 0) {
    if (!elCoords) return;
    const modes = [];
    if (orthoEnabled) modes.push('ORTHO');
    if (snapEnabled) modes.push('SNAP');
    const modeStr = modes.length ? ` · ${modes.join(' · ')}` : '';
    elCoords.textContent = `X: ${wx.toFixed(2)}m · Y: ${wy.toFixed(2)}m | Escala: ${pxPerMeter} px/m${modeStr}`;
  }

  function applySnap(wx, wy, excludeUid = null) {
    if (!snapEnabled) return { x: wx, y: wy, snappedPt: null };
    const ptRadius = Math.max(0.22, Math.min(0.45, 14 / pxPerMeter));
    let nearest = null;
    let minD = ptRadius;
    points.forEach((p) => {
      if (p.uid === excludeUid) return;
      const d = Math.hypot(p.x_m - wx, p.y_m - wy);
      if (d < minD) { minD = d; nearest = p; }
    });
    if (nearest) return { x: nearest.x_m, y: nearest.y_m, snappedPt: nearest };
    return { x: Math.round(wx * 2) / 2, y: Math.round(wy * 2) / 2, snappedPt: null };
  }

  function applyOrtho(wx, wy, refPt) {
    if (!orthoEnabled || !refPt) return { x: wx, y: wy };
    const dx = Math.abs(wx - refPt.x_m);
    const dy = Math.abs(wy - refPt.y_m);
    if (dx >= dy) return { x: wx, y: refPt.y_m };
    return { x: refPt.x_m, y: wy };
  }

  function resolveCoords(wx, wy, refPt = null, excludeUid = null) {
    const snapped = applySnap(wx, wy, excludeUid);
    const ortho = applyOrtho(snapped.x, snapped.y, refPt);
    return { x: Number(ortho.x.toFixed(2)), y: Number(ortho.y.toFixed(2)), snappedPt: snapped.snappedPt };
  }

  function findPointNear(wx, wy) {
    let best = null;
    let bestD = 0.55;
    points.forEach((p) => {
      const d = Math.hypot(p.x_m - wx, p.y_m - wy);
      if (d < bestD) { bestD = d; best = p; }
    });
    return best;
  }

  function findConduitIndexNear(wx, wy) {
    const ptsMap = Object.fromEntries(points.map((p) => [p.uid, p]));
    let bestIdx = -1;
    let bestD = 0.35;
    conduits.forEach((c, idx) => {
      const a = ptsMap[c.from_uid];
      const b = ptsMap[c.to_uid];
      if (!a || !b) return;
      const abx = b.x_m - a.x_m;
      const aby = b.y_m - a.y_m;
      const len2 = abx * abx + aby * aby || 1;
      const t = Math.max(0, Math.min(1, ((wx - a.x_m) * abx + (wy - a.y_m) * aby) / len2));
      const d = Math.hypot(wx - (a.x_m + t * abx), wy - (a.y_m + t * aby));
      if (d < bestD) { bestD = d; bestIdx = idx; }
    });
    return bestIdx;
  }

  function validateInterruptorCmdType(pt) {
    if (!elInspWarn) return;
    if (!pt || pt.kind !== 'interruptor') {
      elInspWarn.hidden = true;
      elInspWarn.textContent = '';
      return;
    }
    const cmds = parseCmds(pt.comando);
    const msgs = [];
    cmds.forEach((cmd) => {
      const ints = points.filter((p) => p.kind === 'interruptor' && parseCmds(p.comando).includes(cmd));
      const nSimples = ints.filter((p) => (p.comando_tipo || 'simples') === 'simples').length;
      const n3 = ints.filter((p) => p.comando_tipo === '3way').length;
      const n4 = ints.filter((p) => p.comando_tipo === '4way').length;
      if (n3 > 0 || n4 > 0) {
        if (nSimples > 0) {
          msgs.push(`Comando "${cmd}": não misture interruptor Simples com 3-Way/4-Way.`);
        }
        if (n3 !== 2) {
          msgs.push(`Comando "${cmd}": 3-Way requer exatamente 2 interruptores 3-Way (atual: ${n3}).`);
        }
        if (n4 > 0 && n3 < 2) {
          msgs.push(`Comando "${cmd}": 4-Way exige 2 interruptores 3-Way nas extremidades.`);
        }
      }
    });
    if (msgs.length) {
      elInspWarn.textContent = `⚠ ${msgs.join(' ')}`;
      elInspWarn.hidden = false;
    } else {
      elInspWarn.hidden = true;
      elInspWarn.textContent = '';
    }
  }

  function openInspector(pt) {
    if (!pt || !elInsp) return;
    selectedUid = pt.uid;
    selectedConduitIdx = -1;
    elInspTitle.textContent = `${pt.kind.toUpperCase()} (${pt.x_m.toFixed(1)}m, ${pt.y_m.toFixed(1)}m)`;
    if (elInspCmdWrap) elInspCmdWrap.hidden = false;
    if (elInspCircWrap) elInspCircWrap.hidden = false;
    if (elInspPotWrap) elInspPotWrap.hidden = false;
    if (elInspDiamWrap) elInspDiamWrap.hidden = true;
    if (elInspCmdTypeWrap) elInspCmdTypeWrap.hidden = pt.kind !== 'interruptor';
    const cmdSummary = getExistingCommandsSummary();
    const curCmds = parseCmds(pt.comando);
    if (elInspCmd) {
      const baseOpt = pt.kind === 'luz'
        ? `<option value="__NEW__">➕ Novo comando (${nextFreeCmd()})</option>`
        : `<option value="">— Sem comando</option>`;
      elInspCmd.innerHTML = baseOpt + cmdSummary.map((it) => `<option value="${it.cmd}">${formatCmdOptionLabel(it)}</option>`).join('');
      elInspCmd.value = curCmds[0] || '';
      elInspCmd.disabled = !(pt.kind === 'luz' || pt.kind === 'interruptor');
    }
    if (elInspCmdMultiWrap) {
      if (pt.kind === 'interruptor' && cmdSummary.length) {
        elInspCmdMultiWrap.hidden = false;
        elInspCmdMultiWrap.innerHTML = cmdSummary.map((it) => {
          const checked = curCmds.includes(it.cmd) ? 'checked' : '';
          return `<label style="display:inline-flex;align-items:center;gap:4px;font-size:0.74rem;padding:2px 7px;border-radius:6px;background:var(--bg-card);border:1px solid var(--border);cursor:pointer;"><input type="checkbox" class="insp-cmd-chk" value="${it.cmd}" ${checked} /> [${it.cmd}]</label>`;
        }).join('');
        elInspCmdMultiWrap.querySelectorAll('.insp-cmd-chk').forEach((chk) => {
          chk.addEventListener('change', () => {
            pushHistory();
            const chosen = Array.from(elInspCmdMultiWrap.querySelectorAll('.insp-cmd-chk:checked')).map((c) => c.value);
            pt.comando = chosen.join(', ');
            if (elInspCmd) elInspCmd.value = chosen[0] || '';
            validateInterruptorCmdType(pt);
            syncCommandDropdowns();
            draw();
          });
        });
      } else {
        elInspCmdMultiWrap.hidden = true;
        elInspCmdMultiWrap.innerHTML = '';
      }
    }
    if (elInspCmdType) elInspCmdType.value = pt.comando_tipo || 'simples';
    elInspCirc.innerHTML = circuits.map((c) => `<option value="${c.id}">${c.id}</option>`).join('');
    elInspCirc.value = pt.circuito_id || circuits[0]?.id || 'C1';
    elInspCirc.disabled = pt.kind === 'quadro';
    elInspPot.value = pt.potencia_va || 0;
    elInspPot.disabled = pt.kind === 'quadro' || pt.kind === 'interruptor';
    validateInterruptorCmdType(pt);
    elInsp.hidden = false;
    draw();
  }

  function openConduitInspector(idx) {
    const c = conduits[idx];
    if (!c || !elInsp) return;
    selectedUid = null;
    selectedConduitIdx = idx;
    const ptsMap = Object.fromEntries(points.map((p) => [p.uid, p]));
    const pa = ptsMap[c.from_uid];
    const pb = ptsMap[c.to_uid];
    const lblA = pa ? (pa.label || pa.kind.toUpperCase()) : c.from_uid;
    const lblB = pb ? (pb.label || pb.kind.toUpperCase()) : c.to_uid;
    elInspTitle.textContent = `ELETRODUTO (${lblA} → ${lblB})`;
    if (elInspCmdWrap) elInspCmdWrap.hidden = true;
    if (elInspCmdTypeWrap) elInspCmdTypeWrap.hidden = true;
    if (elInspCircWrap) elInspCircWrap.hidden = true;
    if (elInspPotWrap) elInspPotWrap.hidden = true;
    if (elInspDiamWrap) elInspDiamWrap.hidden = false;
    if (elInspWarn) elInspWarn.hidden = true;
    if (elInspDiam) elInspDiam.value = String(c.diametro_mm || 20);
    elInsp.hidden = false;
    draw();
  }

  document.getElementById('inspCloseBtn')?.addEventListener('click', () => {
    selectedUid = null;
    selectedConduitIdx = -1;
    if (elInsp) elInsp.hidden = true;
    draw();
  });
  elInspCmd?.addEventListener('change', () => {
    const pt = points.find((p) => p.uid === selectedUid);
    if (pt) {
      pushHistory();
      pt.comando = elInspCmd.value === '__NEW__' ? nextFreeCmd() : elInspCmd.value;
      openInspector(pt);
      syncCommandDropdowns();
      draw();
    }
  });
  elInspCmdType?.addEventListener('change', () => {
    const pt = points.find((p) => p.uid === selectedUid);
    if (pt) {
      pushHistory();
      pt.comando_tipo = elInspCmdType.value;
      validateInterruptorCmdType(pt);
      draw();
    }
  });
  elInspCirc?.addEventListener('change', () => {
    const pt = points.find((p) => p.uid === selectedUid);
    if (pt) { pushHistory(); pt.circuito_id = elInspCirc.value; draw(); }
  });
  elInspPot?.addEventListener('focus', () => { if (selectedUid) pushHistory(); });
  elInspPot?.addEventListener('input', () => {
    const pt = points.find((p) => p.uid === selectedUid);
    if (pt) { pt.potencia_va = parseFloat(elInspPot.value) || 0; draw(); }
  });
  elInspDiam?.addEventListener('change', () => {
    const c = conduits[selectedConduitIdx];
    if (c) {
      pushHistory();
      c.diametro_mm = parseInt(elInspDiam.value, 10) || 20;
      draw();
    }
  });

  function getAlturaMeters(nivel) {
    const pd = parseFloat(elPe.value) || 2.8;
    if (nivel === 'teto') return pd;
    return HEIGHT_MAP[nivel] ?? 0.30;
  }

  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = Math.max(300, Math.floor(rect.width));
    canvas.height = Math.max(300, Math.floor(rect.height));
    draw();
  }
  window.addEventListener('resize', resizeCanvas);

  function toWorld(sx, sy) {
    return { x: (sx - offsetX) / pxPerMeter, y: (sy - offsetY) / pxPerMeter };
  }
  function toScreen(wx, wy) {
    return { x: offsetX + wx * pxPerMeter, y: offsetY + wy * pxPerMeter };
  }

  function syncCircuitSelect() {
    const prev = elCirc.value;
    elCirc.innerHTML = circuits.map((c) => `<option value="${c.id}">${c.id} (${c.fases === '2F' ? 'Bi 220V' : 'Mono 127V'})</option>`).join('');
    if (circuits.some((c) => c.id === prev)) elCirc.value = prev;
  }

  function renderCircuitsEditor() {
    syncCircuitSelect();
    circListEl.innerHTML = circuits
      .map(
        (c, idx) => `
      <div class="circ-row" data-idx="${idx}">
        <input type="text" class="c-id" value="${c.id}" />
        <input type="text" class="c-desc" value="${c.descricao}" />
        <select class="c-tipo">
          <option value="iluminacao" ${c.tipo === 'iluminacao' ? 'selected' : ''}>Luz</option>
          <option value="tug" ${c.tipo === 'tug' ? 'selected' : ''}>TUG</option>
          <option value="tue" ${c.tipo === 'tue' ? 'selected' : ''}>TUE</option>
        </select>
        <select class="c-fases">
          <option value="F+N" ${c.fases === 'F+N' ? 'selected' : ''}>Mono 127V</option>
          <option value="2F" ${c.fases === '2F' ? 'selected' : ''}>Bi 220V</option>
          <option value="3F+N" ${c.fases === '3F+N' ? 'selected' : ''}>Tri 220V</option>
        </select>
        <select class="c-dr">
          <option value="true" ${c.possui_dr ? 'selected' : ''}>DR Sim</option>
          <option value="false" ${!c.possui_dr ? 'selected' : ''}>Sem DR</option>
        </select>
        <button type="button" class="del-btn" data-del="${idx}" title="Remover">×</button>
      </div>`
      )
      .join('');

    circListEl.querySelectorAll('.circ-row').forEach((row) => {
      const idx = Number(row.dataset.idx);
      row.querySelector('.c-id').addEventListener('input', (e) => { circuits[idx].id = e.target.value.trim().toUpperCase(); syncCircuitSelect(); draw(); });
      row.querySelector('.c-desc').addEventListener('input', (e) => { circuits[idx].descricao = e.target.value; });
      row.querySelector('.c-tipo').addEventListener('change', (e) => { circuits[idx].tipo = e.target.value; });
      row.querySelector('.c-fases').addEventListener('change', (e) => {
        circuits[idx].fases = e.target.value;
        circuits[idx].tensao_v = e.target.value === 'F+N' ? 127 : 220;
        syncCircuitSelect();
      });
      row.querySelector('.c-dr').addEventListener('change', (e) => { circuits[idx].possui_dr = e.target.value === 'true'; });
      row.querySelector('[data-del]').addEventListener('click', () => {
        if (circuits.length <= 1) return;
        circuits.splice(idx, 1);
        renderCircuitsEditor();
        draw();
      });
    });
  }

  document.getElementById('addCircBtn')?.addEventListener('click', () => {
    const nextN = circuits.length + 1;
    circuits.push({ id: `C${nextN}`, descricao: `Circuito ${nextN}`, tipo: 'tug', fases: 'F+N', tensao_v: 127, possui_dr: true, circuitos_agrupados: 2 });
    renderCircuitsEditor();
  });

  function toggleOrtho() {
    orthoEnabled = !orthoEnabled;
    if (elOrthoBtn) elOrthoBtn.classList.toggle('active', orthoEnabled);
    updateCoordsText(hoverWorld ? hoverWorld.x : 0, hoverWorld ? hoverWorld.y : 0);
    draw();
  }

  function toggleSnap() {
    snapEnabled = !snapEnabled;
    if (elSnapBtn) elSnapBtn.classList.toggle('active', snapEnabled);
    updateCoordsText(hoverWorld ? hoverWorld.x : 0, hoverWorld ? hoverWorld.y : 0);
    draw();
  }

  elOrthoBtn?.addEventListener('click', toggleOrtho);
  elSnapBtn?.addEventListener('click', toggleSnap);
  elUndoBtn?.addEventListener('click', undo);
  elRedoBtn?.addEventListener('click', redo);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'F8') {
      e.preventDefault();
      toggleOrtho();
      return;
    }
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    }
  });

  // Tool selection defaults
  document.querySelectorAll('#cadTools [data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#cadTools [data-tool]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      tool = btn.dataset.tool;
      calibrating = false;
      linkFirstUid = null;
      conduitFirstUid = null;
      if (elConduitDiam) elConduitDiam.hidden = tool !== 'conduit';
      if (elPtCmdType) elPtCmdType.disabled = tool !== 'interruptor';
      if (elPtCmdTypeWrap) elPtCmdTypeWrap.style.opacity = tool === 'interruptor' ? '1' : '0.55';
      syncCommandDropdowns();
      if (tool === 'conduit') {
        elHint.textContent = 'MODO ELETRODUTO: Clique no ponto de origem (ex: QGBT ou Luz) e depois no ponto de destino.';
      } else if (tool === 'link') {
        elHint.textContent = 'MODO LIGAR: Clique primeiro no Interruptor e depois no Ponto de Luz (ou vice-versa).';
      } else if (tool === 'select') {
        elHint.textContent = 'MODO SELECIONAR: Clique em um ponto ou eletroduto para editar propriedades, ou arraste pontos.';
      } else {
        elHint.textContent = 'Clique no grid para inserir o ponto selecionado. Botão direito ou Ctrl+arrastar para mover.';
      }
      if (tool === 'luz') {
        elAlt.value = 'teto'; elPot.value = '100'; elMolh.value = 'false';
        const cLuz = circuits.find((c) => c.tipo === 'iluminacao'); if (cLuz) elCirc.value = cLuz.id;
      } else if (tool === 'interruptor') {
        elAlt.value = 'media'; elPot.value = '0'; elMolh.value = 'false';
        const cLuz = circuits.find((c) => c.tipo === 'iluminacao'); if (cLuz) elCirc.value = cLuz.id;
      } else if (tool === 'tug') {
        elAlt.value = 'baixa'; elPot.value = '100';
        const cTug = circuits.find((c) => c.tipo === 'tug'); if (cTug) elCirc.value = cTug.id;
      } else if (tool === 'tue') {
        elAlt.value = 'alta'; elPot.value = '5500';
        const cTue = circuits.find((c) => c.tipo === 'tue'); if (cTue) elCirc.value = cTue.id;
      }
    });
  });

  function findTrechoAudit(fromUid, toUid) {
    return lastAuditTrechos.find(
      (t) => (t.from_uid === fromUid && t.to_uid === toUid) || (t.from_uid === toUid && t.to_uid === fromUid)
    );
  }

  function formatTrechoFios(t) {
    if (!t) return '';
    if (typeof t.fiacao === 'string' && t.fiacao) return t.fiacao;
    if (typeof t.fios_resumo === 'string' && t.fios_resumo) return t.fios_resumo;
    if (Array.isArray(t.fios)) return t.fios.join(',');
    const parts = [];
    if (t.qtd_fase || t.fases) parts.push('F');
    if (t.qtd_neutro || t.neutro) parts.push('N');
    if (t.qtd_terra || t.terra) parts.push('T');
    if (t.qtd_retorno || t.retorno) parts.push('R');
    return parts.join(',') || 'F,N,T';
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Planta baixa de fundo
    if (bgImage) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      const wPx = bgWidthM * pxPerMeter;
      const hPx = (bgImage.height / bgImage.width) * wPx;
      ctx.drawImage(bgImage, offsetX, offsetY, wPx, hPx);
      ctx.restore();
    }

    // Grid 1m x 1m
    ctx.strokeStyle = 'rgba(148,163,184,0.12)';
    ctx.lineWidth = 1;
    const step = pxPerMeter;
    const startX = ((offsetX % step) + step) % step;
    const startY = ((offsetY % step) + step) % step;
    for (let x = startX; x < canvas.width; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
    for (let y = startY; y < canvas.height; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }

    // Eletrodutos lançados manualmente pelo projetista (ponto-a-ponto)
    const ptsMap = Object.fromEntries(points.map((p) => [p.uid, p]));
    conduits.forEach((e, idx) => {
      const pa = ptsMap[e.from_uid];
      const pb = ptsMap[e.to_uid];
      if (!pa || !pb) return;
      const sa = toScreen(pa.x_m, pa.y_m);
      const sb = toScreen(pb.x_m, pb.y_m);
      const trecho = findTrechoAudit(e.from_uid, e.to_uid);

      if (idx === selectedConduitIdx) {
        ctx.save();
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(sa.x, sa.y); ctx.lineTo(sb.x, sb.y); ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      let strokeCol = '#22d3ee';
      let lineW = 2.0;
      if (trecho) {
        if (trecho.status === 'ok') { strokeCol = '#22c55e'; lineW = 2.6; }
        else if (trecho.status === 'atencao') { strokeCol = '#f59e0b'; lineW = 2.8; }
        else if (trecho.status === 'bloqueado') {
          strokeCol = '#ef4444';
          lineW = 3.0;
          ctx.setLineDash([7, 5]);
        }
      }
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lineW;
      ctx.beginPath(); ctx.moveTo(sa.x, sa.y); ctx.lineTo(sb.x, sb.y); ctx.stroke();
      ctx.restore();

      if (trecho && pxPerMeter >= 35) {
        const mx = (sa.x + sb.x) / 2;
        const my = (sa.y + sb.y) / 2;
        const diam = trecho.diametro_mm || e.diametro_mm || 20;
        const fiosTxt = formatTrechoFios(trecho);
        const occ = Math.round(trecho.ocupacao_percent ?? 0);
        const warnPrefix = trecho.status === 'bloqueado' ? '⚠ ' : '';
        const pillText = `${warnPrefix}Ø${diam} · ${fiosTxt} · ${occ}%`;
        ctx.save();
        ctx.font = '600 10px Inter, sans-serif';
        const tw = ctx.measureText(pillText).width;
        const pw = tw + 12;
        const ph = 18;
        ctx.fillStyle = 'rgba(7, 11, 20, 0.88)';
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(mx - pw / 2, my - ph / 2, pw, ph, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = trecho.status === 'bloqueado' ? '#fca5a5' : '#f1f5f9';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pillText, mx, my + 0.5);
        ctx.restore();
      }
    });

    // Linhas de comando (Interruptor <-> Luz, suporta múltiplos comandos ex: "a, b")
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.4;
    points.filter((p) => p.kind === 'interruptor' && p.comando).forEach((ip) => {
      const is = toScreen(ip.x_m, ip.y_m);
      const iCmds = parseCmds(ip.comando);
      points.filter((lp) => lp.kind === 'luz' && lp.comando).forEach((lp) => {
        const lCmds = parseCmds(lp.comando);
        if (iCmds.some((c) => lCmds.includes(c))) {
          const ls = toScreen(lp.x_m, lp.y_m);
          ctx.beginPath(); ctx.moveTo(is.x, is.y); ctx.lineTo(ls.x, ls.y); ctx.stroke();
        }
      });
    });
    ctx.restore();

    // Pontos
    points.forEach((p) => {
      const s = toScreen(p.x_m, p.y_m);
      if (p.uid === selectedUid || p.uid === linkFirstUid || p.uid === conduitFirstUid) {
        ctx.beginPath(); ctx.arc(s.x, s.y, 16, 0, Math.PI * 2);
        ctx.strokeStyle = '#f97316'; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.font = '600 11px Inter, sans-serif';
      if (p.kind === 'quadro') {
        ctx.fillStyle = '#f5b731';
        ctx.fillRect(s.x - 14, s.y - 8, 28, 16);
        ctx.fillStyle = '#f1f5f9';
        ctx.fillText(`QGBT (${p.altura_m.toFixed(2)}m)`, s.x + 18, s.y + 4);
      } else if (p.kind === 'luz') {
        ctx.beginPath(); ctx.arc(s.x, s.y, 10, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(250,204,21,0.18)'; ctx.fill();
        ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#f1f5f9';
        ctx.fillText(`${p.circuito_id}[${p.comando || '-'}] ${p.potencia_va}VA`, s.x + 13, s.y + 4);
      } else if (p.kind === 'interruptor') {
        ctx.beginPath(); ctx.arc(s.x, s.y, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#38bdf8'; ctx.fill();
        ctx.fillStyle = '#bae6fd';
        const cType = p.comando_tipo === '3way' ? ' 3W' : (p.comando_tipo === '4way' ? ' 4W' : '');
        ctx.fillText(`INT[${p.comando || '-'}${cType}] ${Math.round(p.altura_m * 100)}cm`, s.x + 10, s.y + 4);
      } else {
        const col = p.kind === 'tue' ? '#fb7185' : '#22c55e';
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - 9); ctx.lineTo(s.x - 8, s.y + 7); ctx.lineTo(s.x + 8, s.y + 7); ctx.closePath();
        ctx.fillStyle = col; ctx.fill();
        ctx.fillStyle = '#f1f5f9';
        const hcm = Math.round(p.altura_m * 100);
        ctx.fillText(`${p.kind.toUpperCase()} ${p.circuito_id} ${p.potencia_va}VA (${hcm}cm)`, s.x + 11, s.y + 4);
      }
    });

    // Pontos de calibração
    calPts.forEach((cp) => {
      const s = toScreen(cp.x_m, cp.y_m);
      ctx.beginPath(); ctx.arc(s.x, s.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444'; ctx.fill();
    });
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (e.button === 2 || e.button === 1 || e.ctrlKey) {
      panning = true;
      panStart = { x: e.clientX - offsetX, y: e.clientY - offsetY };
      return;
    }
    const w = toWorld(sx, sy);

    if (calibrating) {
      calPts.push({ x_m: w.x, y_m: w.y, sx, sy });
      draw();
      if (calPts.length === 2) {
        calibrating = false;
        const dxPx = calPts[1].sx - calPts[0].sx;
        const dyPx = calPts[1].sy - calPts[0].sy;
        const distPx = Math.hypot(dxPx, dyPx);
        const meters = parseFloat(prompt('Quantos metros reais existem entre esses 2 pontos?', '5.0') || '0');
        if (meters > 0 && distPx > 5) {
          pxPerMeter = Math.round(distPx / meters);
          elScale.value = pxPerMeter;
        }
        calPts = [];
        elHint.textContent = 'Escala calibrada! Clique no grid para inserir pontos.';
        draw();
      }
      return;
    }

    if (tool === 'select') {
      const hit = findPointNear(w.x, w.y);
      if (hit) {
        draggingUid = hit.uid;
        dragOrigin = { x_m: hit.x_m, y_m: hit.y_m };
        dragPushed = false;
        openInspector(hit);
        return;
      }
      const cIdx = findConduitIndexNear(w.x, w.y);
      if (cIdx >= 0) {
        openConduitInspector(cIdx);
      }
      return;
    }

    if (tool === 'conduit') {
      const hit = findPointNear(w.x, w.y);
      if (!hit) {
        elHint.textContent = 'Clique em um ponto existente (QGBT, Luz, Tomada ou Interruptor) para lançar o eletroduto.';
        return;
      }
      if (!conduitFirstUid) {
        conduitFirstUid = hit.uid;
        elHint.textContent = `Origem selecionada (${hit.kind.toUpperCase()}). Agora clique no ponto de destino.`;
        draw();
        return;
      }
      if (conduitFirstUid !== hit.uid) {
        const exists = conduits.some((c) => (c.from_uid === conduitFirstUid && c.to_uid === hit.uid) || (c.from_uid === hit.uid && c.to_uid === conduitFirstUid));
        if (!exists) {
          pushHistory();
          const diam = parseInt(elConduitDiam?.value, 10) || 20;
          conduits.push({ from_uid: conduitFirstUid, to_uid: hit.uid, diametro_mm: diam });
          lastAuditTrechos = [];
        }
      }
      conduitFirstUid = null;
      elHint.textContent = 'Eletroduto lançado! Clique no próximo ponto de origem para continuar.';
      draw();
      return;
    }

    if (tool === 'link') {
      const hit = findPointNear(w.x, w.y);
      if (!hit || (hit.kind !== 'interruptor' && hit.kind !== 'luz')) {
        elHint.textContent = 'Clique em um Interruptor ou Ponto de Luz para ligar.';
        return;
      }
      if (!linkFirstUid) {
        linkFirstUid = hit.uid;
        elHint.textContent = `Selecionado ${hit.kind.toUpperCase()}. Agora clique no ${hit.kind === 'interruptor' ? 'Ponto de Luz' : 'Interruptor'} correspondente.`;
        draw();
        return;
      }
      const firstPt = points.find((p) => p.uid === linkFirstUid);
      linkFirstUid = null;
      if (!firstPt || firstPt.uid === hit.uid || firstPt.kind === hit.kind) {
        elHint.textContent = 'Selecione um Interruptor e uma Luz diferentes.';
        draw();
        return;
      }
      pushHistory();
      const intPt = firstPt.kind === 'interruptor' ? firstPt : hit;
      const luzPt = firstPt.kind === 'luz' ? firstPt : hit;
      // Usa o comando da luz se já tiver, senão gera nova letra única
      let cmd = parseCmds(luzPt.comando)[0];
      if (!cmd) {
        cmd = nextFreeCmd();
        luzPt.comando = cmd;
      }
      const intCmds = parseCmds(intPt.comando);
      if (!intCmds.includes(cmd)) {
        intCmds.push(cmd);
        intPt.comando = intCmds.join(', ');
      }
      elHint.textContent = `Ligado! Interruptor [${intPt.comando}] ↔ Luz [${luzPt.comando}].`;
      openInspector(intPt);
      syncCommandDropdowns();
      draw();
      return;
    }

    if (tool === 'erase') {
      let bestIdx = -1;
      let bestD = 0.45;
      points.forEach((p, i) => {
        const d = Math.hypot(p.x_m - w.x, p.y_m - w.y);
        if (d < bestD) { bestD = d; bestIdx = i; }
      });
      if (bestIdx >= 0) {
        pushHistory();
        const remUid = points[bestIdx].uid;
        if (remUid === selectedUid && elInsp) elInsp.hidden = true;
        points.splice(bestIdx, 1);
        conduits = conduits.filter((c) => c.from_uid !== remUid && c.to_uid !== remUid);
        lastAuditTrechos = [];
        syncCommandDropdowns();
        draw();
        return;
      }
      const cIdx = findConduitIndexNear(w.x, w.y);
      if (cIdx >= 0) {
        pushHistory();
        if (cIdx === selectedConduitIdx && elInsp) { selectedConduitIdx = -1; elInsp.hidden = true; }
        conduits.splice(cIdx, 1);
        lastAuditTrechos = [];
        draw();
      }
      return;
    }

    const lastPt = points[points.length - 1] || null;
    const pos = resolveCoords(w.x, w.y, lastPt);
    pushHistory();
    lastAuditTrechos = [];

    if (tool === 'quadro') {
      points = points.filter((p) => p.kind !== 'quadro');
      points.push({
        uid: `Q-${Date.now()}`, kind: 'quadro',
        x_m: pos.x, y_m: pos.y,
        altura_nivel: 'quadro', altura_m: 1.50, potencia_va: 0, circuito_id: '', comando: '', comando_tipo: 'simples', label: 'QGBT', area_molhada: false,
      });
    } else {
      const nivel = tool === 'luz' ? 'teto' : (tool === 'interruptor' ? 'media' : elAlt.value);
      let cmdVal = '';
      if (tool === 'luz') {
        cmdVal = elCmd.value.trim() || nextFreeCmd();
      } else if (tool === 'interruptor') {
        cmdVal = elCmd.value.trim(); // vazio por padrão para não ligar em tudo; use Ligar Int↔Luz ou digite o comando!
      }
      const newPt = {
        uid: `P-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        kind: tool,
        x_m: pos.x,
        y_m: pos.y,
        altura_nivel: nivel,
        altura_m: Number(getAlturaMeters(nivel).toFixed(2)),
        potencia_va: tool === 'interruptor' ? 0 : (parseFloat(elPot.value) || 100),
        circuito_id: elCirc.value || 'C1',
        comando: cmdVal,
        comando_tipo: tool === 'interruptor' ? (elPtCmdType?.value || 'simples') : 'simples',
        label: elLbl.value.trim(),
        area_molhada: elMolh.value === 'true',
      };
      points.push(newPt);
      if (tool === 'interruptor' && !cmdVal) {
        elHint.textContent = 'Interruptor inserido! Use "🔗 Ligar Int↔Luz" ou o Inspetor para escolher a lâmpada.';
      }
    }
    syncCommandDropdowns();
    draw();
  });

  window.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (draggingUid) {
      const w = toWorld(sx, sy);
      const pt = points.find((p) => p.uid === draggingUid);
      if (pt) {
        const pos = resolveCoords(w.x, w.y, dragOrigin, pt.uid);
        if (!dragPushed && (pos.x !== pt.x_m || pos.y !== pt.y_m)) {
          pushHistory();
          dragPushed = true;
          lastAuditTrechos = [];
        }
        pt.x_m = pos.x;
        pt.y_m = pos.y;
        hoverWorld = { x: pos.x, y: pos.y };
        updateCoordsText(pos.x, pos.y);
        draw();
      }
      return;
    }
    if (panning) {
      offsetX = e.clientX - panStart.x;
      offsetY = e.clientY - panStart.y;
      draw();
      return;
    }
    if (sx >= 0 && sx <= canvas.width && sy >= 0 && sy <= canvas.height) {
      const w = toWorld(sx, sy);
      const refPt = conduitFirstUid ? points.find((p) => p.uid === conduitFirstUid) : (points[points.length - 1] || null);
      const pos = resolveCoords(w.x, w.y, refPt);
      hoverWorld = { x: pos.x, y: pos.y };
      updateCoordsText(pos.x, pos.y);
    }
  });
  window.addEventListener('mouseup', () => { panning = false; draggingUid = null; dragOrigin = null; dragPushed = false; });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    pxPerMeter = Math.min(250, Math.max(12, Math.round(pxPerMeter * factor)));
    elScale.value = pxPerMeter;
    updateCoordsText(hoverWorld ? hoverWorld.x : 0, hoverWorld ? hoverWorld.y : 0);
    draw();
  }, { passive: false });

  document.getElementById('zoomInBtn')?.addEventListener('click', () => { pxPerMeter = Math.min(250, Math.round(pxPerMeter * 1.15)); elScale.value = pxPerMeter; updateCoordsText(hoverWorld ? hoverWorld.x : 0, hoverWorld ? hoverWorld.y : 0); draw(); });
  document.getElementById('zoomOutBtn')?.addEventListener('click', () => { pxPerMeter = Math.max(12, Math.round(pxPerMeter * 0.85)); elScale.value = pxPerMeter; updateCoordsText(hoverWorld ? hoverWorld.x : 0, hoverWorld ? hoverWorld.y : 0); draw(); });
  elScale?.addEventListener('change', () => { pxPerMeter = Math.max(10, parseInt(elScale.value, 10) || 40); updateCoordsText(hoverWorld ? hoverWorld.x : 0, hoverWorld ? hoverWorld.y : 0); draw(); });

  document.getElementById('cadCalibrateBtn')?.addEventListener('click', () => {
    calibrating = true;
    calPts = [];
    elHint.textContent = 'MODO CALIBRAÇÃO: Clique em 2 pontos de medida conhecida na planta.';
  });

  document.getElementById('cadBgInput')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => { bgImage = img; draw(); };
    img.src = URL.createObjectURL(file);
  });

  document.getElementById('cadClearBtn')?.addEventListener('click', () => {
    pushHistory();
    points = [];
    conduits = [];
    lastAuditTrechos = [];
    selectedUid = null;
    selectedConduitIdx = -1;
    if (elInsp) elInsp.hidden = true;
    syncCommandDropdowns();
    draw();
  });

  function loadDemo() {
    const pd = parseFloat(elPe.value) || 2.80;
    lastAuditTrechos = [];
    selectedUid = null;
    selectedConduitIdx = -1;
    if (elInsp) elInsp.hidden = true;
    points = [
      { uid: 'Q1', kind: 'quadro', x_m: 1.5, y_m: 2.0, altura_nivel: 'quadro', altura_m: 1.50, potencia_va: 0, circuito_id: '', comando: '', comando_tipo: 'simples', label: 'QGBT', area_molhada: false },
      { uid: 'L1', kind: 'luz', x_m: 4.5, y_m: 2.5, altura_nivel: 'teto', altura_m: pd, potencia_va: 150, circuito_id: 'C1', comando: 'a', comando_tipo: 'simples', label: 'Sala', area_molhada: false },
      { uid: 'I1', kind: 'interruptor', x_m: 2.4, y_m: 3.6, altura_nivel: 'media', altura_m: 1.10, potencia_va: 0, circuito_id: 'C1', comando: 'a', comando_tipo: 'simples', label: 'Int Sala', area_molhada: false },
      { uid: 'L2', kind: 'luz', x_m: 7.5, y_m: 2.5, altura_nivel: 'teto', altura_m: pd, potencia_va: 120, circuito_id: 'C1', comando: 'b', comando_tipo: 'simples', label: 'Cozinha', area_molhada: true },
      { uid: 'I2', kind: 'interruptor', x_m: 6.0, y_m: 3.6, altura_nivel: 'media', altura_m: 1.10, potencia_va: 0, circuito_id: 'C1', comando: 'b', comando_tipo: 'simples', label: 'Int Coz', area_molhada: false },
      { uid: 'T1', kind: 'tug', x_m: 4.0, y_m: 4.2, altura_nivel: 'baixa', altura_m: 0.30, potencia_va: 600, circuito_id: 'C2', comando: '', comando_tipo: 'simples', label: 'TUG Sala', area_molhada: false },
      { uid: 'T2', kind: 'tug', x_m: 8.2, y_m: 1.2, altura_nivel: 'media', altura_m: 1.10, potencia_va: 1200, circuito_id: 'C3', comando: '', comando_tipo: 'simples', label: 'TUG Bancada', area_molhada: true },
      { uid: 'E1', kind: 'tue', x_m: 9.8, y_m: 4.0, altura_nivel: 'alta', altura_m: 2.10, potencia_va: 5500, circuito_id: 'C4', comando: '', comando_tipo: 'simples', label: 'Chuveiro', area_molhada: true },
    ];
    conduits = [
      { from_uid: 'Q1', to_uid: 'L1', diametro_mm: 20 },
      { from_uid: 'L1', to_uid: 'L2', diametro_mm: 20 },
      { from_uid: 'L1', to_uid: 'I1', diametro_mm: 20 },
      { from_uid: 'L2', to_uid: 'I2', diametro_mm: 20 },
      { from_uid: 'Q1', to_uid: 'T1', diametro_mm: 20 },
      { from_uid: 'L2', to_uid: 'T2', diametro_mm: 20 },
      { from_uid: 'Q1', to_uid: 'E1', diametro_mm: 20 },
    ];
    syncCommandDropdowns();
    draw();
  }
  document.getElementById('cadDemoBtn')?.addEventListener('click', () => {
    pushHistory();
    loadDemo();
  });

  async function runCadAudit() {
    if (!points.length) {
      alert('Insira pelo menos o Quadro e os pontos no CAD (ou clique em "Carregar Planta Exemplo").');
      return;
    }
    const statusEl = document.getElementById('nbrStatus');
    const resEl = document.getElementById('nbrResult');
    resEl.hidden = true;
    statusEl.className = 'analyzer-status';
    statusEl.innerHTML = '<span class="spinner" aria-hidden="true"></span> Calculando metragens (escala + pé-direito + alturas), cabos e disjuntores pela NBR 5410...';
    statusEl.hidden = false;

    const payload = {
      nome_projeto: document.getElementById('cadProjName')?.value.trim() || 'Projeto CAD',
      tipo_fornecimento: document.getElementById('cadSupply')?.value || 'BIFASICO',
      pe_direito_m: parseFloat(elPe.value) || 2.80,
      possui_dps_qgbt: document.getElementById('cadDps')?.value === 'true',
      circuitos: circuits.map((c) => ({
        id: c.id,
        descricao: c.descricao,
        tipo: c.tipo,
        fases: c.fases,
        tensao_v: c.tensao_v,
        potencia_va: 100, // recalculado automaticamente a partir dos pontos do CAD
        possui_dr: c.possui_dr,
        circuitos_agrupados: c.circuitos_agrupados || 2,
      })),
      pontos: points,
      eletrodutos: conduits.map((c) => ({ ...c, diametro_mm: c.diametro_mm || 20 })),
    };

    try {
      const r = await fetch(`${API}/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.detail || 'Erro ao calcular.');
      statusEl.hidden = true;
      lastAuditTrechos = data.trechos || [];
      draw();
      if (typeof renderNbrResult === 'function') {
        renderNbrResult(data, payload);
        resEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    } catch (err) {
      statusEl.className = 'analyzer-status error';
      statusEl.textContent = `⚠️ ${err.message}`;
    }
  }

  document.getElementById('cadAuditBtn')?.addEventListener('click', runCadAudit);

  window.upgradeConduitAndReaudit = (fromUid, toUid) => {
    const idx = conduits.findIndex(
      (c) => (c.from_uid === fromUid && c.to_uid === toUid) || (c.from_uid === toUid && c.to_uid === fromUid)
    );
    if (idx < 0) return;
    pushHistory();
    const cur = conduits[idx].diametro_mm || 20;
    const next = cur < 25 ? 25 : 32;
    conduits[idx].diametro_mm = next;
    if (selectedConduitIdx === idx && elInspDiam) elInspDiam.value = String(next);
    draw();
    runCadAudit();
  };

  renderCircuitsEditor();
  loadDemo();
  updateCoordsText(0, 0);
  updateUndoRedoButtons();
  resizeCanvas();
})();
