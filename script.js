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
  const f = data.fatura || {};
  const a = data.analise || {};
  const r = a.resumo_numerico || {};
  const alertas = a.alertas || [];
  const hist = (f.historico_13m || []).slice(0, 12).reverse();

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
    ${histHtml}
    ${aiHtml}
    <div class="res-actions">
      <a class="btn btn-primary btn-lg" href="${escapeHtml(data.whatsapp_cta_url || 'https://wa.me/5567981163936')}" target="_blank" rel="noopener noreferrer">
        Falar com Engenheiro sobre este diagnóstico ⚡
      </a>
    </div>
  `;
  billResult.hidden = false;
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
