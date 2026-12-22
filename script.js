const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

// Theme toggle with persistence
const themeBtn = document.getElementById('themeToggle');
const savedTheme = localStorage.getItem('gs_theme');
if (savedTheme === 'light') {
  document.documentElement.setAttribute('data-theme', 'light');
  if (themeBtn) themeBtn.textContent = '🌙';
}
if (themeBtn) {
  themeBtn.addEventListener('click', () => {
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const next = isLight ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('gs_theme', next);
    themeBtn.textContent = next === 'light' ? '🌙' : '☀️';
  });
}

// Mobile menu
const menuToggle = document.getElementById('menuToggle');
const mobileMenu = document.getElementById('mobileMenu');
if (menuToggle && mobileMenu) {
  menuToggle.addEventListener('click', () => {
    const isOpen = !mobileMenu.hidden;
    mobileMenu.hidden = isOpen;
    menuToggle.setAttribute('aria-expanded', String(!isOpen));
  });
  mobileMenu.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      mobileMenu.hidden = true;
      menuToggle.setAttribute('aria-expanded', 'false');
    });
  });
}

// Service category filter
const tabs = document.querySelectorAll('.tab-btn');
const cards = document.querySelectorAll('.card');
tabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    tabs.forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    const filter = tab.dataset.filter;
    cards.forEach((c) => {
      const cats = (c.dataset.cat || '').split(' ');
      c.classList.toggle('hidden', filter !== 'all' && !cats.includes(filter));
    });
  });
});

