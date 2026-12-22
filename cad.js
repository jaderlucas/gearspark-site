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
  let draggingUid = null;
  let linkFirstUid = null;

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
  const elMolh = document.getElementById('ptMolhada');
  const elLbl = document.getElementById('ptLabel');
  const elHint = document.getElementById('cadHint');
  const elCoords = document.getElementById('cadCoords');
  const circListEl = document.getElementById('circList');
  const elInsp = document.getElementById('cadInspector');
  const elInspTitle = document.getElementById('inspTitle');
  const elInspCmd = document.getElementById('inspCmd');
  const elInspCirc = document.getElementById('inspCirc');
  const elInspPot = document.getElementById('inspPot');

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

  function findPointNear(wx, wy) {
    let best = null;
    let bestD = 0.55;
    points.forEach((p) => {
      const d = Math.hypot(p.x_m - wx, p.y_m - wy);
      if (d < bestD) { bestD = d; best = p; }
    });
    return best;
  }

  function openInspector(pt) {
    if (!pt || !elInsp) return;
    selectedUid = pt.uid;
    elInspTitle.textContent = `${pt.kind.toUpperCase()} (${pt.x_m.toFixed(1)}m, ${pt.y_m.toFixed(1)}m)`;
    elInspCmd.value = pt.comando || '';
    elInspCmd.disabled = !(pt.kind === 'luz' || pt.kind === 'interruptor');
    elInspCirc.innerHTML = circuits.map((c) => `<option value="${c.id}">${c.id}</option>`).join('');
    elInspCirc.value = pt.circuito_id || circuits[0]?.id || 'C1';
    elInspCirc.disabled = pt.kind === 'quadro';
    elInspPot.value = pt.potencia_va || 0;
    elInspPot.disabled = pt.kind === 'quadro' || pt.kind === 'interruptor';
    elInsp.hidden = false;
    draw();
  }

  document.getElementById('inspCloseBtn')?.addEventListener('click', () => {
    selectedUid = null;
    if (elInsp) elInsp.hidden = true;
    draw();
  });
  elInspCmd?.addEventListener('input', () => {
    const pt = points.find((p) => p.uid === selectedUid);
    if (pt) { pt.comando = elInspCmd.value; draw(); }
  });
  elInspCirc?.addEventListener('change', () => {
    const pt = points.find((p) => p.uid === selectedUid);
    if (pt) { pt.circuito_id = elInspCirc.value; draw(); }
  });
  elInspPot?.addEventListener('input', () => {
    const pt = points.find((p) => p.uid === selectedUid);
    if (pt) { pt.potencia_va = parseFloat(elInspPot.value) || 0; draw(); }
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

  // Tool selection defaults
  document.querySelectorAll('#cadTools [data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#cadTools [data-tool]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      tool = btn.dataset.tool;
      calibrating = false;
      linkFirstUid = null;
      conduitFirstUid = null;
      if (tool === 'conduit') {
        elHint.textContent = 'MODO ELETRODUTO: Clique no ponto de origem (ex: QGBT ou Luz) e depois no ponto de destino.';
      } else if (tool === 'link') {
        elHint.textContent = 'MODO LIGAR: Clique primeiro no Interruptor e depois no Ponto de Luz (ou vice-versa).';
      } else if (tool === 'select') {
        elHint.textContent = 'MODO SELECIONAR: Clique em um ponto para editar comando/circuito ou arraste para mover.';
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
    conduits.forEach((e) => {
      const pa = ptsMap[e.from_uid];
      const pb = ptsMap[e.to_uid];
      if (!pa || !pb) return;
      const sa = toScreen(pa.x_m, pa.y_m);
      const sb = toScreen(pb.x_m, pb.y_m);
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.0;
      ctx.beginPath(); ctx.moveTo(sa.x, sa.y); ctx.lineTo(sb.x, sb.y); ctx.stroke();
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
        ctx.fillText(`INT[${p.comando || '-'}] ${Math.round(p.altura_m * 100)}cm`, s.x + 10, s.y + 4);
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
        openInspector(hit);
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
        if (!exists) conduits.push({ from_uid: conduitFirstUid, to_uid: hit.uid });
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
        const remUid = points[bestIdx].uid;
        if (remUid === selectedUid && elInsp) elInsp.hidden = true;
        points.splice(bestIdx, 1);
        conduits = conduits.filter((c) => c.from_uid !== remUid && c.to_uid !== remUid);
        draw();
        return;
      }
      const ptsMap = Object.fromEntries(points.map((p) => [p.uid, p]));
      const cIdx = conduits.findIndex((c) => {
        const a = ptsMap[c.from_uid], b = ptsMap[c.to_uid];
        if (!a || !b) return false;
        const abx = b.x_m - a.x_m, aby = b.y_m - a.y_m;
        const len2 = abx * abx + aby * aby || 1;
        const t = Math.max(0, Math.min(1, ((w.x - a.x_m) * abx + (w.y - a.y_m) * aby) / len2));
        return Math.hypot(w.x - (a.x_m + t * abx), w.y - (a.y_m + t * aby)) < 0.3;
      });
      if (cIdx >= 0) { conduits.splice(cIdx, 1); draw(); }
      return;
    }

    if (tool === 'quadro') {
      points = points.filter((p) => p.kind !== 'quadro');
      points.push({
        uid: `Q-${Date.now()}`, kind: 'quadro',
        x_m: Number(w.x.toFixed(2)), y_m: Number(w.y.toFixed(2)),
        altura_nivel: 'quadro', altura_m: 1.50, potencia_va: 0, circuito_id: '', comando: '', label: 'QGBT', area_molhada: false,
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
        x_m: Number(w.x.toFixed(2)),
        y_m: Number(w.y.toFixed(2)),
        altura_nivel: nivel,
        altura_m: Number(getAlturaMeters(nivel).toFixed(2)),
        potencia_va: tool === 'interruptor' ? 0 : (parseFloat(elPot.value) || 100),
        circuito_id: elCirc.value || 'C1',
        comando: cmdVal,
        label: elLbl.value.trim(),
        area_molhada: elMolh.value === 'true',
      };
      points.push(newPt);
      if (tool === 'interruptor' && !cmdVal) {
        elHint.textContent = 'Interruptor inserido! Use "🔗 Ligar Int↔Luz" para escolher qual lâmpada ele aciona.';
      }
    }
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
        pt.x_m = Number(w.x.toFixed(2));
        pt.y_m = Number(w.y.toFixed(2));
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
      elCoords.textContent = `X: ${w.x.toFixed(2)}m · Y: ${w.y.toFixed(2)}m | Escala: ${pxPerMeter} px/m`;
    }
  });
  window.addEventListener('mouseup', () => { panning = false; draggingUid = null; });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    pxPerMeter = Math.min(250, Math.max(12, Math.round(pxPerMeter * factor)));
    elScale.value = pxPerMeter;
    draw();
  }, { passive: false });

  document.getElementById('zoomInBtn')?.addEventListener('click', () => { pxPerMeter = Math.min(250, Math.round(pxPerMeter * 1.15)); elScale.value = pxPerMeter; draw(); });
  document.getElementById('zoomOutBtn')?.addEventListener('click', () => { pxPerMeter = Math.max(12, Math.round(pxPerMeter * 0.85)); elScale.value = pxPerMeter; draw(); });
  elScale?.addEventListener('change', () => { pxPerMeter = Math.max(10, parseInt(elScale.value, 10) || 40); draw(); });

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

  document.getElementById('cadClearBtn')?.addEventListener('click', () => { points = []; conduits = []; draw(); });

  function loadDemo() {
    const pd = parseFloat(elPe.value) || 2.80;
    points = [
      { uid: 'Q1', kind: 'quadro', x_m: 1.5, y_m: 2.0, altura_nivel: 'quadro', altura_m: 1.50, potencia_va: 0, circuito_id: '', comando: '', label: 'QGBT', area_molhada: false },
      { uid: 'L1', kind: 'luz', x_m: 4.5, y_m: 2.5, altura_nivel: 'teto', altura_m: pd, potencia_va: 150, circuito_id: 'C1', comando: 'a', label: 'Sala', area_molhada: false },
      { uid: 'I1', kind: 'interruptor', x_m: 2.4, y_m: 3.6, altura_nivel: 'media', altura_m: 1.10, potencia_va: 0, circuito_id: 'C1', comando: 'a', label: 'Int Sala', area_molhada: false },
      { uid: 'L2', kind: 'luz', x_m: 7.5, y_m: 2.5, altura_nivel: 'teto', altura_m: pd, potencia_va: 120, circuito_id: 'C1', comando: 'b', label: 'Cozinha', area_molhada: true },
      { uid: 'I2', kind: 'interruptor', x_m: 6.0, y_m: 3.6, altura_nivel: 'media', altura_m: 1.10, potencia_va: 0, circuito_id: 'C1', comando: 'b', label: 'Int Coz', area_molhada: false },
      { uid: 'T1', kind: 'tug', x_m: 4.0, y_m: 4.2, altura_nivel: 'baixa', altura_m: 0.30, potencia_va: 600, circuito_id: 'C2', comando: '', label: 'TUG Sala', area_molhada: false },
      { uid: 'T2', kind: 'tug', x_m: 8.2, y_m: 1.2, altura_nivel: 'media', altura_m: 1.10, potencia_va: 1200, circuito_id: 'C3', comando: '', label: 'TUG Bancada', area_molhada: true },
      { uid: 'E1', kind: 'tue', x_m: 9.8, y_m: 4.0, altura_nivel: 'alta', altura_m: 2.10, potencia_va: 5500, circuito_id: 'C4', comando: '', label: 'Chuveiro', area_molhada: true },
    ];
    conduits = [
      { from_uid: 'Q1', to_uid: 'L1' },
      { from_uid: 'L1', to_uid: 'L2' },
      { from_uid: 'L1', to_uid: 'I1' },
      { from_uid: 'L2', to_uid: 'I2' },
      { from_uid: 'Q1', to_uid: 'T1' },
      { from_uid: 'L2', to_uid: 'T2' },
      { from_uid: 'Q1', to_uid: 'E1' },
    ];
    draw();
  }
  document.getElementById('cadDemoBtn')?.addEventListener('click', loadDemo);

  document.getElementById('cadAuditBtn')?.addEventListener('click', async () => {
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
      eletrodutos: conduits,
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
      if (typeof renderNbrResult === 'function') {
        renderNbrResult(data, payload);
        resEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    } catch (err) {
      statusEl.className = 'analyzer-status error';
      statusEl.textContent = `⚠️ ${err.message}`;
    }
  });

  renderCircuitsEditor();
  loadDemo();
  resizeCanvas();
})();