// WhatsApp pre-filled quote form
const quoteForm = document.getElementById('quoteForm');
if (quoteForm) {
  quoteForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const nome = document.getElementById('nome').value.trim();
    const servico = document.getElementById('servico').value;
    const detalhes = document.getElementById('detalhes').value.trim();
    const msg = `Olá Gearspark Engenharia! Sou ${nome}.\nTenho interesse em: *${servico}*.${detalhes ? `\nDetalhes: ${detalhes}` : ''}`;
    window.open(`https://wa.me/5567981163936?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  });
}

// Bill Analyzer (fatura.gearspark.com.br)
const BILL_API_URL = 'https://fatura.gearspark.com.br/api/analyze';
const BILL_SUMMARY_URL = 'https://fatura.gearspark.com.br/api/summary';
const BILL_PDF_URL = 'https://fatura.gearspark.com.br/api/report-pdf';
let lastBillPayload = null;
const billForm = document.getElementById('billForm');
const billFile = document.getElementById('billFile');
const billDropzone = document.getElementById('billDropzone');
const billFileLabel = document.getElementById('billFileLabel');
const billStatus = document.getElementById('billStatus');
const billResult = document.getElementById('billResult');
const billSubmitBtn = document.getElementById('billSubmitBtn');

function fmtBRL(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

if (billDropzone && billFile) {
  billFile.addEventListener('change', () => {
    if (billFile.files && billFile.files[0]) {
      billFileLabel.textContent = `Arquivo selecionado: ${billFile.files[0].name}`;
    }
  });
  ['dragenter', 'dragover'].forEach((evt) => {
    billDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      billDropzone.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    billDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      billDropzone.classList.remove('dragover');
    });
  });
  billDropzone.addEventListener('drop', (e) => {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
      billFile.files = e.dataTransfer.files;
      billFileLabel.textContent = `Arquivo selecionado: ${e.dataTransfer.files[0].name}`;
    }
  });
}

function renderBillResult(data) {
  lastBillPayload = {
    fatura: data.fatura || {},
    analise: data.analise || {},
    parecer_ia: data.parecer_ia || '',
  };
  const f = data.fatura || {};
  const a = data.analise || {};
  const r = a.resumo_numerico || {};
  const alertas = a.alertas || [];
  const hist = (f.historico_13m || []).slice(0, 12).reverse();
  const solar = a.solar_estimativa;
  const tb = a.tarifa_branca;
  const gd = a.gd_diagnostico;
  const ga = a.grupo_a_diagnostico;

  const kpisHtml = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total da Fatura</div>
        <div class="kpi-value">${fmtBRL(r.total_pagar_brl)}</div>
        <div class="kpi-sub">${escapeHtml(f.mes_referencia || 'Mês atual')}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Consumo / Média</div>
        <div class="kpi-value">${Math.round(r.consumo_atual_kwh || 0)} kWh</div>
        <div class="kpi-sub">Média 13m: ${Math.round(r.consumo_medio_13m_kwh || 0)} kWh</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Tarifa Efetiva</div>
        <div class="kpi-value">${fmtBRL(r.tarifa_efetiva_brl_kwh)}/kWh</div>
        <div class="kpi-sub">${escapeHtml(f.ligacao || '—')}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Gasto Anual Est.</div>
        <div class="kpi-value">${fmtBRL(r.gasto_anual_estimado_brl)}</div>
        <div class="kpi-sub">${r.impostos_percentual ? `Impostos: ${r.impostos_percentual}%` : escapeHtml(f.concessionaria || '')}</div>
      </div>
    </div>
  `;

  const alertasHtml = alertas.length
    ? `<div class="alerts-stack">${alertas
        .map(
          (al) => `
          <div class="alert-item ${escapeHtml(al.nivel)}">
            <strong>${escapeHtml(al.titulo)}</strong>
            <p>${escapeHtml(al.descricao)}</p>
          </div>`
        )
        .join('')}</div>`
    : '';

  // Módulo 1: Solar 5 Anos + Financiamento + Tarifa Branca
  let solarHtml = '';
  if (solar) {
    const rows5 = (solar.projecao_5_anos || [])
      .map(
        (p) => `
        <tr>
          <td>Ano ${p.ano}</td>
          <td>${fmtBRL(p.sem_solar_brl)}</td>
          <td>${fmtBRL(p.com_solar_brl)}</td>
          <td class="td-green">${fmtBRL(p.economia_ano_brl)}</td>
        </tr>`
      )
      .join('');

    solarHtml = `
      <div class="module-box">
        <div class="module-head">
          <span>☀️ Simulação Fotovoltaica — Projeção 5 Anos</span>
          <span class="pill-green">Payback ~${solar.payback_anos} anos</span>
        </div>
        <div class="mini-kpis">
          <div><small>Sistema estimado</small><strong>${solar.potencia_estimada_kwp.toFixed(2)} kWp</strong><span>~${solar.modulos_estimados_585w} módulos 585W</span></div>
          <div><small>Economia em 5 anos</small><strong class="txt-green">${fmtBRL(solar.economia_5_anos_brl)}</strong><span>${fmtBRL(solar.economia_mensal_brl)}/mês</span></div>
          <div><small>Parcela est. (60x)</small><strong>${fmtBRL(solar.parcela_financiamento_60x_brl)}</strong><span>+ residual ${fmtBRL(solar.conta_com_solar_brl)}</span></div>
          <div><small>Economia líq. 25 anos</small><strong class="txt-green">${fmtBRL(solar.economia_liquida_25_anos_brl)}</strong><span>Inv.: ${fmtBRL(solar.investimento_min_brl)}–${fmtBRL(solar.investimento_max_brl)}</span></div>
        </div>
        <div class="table-wrap">
          <table class="proj-table">
            <thead>
              <tr><th>Período</th><th>Sem Solar (8%/ano)</th><th>Com Solar</th><th>Economia</th></tr>
            </thead>
            <tbody>
              ${rows5}
              <tr class="tr-total">
                <td>Total 5 Anos</td>
                <td>${fmtBRL(solar.gasto_5_anos_sem_solar_brl)}</td>
                <td>${fmtBRL(solar.gasto_5_anos_com_solar_brl)}</td>
                <td class="td-green">${fmtBRL(solar.economia_5_anos_brl)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        ${
          tb
            ? `<div class="sub-callout"><strong>💡 Alternativa sem obra (Tarifa Branca):</strong> economia estimada de <b>${fmtBRL(tb.economia_mensal_min_brl)} a ${fmtBRL(tb.economia_mensal_max_brl)}/mês</b> se ${escapeHtml(tb.viavel_se.toLowerCase())}. <small>${escapeHtml(tb.alerta)}</small></div>`
            : ''
        }
      </div>
    `;
  }

  // Módulo 2: Auditoria GD + Minuta de Contestação
  let gdHtml = '';
  if (gd) {
    gdHtml = `
      <div class="module-box">
        <div class="module-head">
          <span>⚡ Auditoria de Geração Distribuída (${escapeHtml(gd.modalidade)})</span>
          <span class="${gd.erro_compensacao_detectado ? 'pill-red' : 'pill-green'}">${gd.erro_compensacao_detectado ? 'Erro de compensação' : 'Regular'}</span>
        </div>
        <div class="mini-kpis">
          <div><small>Injetado no ciclo</small><strong>${Math.round(gd.energia_injetada_kwh)} kWh</strong><span>Medido na fatura</span></div>
          <div><small>Estoque acumulado</small><strong>${Math.round(gd.saldo_acumulado_kwh).toLocaleString('pt-BR')} kWh</strong><span>~${gd.meses_autonomia_creditos} meses de consumo</span></div>
          <div><small>Valor dos créditos</small><strong class="txt-green">${fmtBRL(gd.valor_estoque_creditos_brl)}</strong><span>Em energia acumulada</span></div>
          <div><small>Valor retido no mês</small><strong class="${gd.erro_compensacao_detectado ? 'txt-red' : ''}">${fmtBRL(gd.economia_retida_estimada_brl)}</strong><span>${gd.erro_compensacao_detectado ? 'Passível de contestação' : 'Sem retenção'}</span></div>
        </div>
        ${
          gd.minuta_contestacao
            ? `
          <div class="minuta-box">
            <div class="minuta-head">
              <strong>📝 Minuta Técnica Pronta para Contestação (${escapeHtml(f.concessionaria || 'Concessionária')})</strong>
              <button type="button" class="btn btn-ghost btn-sm" id="copyMinutaBtn">Copiar minuta 📋</button>
            </div>
            <pre id="minutaText">${escapeHtml(gd.minuta_contestacao)}</pre>
          </div>`
            : ''
        }
      </div>
    `;
  }

  // Módulo 3: Grupo A / B2B
  let gaHtml = '';
  if (ga) {
    const ml = ga.mercado_livre || {};
    const cap = ga.banco_capacitores;
    gaHtml = `
      <div class="module-box">
        <div class="module-head">
          <span>🏭 Diagnóstico B2B — Grupo A (Alta/Média Tensão)</span>
          <span class="pill-green">Elegível Mercado Livre</span>
        </div>
        <div class="mini-kpis">
          <div><small>Mercado Livre (mês)</small><strong class="txt-green">${fmtBRL(ml.economia_mensal_min_brl)} – ${fmtBRL(ml.economia_mensal_max_brl)}</strong><span>18% a 30% sem obra</span></div>
          <div><small>Economia anual est.</small><strong class="txt-green">até ${fmtBRL(ml.economia_anual_max_brl)}</strong><span>Portaria MME 50/2022</span></div>
          ${cap ? `<div><small>Multa de reativo</small><strong class="txt-red">${fmtBRL(cap.multa_mensal_brl)}/mês</strong><span>Payback capacitor ~${Math.round(cap.payback_meses)}m</span></div>` : ''}
          ${ga.ultrapassagem_demanda_brl ? `<div><small>Ultrapassagem demanda</small><strong class="txt-red">${fmtBRL(ga.ultrapassagem_demanda_brl)}</strong><span>Ajustar contrato kW</span></div>` : ''}
        </div>
      </div>
    `;
  }

  let histHtml = '';
  if (hist.length >= 3) {
    const maxKwh = Math.max(...hist.map((h) => Number(h.kwh) || 1), 1);
    histHtml = `
      <div class="hist-box">
        <div class="hist-title">Histórico de Consumo (kWh)</div>
        <div class="hist-bars">
          ${hist
            .map((h) => {
              const pct = Math.max(8, Math.round(((Number(h.kwh) || 0) / maxKwh) * 82));
              return `
                <div class="hist-col">
                  <span class="hist-val">${Math.round(h.kwh)}</span>
                  <div class="hist-bar" style="height:${pct}px"></div>
                  <span class="hist-lbl">${escapeHtml(h.mes)}</span>
                </div>`;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  const aiHtml = `
    <div class="ai-box">
      <div class="ai-box-head">
        <span>⚡ Parecer Técnico Gearspark</span>
        <span id="billAiBadge">${data.meta && data.meta.usou_llm_resumo ? `IA Local (${escapeHtml(data.meta.llm_model)})` : 'Refinando com IA local...'}</span>
      </div>
      <p id="billAiText">${escapeHtml(data.parecer_ia || '')}</p>
    </div>
  `;

  billResult.innerHTML = `
    <div class="res-header">
      <h3>${escapeHtml(f.concessionaria || 'Fatura Analisada')} · ${escapeHtml(f.classe_subgrupo || '')}</h3>
      <span class="res-meta">Processado em ${data.meta ? data.meta.tempo_segundos : '—'}s · ${data.whatsapp_enviado ? '✅ Enviado no WhatsApp' : 'Análise instantânea'}</span>
    </div>
    ${kpisHtml}
    ${alertasHtml}
    ${gdHtml}
    ${solarHtml}
    ${gaHtml}
    ${histHtml}
    ${aiHtml}
    <div class="res-actions">
      <button type="button" class="btn btn-primary btn-lg" id="downloadPdfBtn">
        Baixar Relatório Completo em PDF 📄
      </button>
      <a class="btn btn-ghost btn-lg" href="${escapeHtml(data.whatsapp_cta_url || 'https://wa.me/5567981163936')}" target="_blank" rel="noopener noreferrer">
        Falar com Engenheiro no WhatsApp ⚡
      </a>
    </div>
  `;
  billResult.hidden = false;

  const copyBtn = document.getElementById('copyMinutaBtn');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      const txt = document.getElementById('minutaText')?.textContent || '';
      navigator.clipboard.writeText(txt).then(() => {
        copyBtn.textContent = 'Copiado! ✅';
        setTimeout(() => { copyBtn.textContent = 'Copiar minuta 📋'; }, 2500);
      });
    });
  }

  const pdfBtn = document.getElementById('downloadPdfBtn');
  if (pdfBtn) {
    pdfBtn.addEventListener('click', async () => {
      if (!lastBillPayload) return;
      pdfBtn.disabled = true;
      pdfBtn.textContent = 'Gerando PDF...';
      try {
        const resp = await fetch(BILL_PDF_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(lastBillPayload),
        });
        if (!resp.ok) throw new Error('Falha ao gerar PDF');
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `Relatorio_Gearspark_${(lastBillPayload.fatura.uc || 'fatura').replace(/[^0-9A-Za-z]/g, '')}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      } catch (e) {
        alert('Não foi possível gerar o PDF agora. Tente novamente.');
      } finally {
        pdfBtn.disabled = false;
        pdfBtn.textContent = 'Baixar Relatório Completo em PDF 📄';
      }
    });
  }
}

if (billForm) {
  billForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!billFile.files || !billFile.files[0]) {
      billStatus.className = 'analyzer-status error';
      billStatus.textContent = 'Selecione o PDF ou foto da sua conta de energia primeiro.';
      billStatus.hidden = false;
      return;
    }

    billResult.hidden = true;
    billStatus.className = 'analyzer-status';
    billStatus.innerHTML = '<span class="spinner" aria-hidden="true"></span> Lendo sua fatura e calculando os indicadores...';
    billStatus.hidden = false;
    billSubmitBtn.disabled = true;

    const fd = new FormData();
    fd.append('file', billFile.files[0]);
    fd.append('nome', document.getElementById('billNome').value.trim());
    fd.append('whatsapp', document.getElementById('billWhats').value.trim());
    fd.append('enviar_whatsapp', document.getElementById('billSendWa').checked ? 'true' : 'false');
    fd.append('skip_llm', 'true');

    try {
      const resp = await fetch(BILL_API_URL, { method: 'POST', body: fd });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.detail || 'Não foi possível analisar este arquivo.');
      }
      billStatus.hidden = true;
      renderBillResult(data);
      billResult.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

      // Busca o parecer enriquecido na IA local do profbot sem travar a tela
      fetch(BILL_SUMMARY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fatura: data.fatura, analise: data.analise }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((s) => {
          const textEl = document.getElementById('billAiText');
          const badgeEl = document.getElementById('billAiBadge');
          if (s && s.parecer_ia && textEl) {
            textEl.textContent = s.parecer_ia;
            if (lastBillPayload) lastBillPayload.parecer_ia = s.parecer_ia;
            if (badgeEl) badgeEl.textContent = s.usou_llm_resumo ? `IA Local (${s.llm_model})` : 'Motor de Engenharia';
          } else if (badgeEl) {
            badgeEl.textContent = 'Motor de Engenharia';
          }
        })
        .catch(() => {
          const badgeEl = document.getElementById('billAiBadge');
          if (badgeEl) badgeEl.textContent = 'Motor de Engenharia';
        });
    } catch (err) {
      billStatus.className = 'analyzer-status error';
      billStatus.textContent = `⚠️ ${err.message || 'Erro de conexão com o analisador.'}`;
    } finally {
      billSubmitBtn.disabled = false;
    }
  });
}

// Quick Scope Simulator
const SCOPE_DATA = {
  cbm: {
    title: 'Conformidade Elétrica — CBM / NEV',
    normas: 'NBR 5410 + Norma Técnica CBM-MS',
    prazo: '2 a 4 dias úteis após vistoria',
    entregavel: 'Atestado técnico assinado + ART via sistema NEV',
    checklist: 'Quadros, disjuntores, DR, DPS e aterramento',
  },
  spda: {
    title: 'Laudo ou Projeto SPDA + Aterramento',
    normas: 'ABNT NBR 5419 (Partes 1 a 4)',
    prazo: '3 a 5 dias úteis após medição em campo',
    entregavel: 'Laudo com medição ôhmica + análise de risco + ART',
    checklist: 'Captores, descidas, BEP, equipotencialização e malha',
  },
  projeto: {
    title: 'Projeto Elétrico 3D / Multiresidencial',
    normas: 'ABNT NBR 5410 + Padrão Concessionária',
    prazo: '5 a 12 dias úteis conforme metragem',
    entregavel: 'Pranchas, unifilar, memorial, lista de materiais, modelo 3D e ART',
    checklist: 'Planta arquitetônica e previsão de cargas especiais (EV/solar)',
  },
  solar: {
    title: 'Projeto Fotovoltaico & Homologação',
    normas: 'NBR 16690, Lei 14.300 e PRODIST Módulo 3',
    prazo: '3 a 6 dias úteis para protocolo na distribuidora',
    entregavel: 'Projeto completo, parecer de acesso e ART',
    checklist: 'Última fatura de energia + dados do telhado/inversor',
  },
  laudo: {
    title: 'Laudo Técnico Elétrico / Vistoria',
    normas: 'NBR 5410 / NR-10 / NBR 14039',
    prazo: '2 a 5 dias úteis após inspeção',
    entregavel: 'Relatório fotográfico, parecer técnico e ART (CREA-MS 61711)',
    checklist: 'Acesso aos quadros de distribuição e medidor',
  },
  nr10: {
    title: 'Treinamento NR-10 Básico / SEP (EAD)',
    normas: 'NR-10 e Anexo II da NR-1 (MTE)',
    prazo: 'Liberação imediata no portal nr10.gearspark.com.br',
    entregavel: 'Turma isolada por empresa, avaliações e certificado com ART',
    checklist: 'Lista de colaboradores (nome, CPF e e-mail)',
  },
};

const scopeService = document.getElementById('scopeService');
const scopeType = document.getElementById('scopeType');
const scopeSize = document.getElementById('scopeSize');
const scopeGoal = document.getElementById('scopeGoal');
const scopeSizeLabel = document.getElementById('scopeSizeLabel');
const scopeTitle = document.getElementById('scopeTitle');
const scopeDetails = document.getElementById('scopeDetails');
const scopeWaBtn = document.getElementById('scopeWaBtn');

function updateScopeSimulator() {
  if (!scopeService || !scopeTitle || !scopeDetails || !scopeWaBtn) return;
  const key = scopeService.value;
  const info = SCOPE_DATA[key] || SCOPE_DATA.cbm;

  if (key === 'nr10' && scopeSizeLabel && scopeSize.options[0].value.includes('m²')) {
    scopeSizeLabel.textContent = 'Tamanho da turma';
    scopeSize.innerHTML = [
      '1 a 5 colaboradores',
      '6 a 15 colaboradores',
      '16 a 40 colaboradores',
      'Acima de 40 colaboradores',
    ].map((v) => `<option value="${v}">${v}</option>`).join('');
  } else if (key !== 'nr10' && scopeSizeLabel && !scopeSize.options[0].value.includes('m²')) {
    scopeSizeLabel.textContent = 'Área construída aproximada';
    scopeSize.innerHTML = [
      'Até 200 m²',
      '200 a 750 m²',
      '750 a 2.500 m²',
      'Acima de 2.500 m²',
    ].map((v) => `<option value="${v}">${v}</option>`).join('');
  }

  scopeTitle.textContent = info.title;
  scopeDetails.innerHTML = `
    <li><strong>Normas:</strong> ${info.normas}</li>
    <li><strong>Prazo típico:</strong> ${info.prazo}</li>
    <li><strong>Entregável:</strong> ${info.entregavel}</li>
    <li><strong>O que precisamos:</strong> ${info.checklist}</li>
  `;

  const msg = `Olá Gearspark Engenharia (CREA-MS 61711)! Simulei no site:\n• Serviço: *${info.title}*\n• Imóvel/Empresa: ${scopeType.value}\n• Porte: ${scopeSize.value}\n• Objetivo: ${scopeGoal.value}\nGostaria de uma proposta técnica.`;
  scopeWaBtn.href = `https://wa.me/5567981163936?text=${encodeURIComponent(msg)}`;
}

[scopeService, scopeType, scopeSize, scopeGoal].forEach((el) => {
  if (el) el.addEventListener('change', updateScopeSimulator);
});
updateScopeSimulator();

// NR-10 Online Checkout (fatura.gearspark.com.br/api/nr10)
const NR10_API_BASE = 'https://fatura.gearspark.com.br/api/nr10';
const nr10Form = document.getElementById('nr10CheckoutForm');
const nr10Course = document.getElementById('nr10Course');
const nr10Status = document.getElementById('nr10Status');
const nr10PixBox = document.getElementById('nr10PixBox');
const nr10SubmitBtn = document.getElementById('nr10SubmitBtn');
const modeSingleBtn = document.getElementById('modeSingleBtn');
const modeBatchBtn = document.getElementById('modeBatchBtn');
const nr10BatchWrap = document.getElementById('nr10BatchWrap');
const nr10BatchList = document.getElementById('nr10BatchList');
const nr10BatchSummary = document.getElementById('nr10BatchSummary');
const nr10CpfGroup = document.getElementById('nr10CpfGroup');
const nr10CpfInput = document.getElementById('nr10Cpf');
const nr10NomeLabel = document.getElementById('nr10NomeLabel');
const nr10EmailLabel = document.getElementById('nr10EmailLabel');
const nr10WhatsLabel = document.getElementById('nr10WhatsLabel');
let nr10BatchMode = false;

const COURSE_PRICES = { 'nr10-basico': 197, 'nr10-reciclagem': 127, 'nr10-sep': 247 };

function parseBatchLines() {
  if (!nr10BatchList) return [];
  return nr10BatchList.value
    .split('\n')
    .map((ln) => ln.trim())
    .filter(Boolean)
    .map((ln) => {
      const parts = ln.split(/[;,\t]+/).map((p) => p.trim());
      return {
        nome: parts[0] || '',
        cpf: parts[1] || '',
        email: parts[2] || '',
        whatsapp: parts[3] || '',
      };
    });
}

function updateBatchSummary() {
  if (!nr10BatchMode || !nr10BatchSummary || !nr10Course) return;
  const rows = parseBatchLines();
  const unit = COURSE_PRICES[nr10Course.value] || 197;
  nr10BatchSummary.textContent = rows.length
    ? `${rows.length} colaborador(es) detectado(s) · Total: ${fmtBRL(rows.length * unit)}`
    : 'Cole os dados acima (1 por linha) para calcular o total automático.';
}

if (modeSingleBtn && modeBatchBtn && nr10BatchWrap) {
  modeSingleBtn.addEventListener('click', () => {
    nr10BatchMode = false;
    modeSingleBtn.classList.add('active');
    modeBatchBtn.classList.remove('active');
    nr10BatchWrap.hidden = true;
    if (nr10CpfGroup) nr10CpfGroup.hidden = false;
    if (nr10CpfInput) nr10CpfInput.required = true;
    if (nr10NomeLabel) nr10NomeLabel.textContent = 'Nome completo do aluno';
    if (nr10EmailLabel) nr10EmailLabel.textContent = 'E-mail';
    if (nr10WhatsLabel) nr10WhatsLabel.textContent = 'WhatsApp (para receber login e senha)';
  });
  modeBatchBtn.addEventListener('click', () => {
    nr10BatchMode = true;
    modeBatchBtn.classList.add('active');
    modeSingleBtn.classList.remove('active');
    nr10BatchWrap.hidden = false;
    if (nr10CpfGroup) nr10CpfGroup.hidden = true;
    if (nr10CpfInput) nr10CpfInput.required = false;
    if (nr10NomeLabel) nr10NomeLabel.textContent = 'Nome do responsável (RH / Comprador)';
    if (nr10EmailLabel) nr10EmailLabel.textContent = 'E-mail do responsável';
    if (nr10WhatsLabel) nr10WhatsLabel.textContent = 'WhatsApp do responsável (resumo da turma)';
    updateBatchSummary();
  });
  nr10BatchList?.addEventListener('input', updateBatchSummary);
  nr10Course?.addEventListener('change', updateBatchSummary);
}

document.querySelectorAll('.select-course-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (nr10Course) {
      nr10Course.value = btn.dataset.course;
      nr10Form?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
});

let nr10PollTimer = null;
function startNr10Polling(orderId) {
  if (nr10PollTimer) clearInterval(nr10PollTimer);
  nr10PollTimer = setInterval(async () => {
    try {
      const r = await fetch(`${NR10_API_BASE}/order/${encodeURIComponent(orderId)}`);
      if (!r.ok) return;
      const st = await r.json();
      if (st.status === 'provisioned' && nr10PixBox) {
        clearInterval(nr10PollTimer);
        nr10PixBox.innerHTML = `
          <h3 style="color:#22c55e;margin-top:0;">✅ Matrícula Liberada com Sucesso!</h3>
          <p>Seu acesso ao <strong>${escapeHtml(st.course_name)}</strong> já está ativo no Portal EAD e foi enviado no seu WhatsApp.</p>
          <p><strong>Usuário (CPF):</strong> ${escapeHtml(st.username || '')}</p>
          <a class="btn btn-primary btn-lg" href="${escapeHtml(st.moodle_url || 'https://nr10.gearspark.com.br')}" target="_blank" rel="noopener noreferrer">Acessar Portal NR-10 Agora ↗</a>
        `;
      }
    } catch (_) {}
  }, 4000);
}

if (nr10Form) {
  nr10Form.addEventListener('submit', async (e) => {
    e.preventDefault();
    nr10PixBox.hidden = true;
    nr10Status.className = 'analyzer-status';
    nr10Status.innerHTML = '<span class="spinner" aria-hidden="true"></span> Gerando cobrança PIX para sua matrícula...';
    nr10Status.hidden = false;
    nr10SubmitBtn.disabled = true;

    try {
      const payload = {
        course_code: nr10Course.value,
        empresa: document.getElementById('nr10Empresa').value.trim(),
        nome: document.getElementById('nr10Nome').value.trim(),
        cpf: document.getElementById('nr10Cpf').value.trim(),
        email: document.getElementById('nr10Email').value.trim(),
        whatsapp: document.getElementById('nr10Whats').value.trim(),
      };
      if (nr10BatchMode) {
        const alunos = parseBatchLines();
        if (!alunos.length) throw new Error('Cole pelo menos 1 colaborador na lista.');
        payload.alunos = alunos;
      }
      const resp = await fetch(`${NR10_API_BASE}/order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || 'Erro ao gerar pedido.');

      nr10Status.hidden = true;
      nr10PixBox.innerHTML = `
        <h3 style="margin-top:0;">Pague com PIX — ${fmtBRL(data.amount)}</h3>
        <p style="color:var(--text-muted);margin:0;">Pedido <strong>${escapeHtml(data.order_id)}</strong> · ${escapeHtml(data.course_name)}</p>
        <img src="data:image/png;base64,${data.qr_code_base64}" alt="QR Code PIX NR-10" />
        <div class="pix-code" id="nr10PixCode">${escapeHtml(data.qr_code)}</div>
        <button type="button" class="btn btn-primary" id="copyNr10PixBtn">Copiar Código PIX 📋</button>
        <p style="font-size:0.84rem;color:var(--text-muted);margin-top:14px;">
          <span class="spinner" aria-hidden="true" style="width:13px;height:13px;vertical-align:middle;margin-right:6px;"></span>
          Aguardando confirmação do pagamento... Assim que compensar, seu acesso é liberado automaticamente aqui e no WhatsApp.
        </p>
      `;
      nr10PixBox.hidden = false;

      document.getElementById('copyNr10PixBtn')?.addEventListener('click', (ev) => {
        navigator.clipboard.writeText(data.qr_code).then(() => {
          ev.target.textContent = 'Código PIX Copiado! ✅';
          setTimeout(() => { ev.target.textContent = 'Copiar Código PIX 📋'; }, 2500);
        });
      });

      startNr10Polling(data.order_id);
    } catch (err) {
      nr10Status.className = 'analyzer-status error';
      nr10Status.textContent = `⚠️ ${err.message || 'Erro ao processar pedido.'}`;
    } finally {
      nr10SubmitBtn.disabled = false;
    }
  });
}

// Certificate Validator (/validar-certificado)
const certForm = document.getElementById('certValidateForm');
const certCodeInput = document.getElementById('certCodeInput');
const certStatus = document.getElementById('certStatus');
const certResult = document.getElementById('certResult');

async function validateCertificateCode(code) {
  if (!certStatus || !certResult) return;
  certResult.hidden = true;
  certStatus.className = 'analyzer-status';
  certStatus.innerHTML = '<span class="spinner" aria-hidden="true"></span> Consultando base oficial do Portal NR-10...';
  certStatus.hidden = false;
  try {
    const r = await fetch(`${NR10_API_BASE}/certificate/${encodeURIComponent(code.trim())}`);
    const data = await r.json();
    if (!r.ok) throw new Error(data.detail || 'Certificado não encontrado.');
    certStatus.hidden = true;
    certResult.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <h3 style="margin:0;color:${data.expired ? '#f59e0b' : '#22c55e'};">
          ${data.expired ? '⚠️ Certificado Vencido (Reciclagem necessária)' : '✅ Certificado Autêntico e Válido'}
        </h3>
        <span class="${data.expired ? 'pill-red' : 'pill-green'}">Código: ${escapeHtml(data.code)}</span>
      </div>
      <p style="margin:4px 0;"><strong>Aluno:</strong> ${escapeHtml(data.student_name)}</p>
      <p style="margin:4px 0;"><strong>Curso:</strong> ${escapeHtml(data.course_name)}</p>
      <p style="margin:4px 0;"><strong>Emitido em:</strong> ${escapeHtml(data.issued_at)} · <strong>Válido até:</strong> ${escapeHtml(data.valid_until)}</p>
      <p style="margin:4px 0;color:var(--text-muted);font-size:0.85rem;"><strong>Emissor:</strong> ${escapeHtml(data.issuer)}</p>
    `;
    certResult.hidden = false;
  } catch (err) {
    certStatus.className = 'analyzer-status error';
    certStatus.textContent = `❌ ${err.message || 'Certificado não encontrado.'}`;
  }
}

if (certForm && certCodeInput) {
  certForm.addEventListener('submit', (e) => {
    e.preventDefault();
    validateCertificateCode(certCodeInput.value);
  });
  const urlCode = new URLSearchParams(window.location.search).get('code');
  if (urlCode) {
    certCodeInput.value = urlCode;
    validateCertificateCode(urlCode);
  }
}

// NBR 5410 Auditor (/auditor-nbr5410)
const NBR_API_BASE = 'https://proj.gearspark.com.br/api/v1';
const nbrForm = document.getElementById('nbrUploadForm');
const nbrFile = document.getElementById('nbrFile');
const nbrFileLabel = document.getElementById('nbrFileLabel');
const nbrStatus = document.getElementById('nbrStatus');
const nbrResult = document.getElementById('nbrResult');
const nbrDemoBtn = document.getElementById('nbrDemoBtn');
let lastNbrPayload = null;

if (nbrFile && nbrFileLabel) {
  nbrFile.addEventListener('change', () => {
    if (nbrFile.files?.[0]) nbrFileLabel.textContent = `Planilha selecionada: ${nbrFile.files[0].name}`;
  });
}

function renderNbrResult(audit, reqForZip) {
  lastNbrPayload = reqForZip;
  const rows = (audit.circuitos || [])
    .map(
      (c) => `
      <tr>
        <td><strong>${escapeHtml(c.id)}</strong></td>
        <td>${escapeHtml(c.descricao)}</td>
        <td>${escapeHtml(c.fase_atribuida)}</td>
        <td>${Math.round(c.potencia_va)} VA</td>
        <td>${c.corrente_projeto_ib_a} A</td>
        <td>${c.secao_adotada_mm2} mm²</td>
        <td>${c.disjuntor_adotado_a} A</td>
        <td>${c.queda_tensao_percent}%</td>
        <td class="${c.conforme ? 'td-green' : 'txt-red'}">${c.conforme ? 'OK' : 'REVISAR'}</td>
      </tr>`
    )
    .join('');

  const viols = [];
  (audit.alertas_quadro || []).forEach((a) => viols.push(`<div class="alert-item critico"><strong>QGBT</strong><p>${escapeHtml(a)}</p></div>`));
  (audit.circuitos || []).forEach((c) => {
    if (!c.conforme) {
      viols.push(`<div class="alert-item critico"><strong>${escapeHtml(c.id)} — ${escapeHtml(c.descricao)}</strong><p>${escapeHtml(c.violacoes.join(' '))}</p></div>`);
    }
  });

  const trechos = audit.trechos || [];
  const trechosRows = trechos
    .map((t) => {
      const label = escapeHtml(t.trecho || t.nome || `${t.from_label || t.from_uid || ''} → ${t.to_label || t.to_uid || ''}`);
      const diam = escapeHtml(String(t.diametro_mm ?? 20));
      const fiacaoRaw = typeof t.fiacao === 'string' && t.fiacao
        ? t.fiacao
        : (typeof t.fios_resumo === 'string' && t.fios_resumo
          ? t.fios_resumo
          : (Array.isArray(t.fios) ? t.fios.join(', ') : '—'));
      const fiacao = escapeHtml(fiacaoRaw);
      const fca = escapeHtml(t.fca !== undefined && t.fca !== null ? String(t.fca) : '—');
      const occ = Number(t.ocupacao_percent ?? 0);
      const status = String(t.status || 'ok');
      let badgeHtml = `<span class="pill-green">${occ}%</span>`;
      if (status === 'atencao') {
        badgeHtml = `<span style="display:inline-block;padding:2px 9px;border-radius:999px;font-size:0.75rem;font-weight:700;background:rgba(245,158,11,0.18);color:#f59e0b;border:1px solid rgba(245,158,11,0.35);">${occ}%</span>`;
      } else if (status === 'bloqueado') {
        badgeHtml = `<span class="pill-red">${occ}% ⚠</span>`;
      }
      const upgradeBtn = status === 'bloqueado'
        ? `<button type="button" class="btn btn-ghost btn-sm upgrade-conduit-btn" data-from="${escapeHtml(t.from_uid || '')}" data-to="${escapeHtml(t.to_uid || '')}" title="Aumentar diâmetro do eletroduto e reauditar">↑ Ø</button>`
        : '—';
      return `
        <tr>
          <td><strong>${label}</strong></td>
          <td>Ø ${diam} mm</td>
          <td>${fiacao}</td>
          <td>${fca}</td>
          <td>${badgeHtml}</td>
          <td>${upgradeBtn}</td>
        </tr>`;
    })
    .join('');

  const trechosHtml = trechos.length
    ? `
    <div class="module-box" style="margin-top:14px;">
      <div class="module-head"><span>Trechos de Eletroduto, Fiação &amp; Ocupação (NBR 5410)</span></div>
      <div class="table-wrap">
        <table class="proj-table">
          <thead><tr><th>Trecho</th><th>Ø (mm)</th><th>Fiação (F/N/T/R)</th><th>FCA</th><th>Ocupação (%)</th><th>Ação</th></tr></thead>
          <tbody>${trechosRows}</tbody>
        </table>
      </div>
    </div>`
    : '';

  const bloqueadoOcupacao = Boolean(audit.bloqueado_ocupacao);
  const bloqueioHtml = bloqueadoOcupacao
    ? `<div class="alert-item critico" style="margin-top:12px;"><strong>Exportação bloqueada — Ocupação de eletroduto acima do limite NBR 5410</strong><p>Corrija o diâmetro (clique em <b>↑ Ø</b> na tabela de trechos acima) antes de exportar o pacote ZIP.</p></div>`
    : '';

  nbrResult.innerHTML = `
    <div class="res-header">
      <h3>${escapeHtml(audit.nome_projeto)}</h3>
      <span class="${audit.conforme_geral ? 'pill-green' : 'pill-red'}">${audit.conforme_geral ? '100% Conforme NBR 5410' : 'Pendências encontradas'}</span>
    </div>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Potência / Demanda</div><div class="kpi-value">${Math.round(audit.potencia_total_va)} VA</div><div class="kpi-sub">Demanda est.: ${audit.demanda_estimada_kva} kVA</div></div>
      <div class="kpi-card"><div class="kpi-label">Geral / Alimentador</div><div class="kpi-value">${audit.disjuntor_geral_sugerido_a} A</div><div class="kpi-sub">Cabo ${audit.alimentador_sugerido_mm2} mm²</div></div>
      <div class="kpi-card"><div class="kpi-label">Desequilíbrio Fases</div><div class="kpi-value">${audit.desequilibrio_max_percent}%</div><div class="kpi-sub">${(audit.balanceamento_fases || []).map((b) => `${escapeHtml(b.fase)}: ${Math.round(b.potencia_va)}VA`).join(' · ')}</div></div>
      <div class="kpi-card"><div class="kpi-label">Norma Aplicada</div><div class="kpi-value" style="font-size:0.95rem;">NBR 5410</div><div class="kpi-sub">${escapeHtml(audit.norm_version)}</div></div>
    </div>
    ${viols.length ? `<div class="alerts-stack">${viols.join('')}</div>` : ''}
    <div class="module-box">
      <div class="module-head"><span>Quadro de Cargas Auditado</span></div>
      <div class="table-wrap">
        <table class="proj-table">
          <thead><tr><th>Circ.</th><th>Descrição</th><th>Fase</th><th>Potência</th><th>Ib</th><th>Cabo</th><th>Disj.</th><th>ΔV</th><th>Status</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
    ${trechosHtml}
    ${bloqueioHtml}
    <div class="res-actions">
      <button type="button" class="btn btn-primary btn-lg" id="nbrExportZipBtn" ${bloqueadoOcupacao ? 'disabled title="Corrija o diâmetro dos trechos bloqueados antes de exportar"' : ''}>Baixar Pacote .ZIP (DXF Unifilar + BOM Excel + Memorial PDF) 📦</button>
    </div>
  `;
  nbrResult.hidden = false;

  nbrResult.querySelectorAll('.upgrade-conduit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (typeof window.upgradeConduitAndReaudit === 'function') {
        window.upgradeConduitAndReaudit(btn.dataset.from, btn.dataset.to);
      }
    });
  });

  document.getElementById('nbrExportZipBtn')?.addEventListener('click', async (ev) => {
    const btn = ev.target;
    btn.disabled = true;
    btn.textContent = 'Gerando DXF + BOM + PDF...';
    try {
      const r = await fetch(`${NBR_API_BASE}/export-zip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lastNbrPayload),
      });
      if (!r.ok) throw new Error('Falha ao gerar pacote');
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'projeto_nbr5410_bundle.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert('Erro ao exportar pacote ZIP.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Baixar Pacote .ZIP (DXF Unifilar + BOM Excel + Memorial PDF) 📦';
    }
  });
}

if (nbrDemoBtn) {
  nbrDemoBtn.addEventListener('click', async () => {
    const demoReq = {
      nome_projeto: document.getElementById('nbrProjName')?.value.trim() || 'Condomínio 4 Casas — Unidade 01',
      tipo_fornecimento: document.getElementById('nbrSupply')?.value || 'TRIFASICO',
      possui_dps_qgbt: true,
      circuitos: [
        { id: 'C1', descricao: 'Iluminação Social', tipo: 'iluminacao', potencia_va: 600, tensao_v: 127, fases: 'F+N', comprimento_m: 18, circuitos_agrupados: 2, possui_dr: false },
        { id: 'C2', descricao: 'TUG Cozinha (sem DR)', tipo: 'tug', area_molhada: true, potencia_va: 1800, tensao_v: 127, fases: 'F+N', comprimento_m: 14, circuitos_agrupados: 3, possui_dr: false },
        { id: 'C3', descricao: 'Chuveiro Suíte 5500W', tipo: 'tue', area_molhada: true, potencia_va: 5500, fator_potencia: 1.0, tensao_v: 220, fases: '2F', comprimento_m: 16, circuitos_agrupados: 2, possui_dr: true },
        { id: 'C4', descricao: 'Ar Split 12000 BTU', tipo: 'tue', area_molhada: false, potencia_va: 1400, fator_potencia: 0.92, tensao_v: 220, fases: '2F', comprimento_m: 20, circuitos_agrupados: 2, possui_dr: false },
      ],
    };
    nbrResult.hidden = true;
    nbrStatus.className = 'analyzer-status';
    nbrStatus.innerHTML = '<span class="spinner" aria-hidden="true"></span> Calculando NBR 5410...';
    nbrStatus.hidden = false;
    try {
      const r = await fetch(`${NBR_API_BASE}/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(demoReq),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.detail || 'Erro na auditoria');
      nbrStatus.hidden = true;
      renderNbrResult(data, demoReq);
    } catch (err) {
      nbrStatus.className = 'analyzer-status error';
      nbrStatus.textContent = `⚠️ ${err.message}`;
    }
  });
}

if (nbrForm) {
  nbrForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!nbrFile?.files?.[0]) {
      nbrStatus.className = 'analyzer-status error';
      nbrStatus.textContent = 'Selecione uma planilha .xlsx ou clique em "Testar com Exemplo Real".';
      nbrStatus.hidden = false;
      return;
    }
    nbrResult.hidden = true;
    nbrStatus.className = 'analyzer-status';
    nbrStatus.innerHTML = '<span class="spinner" aria-hidden="true"></span> Auditando planilha pela NBR 5410...';
    nbrStatus.hidden = false;
    const fd = new FormData();
    fd.append('file', nbrFile.files[0]);
    try {
      const projName = encodeURIComponent(document.getElementById('nbrProjName')?.value.trim() || 'Projeto Planilha');
      const r = await fetch(`${NBR_API_BASE}/audit-xlsx?nome_projeto=${projName}`, { method: 'POST', body: fd });
      const data = await r.json();
      if (!r.ok) throw new Error(data.detail || 'Erro ao ler planilha.');
      nbrStatus.hidden = true;
      const reqZip = {
        nome_projeto: data.nome_projeto,
        tipo_fornecimento: data.tipo_fornecimento,
        possui_dps_qgbt: true,
        circuitos: (data.circuitos || []).map((c) => ({
          id: c.id, descricao: c.descricao, tipo: c.tipo, ambiente: c.ambiente,
          area_molhada: c.area_molhada, potencia_va: c.potencia_va, tensao_v: c.tensao_v,
          fases: c.fases, secao_informada_mm2: c.secao_adotada_mm2, disjuntor_informado_a: c.disjuntor_adotado_a,
          possui_dr: c.possui_dr,
        })),
      };
      renderNbrResult(data, reqZip);
    } catch (err) {
      nbrStatus.className = 'analyzer-status error';
      nbrStatus.textContent = `⚠️ ${err.message}`;
    }
  });
}

// Scroll reveal
if ('IntersectionObserver' in window) {
  const obs = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        obs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1 });
  document.querySelectorAll('.reveal').forEach((el) => obs.observe(el));
} else {
  document.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
}
