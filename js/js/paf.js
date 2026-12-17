// =============================================================================
// js/paf.js — 對外報價單（安全列印 PDF 模式）與內部簽呈 PAF Word (.doc) 生成器
// =============================================================================

import { ctx, fmt, fmtDec, fmtCurrency, formatTaiwanFold, escapeHtml, showToast, markDirty } from './state.js?v=3.2.3';
import { computeFinancialMetrics } from './calc.js?v=3.2.3';

// 渲染對外安全報價單（隱藏所有內部履約成本、委外底價、No-show 與真實毛利率）
export function renderExternalDocument(m) {
  const docEl = document.getElementById('external-document');
  if (!docEl) return;
  const s = ctx.state;
  const ext = s.extQuoteConfig || {};
  const activeItems = m.itemBreakdowns.filter(b => b.packQty > 0);
  const quoteDate = new Date().toLocaleDateString('zh-TW');
  const validUntil = new Date(Date.now() + (Number(ext.validDays) || 14) * 86400000).toLocaleDateString('zh-TW');

  const rowsHtml = activeItems.length === 0
    ? `<tr><td colspan="7" class="py-10 text-center text-slate-400">尚未選擇任何騎乘券規格與數量。</td></tr>`
    : activeItems.map((b, i) => `
        <tr class="border-b border-slate-200">
          <td class="py-3 px-3 text-center text-slate-500">${i + 1}</td>
          <td class="py-3 px-3 font-bold text-slate-900">${escapeHtml(b.title)}</td>
          <td class="py-3 px-3 text-slate-600">${b.packSize > 1 ? `單張 $${fmt(b.unitFace)} × ${b.packSize} 張/套` : `單張面額 $${fmt(b.unitFace)}`}</td>
          <td class="py-3 px-3 text-right font-semibold">${fmt(b.packQty)} ${b.packSize > 1 ? '套' : '張'}</td>
          <td class="py-3 px-3 text-right text-slate-600">${fmt(b.singleTickets)} 張</td>
          <td class="py-3 px-3 text-right">$${fmt(b.packFace)}</td>
          <td class="py-3 px-3 text-right font-bold text-slate-900">$${fmt(b.listSubtotal)}</td>
        </tr>
      `).join('');

  const termsLines = String(ext.termsText || '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => `<div class="leading-relaxed">${escapeHtml(l)}</div>`)
    .join('');

  docEl.innerHTML = `
    <div class="space-y-6 text-slate-800">
      <!-- Header -->
      <div class="flex flex-wrap items-start justify-between gap-4 pb-5 border-b-2 border-slate-900">
        <div>
          <div class="text-emerald-700 font-extrabold text-sm tracking-wide">WeMo Scooter 威摩科技股份有限公司</div>
          <h2 class="text-2xl font-black text-slate-900 mt-1">企業騎乘券採購報價單</h2>
          <p class="text-xs text-slate-500 mt-1">報價日期：${quoteDate} ｜ 報價有效期限至：${validUntil}</p>
        </div>
        <div class="text-xs sm:text-right space-y-1 bg-slate-50 px-4 py-3 rounded-xl border border-slate-200">
          <div>專案名稱：<strong class="text-slate-900">${escapeHtml(s.projectName || '企業騎乘券採購案')}</strong></div>
          <div>採購企業：<strong class="text-slate-900">${escapeHtml(s.clientName || '—')}</strong></div>
          <div>票券效期：<strong class="text-slate-900">${escapeHtml(s.startDate || '依約定')} ～ ${escapeHtml(s.endDate || '依約定')}</strong></div>
          <div>交付形式：<strong class="text-slate-900">${escapeHtml(ext.deliveryMethod || '電子序號檔')}</strong></div>
          ${s.handlerName ? `<div>業務承辦：<strong class="text-slate-900">${escapeHtml(s.handlerName)}</strong></div>` : ''}
        </div>
      </div>

      <!-- Items Table -->
      <div class="overflow-x-auto">
        <table class="w-full text-xs text-left border-collapse tabular-nums">
          <thead>
            <tr class="bg-slate-100 border-y border-slate-300 font-bold text-slate-700">
              <th class="py-2.5 px-3 text-center w-12">項次</th>
              <th class="py-2.5 px-3">票券品項名稱</th>
              <th class="py-2.5 px-3">面額規格</th>
              <th class="py-2.5 px-3 text-right">採購數量</th>
              <th class="py-2.5 px-3 text-right">總發行張數</th>
              <th class="py-2.5 px-3 text-right">單位牌價</th>
              <th class="py-2.5 px-3 text-right">牌價小計</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>

      <!-- Totals Box -->
      <div class="flex flex-col sm:flex-row items-start justify-between gap-6 pt-2 print-break-inside-avoid">
        <div class="flex-1 text-xs space-y-2">
          <div class="font-bold text-slate-900">💳 付款與開票條件</div>
          <p class="text-slate-600 leading-relaxed">${escapeHtml(ext.paymentTerms || '簽約確認後開立統一發票，發票開立後 30 日內匯款完成。')}</p>
        </div>
        <div class="w-full sm:w-84 bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-2 text-xs tabular-nums shrink-0">
          <div class="flex justify-between text-slate-600">
            <span>採購牌價總計（總發行 ${fmt(m.totalSingleTickets)} 張）</span>
            <span class="font-semibold">$${fmt(m.listPrice)}</span>
          </div>
          <div class="flex justify-between text-rose-600">
            <span>企業專案優惠（${m.discountPct > 0 ? `${m.discountPct}% OFF / ${formatTaiwanFold(m.discountPct)}` : '無折扣'}）</span>
            <span class="font-semibold">-$${fmt(m.discountAmount)}</span>
          </div>
          <div class="flex justify-between pt-2 border-t border-slate-200 text-slate-700 font-semibold">
            <span>專案優惠價（未稅）</span>
            <span>$${fmt(m.ticketRevenueUntaxed)}</span>
          </div>
          <div class="flex justify-between text-slate-500">
            <span>營業稅（${Math.round(m.taxRate * 100)}%）</span>
            <span>$${fmt(m.taxAmount)}</span>
          </div>
          <div class="flex justify-between font-black text-emerald-700 text-base pt-2 border-t-2 border-slate-300">
            <span>專案應付總計（含稅）</span>
            <span>NT$ ${fmt(m.ticketRevenue)}</span>
          </div>
        </div>
      </div>

      <!-- Terms -->
      <div class="bg-slate-50/80 rounded-xl border border-slate-200 p-4 space-y-1.5 text-xs text-slate-600 print-break-inside-avoid">
        <div class="font-bold text-slate-900 mb-1">📌 票券使用規範與注意事項</div>
        ${termsLines}
      </div>

      <!-- Signature Block -->
      <div class="grid grid-cols-2 gap-8 pt-6 print-break-inside-avoid text-xs">
        <div class="border border-slate-300 rounded-xl p-4 space-y-8">
          <div class="font-bold text-slate-900 border-b border-slate-200 pb-2">採購企業確認簽章（甲方）</div>
          <div class="space-y-2 text-slate-500 pt-4">
            <div>公司名稱：${escapeHtml(s.clientName || '________________________')}</div>
            <div>授權代表簽章：</div>
            <div>日期：　　　年　　　月　　　日</div>
          </div>
        </div>
        <div class="border border-slate-300 rounded-xl p-4 space-y-8">
          <div class="font-bold text-slate-900 border-b border-slate-200 pb-2">威摩科技股份有限公司（乙方）</div>
          <div class="space-y-2 text-slate-500 pt-4">
            <div>承辦窗口：${escapeHtml(s.handlerName || '________________________')}</div>
            <div>公司簽章：</div>
            <div>日期：　　　年　　　月　　　日</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function updateExtQuoteField(field, val) {
  if (!ctx.state.extQuoteConfig) ctx.state.extQuoteConfig = {};
  ctx.state.extQuoteConfig[field] = field === 'validDays' ? Math.max(1, Number(val) || 14) : val;
  markDirty();
  renderExternalDocument(computeFinancialMetrics());
}

// =============================================================================
// INTERNAL PAF (Project Approval Form) MODAL & WORD (.DOC) GENERATOR
// =============================================================================
export function openPafModal() {
  const s = ctx.state;
  const rawName = (s.projectName || '未命名騎乘券專案').trim();
  const prefixedName = rawName.startsWith('票券_') ? rawName : `票券_${rawName}`;

  ctx.pafDraft = {
    projectName: prefixedName,
    handlerName: s.handlerName || '',
    clientName: s.clientName || '',
    schedule: `${s.startDate || '待定'} ~ ${s.endDate || '待定'}`,
    objective: s.objective || '拓展 WeMo 企業騎乘券採購營收與會員騎乘活躍度',
    deliveryMethod: s.extQuoteConfig?.deliveryMethod || '電子序號檔（Excel 加密交付）',
    poLink: '',
  };

  renderPafModalContent();
  const m = document.getElementById('modal-paf-generator');
  if (m) { m.classList.remove('hidden'); m.classList.add('flex'); }
}

export function closePafModal() {
  const m = document.getElementById('modal-paf-generator');
  if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
}

export function updatePafDraftField(field, val) {
  if (!ctx.pafDraft) return;
  ctx.pafDraft[field] = val;
  if (field === 'handlerName') { ctx.state.handlerName = val; markDirty(); }
  if (field === 'objective') { ctx.state.objective = val; markDirty(); }
}

function renderPafModalContent() {
  const d = ctx.pafDraft;
  if (!d) return;
  const m = computeFinancialMetrics();

  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
  setVal('paf-project-name', d.projectName);
  setVal('paf-handler-name', d.handlerName);
  setVal('paf-client-name', d.clientName);
  setVal('paf-schedule', d.schedule);
  setVal('paf-objective', d.objective);
  setVal('paf-delivery', d.deliveryMethod);
  setVal('paf-po-link', d.poLink);

  const summaryEl = document.getElementById('paf-financial-cards');
  if (summaryEl) {
    summaryEl.innerHTML = `
      <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
        <div class="text-[11px] text-slate-500">實付成交價（含稅）</div>
        <div class="text-base font-extrabold text-slate-900 mt-0.5">${fmtCurrency(m.ticketRevenue)}</div>
        <div class="text-[10px] text-slate-400">未稅 ${fmtCurrency(m.ticketRevenueUntaxed)} ｜ ${formatTaiwanFold(m.discountPct)}</div>
      </div>
      <div class="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
        <div class="text-[11px] text-amber-800 font-semibold">🏢 WeMo 內部總成本</div>
        <div class="text-base font-extrabold text-amber-800 mt-0.5">${fmtCurrency(m.totalInternalCost)}</div>
        <div class="text-[10px] text-amber-700">總發行 ${fmt(m.totalSingleTickets)} 張（NS ${fmtDec(m.effectiveNoshowRate, 1)}%）</div>
      </div>
      <div class="p-3 rounded-xl bg-rose-50/70 border border-rose-200">
        <div class="text-[11px] text-rose-700 font-semibold">💸 委外廠商實支</div>
        <div class="text-base font-extrabold text-rose-600 mt-0.5">${fmtCurrency(m.totalExternalCost)}</div>
        <div class="text-[10px] text-rose-700">現金留存 ${fmtCurrency(m.netCashRetention)}</div>
      </div>
      <div class="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200">
        <div class="text-[11px] text-emerald-800 font-semibold">${m.isV2 ? '實際結算真實毛利' : '預估真實總毛利'}</div>
        <div class="text-base font-extrabold text-emerald-700 mt-0.5">${fmtCurrency(m.realTotalProfit)} (${fmtDec(m.realMarginRate, 1)}%)</div>
        <div class="text-[10px] text-emerald-700">帳面保底 ${fmtCurrency(m.baseProfit)} (${fmtDec(m.baseMarginRate, 1)}%)</div>
      </div>
    `;
  }

  const tbody = document.getElementById('paf-preview-tbody');
  if (tbody) {
    const active = m.itemBreakdowns.filter(b => b.packQty > 0);
    tbody.innerHTML = active.map((b, i) => `
      <tr>
        <td class="py-2 px-3">${i + 1}</td>
        <td class="py-2 px-3 font-semibold text-slate-900">${escapeHtml(b.title)}</td>
        <td class="py-2 px-3 text-right">$${fmt(b.unitFace)} × ${b.packSize}</td>
        <td class="py-2 px-3 text-right">${fmt(b.packQty)} ${b.packSize > 1 ? '套' : '張'}</td>
        <td class="py-2 px-3 text-right">${fmt(b.singleTickets)} 張</td>
        <td class="py-2 px-3 text-right font-semibold">$${fmt(b.listSubtotal)}</td>
        <td class="py-2 px-3 text-right text-amber-800">$${fmt(b.itemFulfillCost)}</td>
      </tr>
    `).join('');
  }
}

export function downloadVoucherPafWordDoc() {
  const d = ctx.pafDraft || {};
  const s = ctx.state;
  const m = computeFinancialMetrics();
  const activeItems = m.itemBreakdowns.filter(b => b.packQty > 0);
  const attNames = (s.attachments || []).map(a => a.name).join('、');

  const poHtml = d.poLink
    ? `<a href="${escapeHtml(d.poLink)}">${escapeHtml(d.poLink)}</a>`
    : `<span style="color:#dc2626;font-weight:bold;">【請補上客戶採購單／委刊合約雲端連結】</span>`;

  const extraRowsHtml = m.extraCostBreakdown.length === 0
    ? `<tr><td colspan="4" style="padding:6px 8px;border:1px solid #cbd5e1;color:#64748b;text-align:center;">無額外內部或委外廠商費用項目（僅計入 WeMo 內部騎乘履約成本）</td></tr>`
    : m.extraCostBreakdown.map(c => `
        <tr>
          <td style="padding:6px 8px;border:1px solid #cbd5e1;font-weight:bold;color:${c.isExternal ? '#be123c' : '#92400e'};">${c.isExternal ? '💸 委外廠商實支（需對外付款）' : '🏢 WeMo 內部成本'}</td>
          <td style="padding:6px 8px;border:1px solid #cbd5e1;">${escapeHtml(c.name)}</td>
          <td style="padding:6px 8px;border:1px solid #cbd5e1;">${escapeHtml(c.vendorName || '—')}</td>
          <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-weight:bold;">$${fmt(c.amount)}</td>
        </tr>
      `).join('');

  let v2CompareHtml = '';
  if (s.stage === 'v2' && s.v1Snapshot) {
    const v1 = s.v1Snapshot;
    v2CompareHtml = `
      <h3 style="font-size:13pt;color:#0f172a;margin-top:18px;margin-bottom:6px;">四、階段 2（V2）到期實際兌換與結算對照表</h3>
      <table style="width:100%;border-collapse:collapse;font-size:10pt;">
        <thead>
          <tr style="background:#e0f2fe;">
            <th style="padding:7px 8px;border:1px solid #94a3b8;text-align:left;">對照指標</th>
            <th style="padding:7px 8px;border:1px solid #94a3b8;text-align:right;">V1 報價預估基準</th>
            <th style="padding:7px 8px;border:1px solid #94a3b8;text-align:right;">V2 實際兌換結算</th>
            <th style="padding:7px 8px;border:1px solid #94a3b8;text-align:right;">差異（實際 - 預估）</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;">No-show 未兌換過期率</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">${fmtDec(v1.v1NoshowRate, 1)}%</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-weight:bold;">${fmtDec(m.effectiveNoshowRate, 1)}%</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">${m.effectiveNoshowRate - v1.v1NoshowRate >= 0 ? '+' : ''}${fmtDec(m.effectiveNoshowRate - v1.v1NoshowRate, 1)}%</td>
          </tr>
          <tr>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;">WeMo 內部總成本 (含稅)</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">$${fmt(v1.totalInternalCost)}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-weight:bold;">$${fmt(m.totalInternalCost)}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">$${fmt(m.totalInternalCost - v1.totalInternalCost)}</td>
          </tr>
          <tr>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;">委外廠商實支總額 (含稅)</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">$${fmt(v1.totalExternalCost)}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-weight:bold;">$${fmt(m.totalExternalCost)}</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">$${fmt(m.totalExternalCost - v1.totalExternalCost)}</td>
          </tr>
          <tr style="background:#f0fdf4;">
            <td style="padding:6px 8px;border:1px solid #cbd5e1;font-weight:bold;">營運真實總毛利 / 毛利率</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">$${fmt(v1.realTotalProfit)} (${fmtDec(v1.realMarginRate, 1)}%)</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-weight:bold;color:#047857;">$${fmt(m.realTotalProfit)} (${fmtDec(m.realMarginRate, 1)}%)</td>
            <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-weight:bold;">$${fmt(m.realTotalProfit - v1.realTotalProfit)}</td>
          </tr>
        </tbody>
      </table>
    `;
  }

  const wordHtml = `\ufeff
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(d.projectName || 'PAF')}</title>
  <style>
    body { font-family: 'Microsoft JhengHei', 'PingFang TC', sans-serif; color: #1e293b; line-height: 1.45; }
    table { border-collapse: collapse; width: 100%; }
  </style>
</head>
<body>
  <h2 style="font-size:16pt;color:#0f172a;margin-bottom:4px;">WeMo Scooter 專案核准簽呈 PAF（企業騎乘券採購）</h2>
  <p style="font-size:9.5pt;color:#64748b;margin-top:0;">產出日期：${new Date().toLocaleDateString('zh-TW')} ｜ 目前階段：${s.stage === 'v2' ? (s.v2Finalized ? 'V2 最終結算定案' : 'V2 兌換結算中') : 'V1 報價估算'}</p>

  <h3 style="font-size:13pt;color:#0f172a;margin-top:14px;margin-bottom:6px;">一、專案基本資訊</h3>
  <table style="width:100%;border-collapse:collapse;font-size:10pt;">
    <tr>
      <td style="width:22%;padding:7px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">專案名稱</td>
      <td style="width:78%;padding:7px 10px;border:1px solid #cbd5e1;font-weight:bold;">${escapeHtml(d.projectName)}</td>
    </tr>
    <tr>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">合作對象（採購企業）</td>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;">${escapeHtml(d.clientName || '【請補上採購企業全稱】')}</td>
    </tr>
    <tr>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">承辦人</td>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;">${escapeHtml(d.handlerName || '【請補上承辦人姓名】')}</td>
    </tr>
    <tr>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">專案目的 Objective</td>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;">${escapeHtml(d.objective)}</td>
    </tr>
    <tr>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">票券效期起訖 / 交付方式</td>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;">${escapeHtml(d.schedule)} ｜ ${escapeHtml(d.deliveryMethod)}</td>
    </tr>
    <tr>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">採購單 / 合約與附件</td>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;">${poHtml}${attNames ? `<br><span style="font-size:9pt;color:#475569;">平台已掛載附件：${escapeHtml(attNames)}</span>` : ''}</td>
    </tr>
  </table>

  <h3 style="font-size:13pt;color:#0f172a;margin-top:18px;margin-bottom:6px;">二、騎乘券採購規格明細表</h3>
  <table style="width:100%;border-collapse:collapse;font-size:10pt;">
    <thead>
      <tr style="background:#f1f5f9;">
        <th style="padding:7px 8px;border:1px solid #94a3b8;text-align:center;">項次</th>
        <th style="padding:7px 8px;border:1px solid #94a3b8;text-align:left;">品項名稱</th>
        <th style="padding:7px 8px;border:1px solid #94a3b8;text-align:right;">面額×每套張數</th>
        <th style="padding:7px 8px;border:1px solid #94a3b8;text-align:right;">採購數量</th>
        <th style="padding:7px 8px;border:1px solid #94a3b8;text-align:right;">總發行單券</th>
        <th style="padding:7px 8px;border:1px solid #94a3b8;text-align:right;">牌價小計</th>
        <th style="padding:7px 8px;border:1px solid #94a3b8;text-align:right;">預估/實際兌換</th>
      </tr>
    </thead>
    <tbody>
      ${activeItems.map((b, i) => `
        <tr>
          <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${i + 1}</td>
          <td style="padding:6px 8px;border:1px solid #cbd5e1;font-weight:bold;">${escapeHtml(b.title)}</td>
          <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">$${fmt(b.unitFace)} × ${b.packSize}</td>
          <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">${fmt(b.packQty)} ${b.packSize > 1 ? '套' : '張'}</td>
          <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">${fmt(b.singleTickets)} 張</td>
          <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-weight:bold;">$${fmt(b.listSubtotal)}</td>
          <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">${fmt(b.itemRedeemed)} 張 (NS ${fmtDec(b.itemNoshowRate, 1)}%)</td>
        </tr>
      `).join('')}
      <tr style="background:#f8fafc;font-weight:bold;">
        <td colspan="4" style="padding:7px 8px;border:1px solid #94a3b8;text-align:right;">合計</td>
        <td style="padding:7px 8px;border:1px solid #94a3b8;text-align:right;">${fmt(m.totalSingleTickets)} 張</td>
        <td style="padding:7px 8px;border:1px solid #94a3b8;text-align:right;">$${fmt(m.listPrice)}</td>
        <td style="padding:7px 8px;border:1px solid #94a3b8;text-align:right;">${fmt(m.redeemedTickets)} 張 (NS ${fmtDec(m.effectiveNoshowRate, 1)}%)</td>
      </tr>
    </tbody>
  </table>

  <h3 style="font-size:13pt;color:#0f172a;margin-top:18px;margin-bottom:6px;">三、收支結算、內部／委外成本拆解與毛利評估</h3>
  <table style="width:100%;border-collapse:collapse;font-size:10pt;margin-bottom:10px;">
    <thead>
      <tr style="background:#f1f5f9;">
        <th style="padding:6px 8px;border:1px solid #94a3b8;text-align:left;">額外成本歸屬</th>
        <th style="padding:6px 8px;border:1px solid #94a3b8;text-align:left;">費用項目</th>
        <th style="padding:6px 8px;border:1px solid #94a3b8;text-align:left;">匯款廠商 / 部門</th>
        <th style="padding:6px 8px;border:1px solid #94a3b8;text-align:right;">金額 (含稅)</th>
      </tr>
    </thead>
    <tbody>${extraRowsHtml}</tbody>
  </table>

  <table style="width:100%;border-collapse:collapse;font-size:10pt;">
    <tr>
      <td style="width:35%;padding:7px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">採購牌價總額 / 報價折扣</td>
      <td style="width:65%;padding:7px 10px;border:1px solid #cbd5e1;">牌價 <strong>$${fmt(m.listPrice)}</strong> ｜ 折扣 <strong>${m.discountPct}% OFF (${formatTaiwanFold(m.discountPct)})</strong>，共折讓 $${fmt(m.discountAmount)}（階梯建議上限 ${m.tierMaxDiscount.toFixed(1)}%）</td>
    </tr>
    <tr>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">客戶實付成交價</td>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;"><strong>含稅 NT$ ${fmt(m.ticketRevenue)}</strong>（未稅 $${fmt(m.ticketRevenueUntaxed)} ＋ 營業稅 $${fmt(m.taxAmount)}）</td>
    </tr>
    <tr>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;background:#fffbeb;font-weight:bold;color:#92400e;">🏢 WeMo 內部總成本 (含稅)</td>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;"><strong>$${fmt(m.totalInternalCost)}</strong>（未稅 $${fmt(m.totalInternalCostUntaxed)}；含票面履約 $${fmt(m.voucherOnlyFulfillCost)} ＋ 客單超額自費履約 $${fmt(m.extraSelfPayFulfillCost)} ＋ 額外內部 $${fmt(m.extraInternalCost)}）</td>
    </tr>
    <tr>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;background:#fff1f2;font-weight:bold;color:#be123c;">💸 委外廠商實支總額 (含稅)</td>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;"><strong>$${fmt(m.totalExternalCost)}</strong>（未稅 $${fmt(m.totalExternalCostUntaxed)}）｜ <strong>💵 實付扣除委外後現金淨留存：$${fmt(m.netCashRetention)}</strong></td>
    </tr>
    <tr>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;">視角一：帳面保底毛利 (0% No-show)</td>
      <td style="padding:7px 10px;border:1px solid #cbd5e1;">保底毛利額 <strong>$${fmt(m.baseProfit)}</strong> ｜ 保底毛利率 <strong>${fmtDec(m.baseMarginRate, 1)}%</strong></td>
    </tr>
    <tr style="background:#ecfdf5;">
      <td style="padding:8px 10px;border:1px solid #6ee7b7;font-weight:bold;color:#065f46;">視角二：營運真實總毛利 (含客單 ${m.activeAvgRide} 元與 NS)</td>
      <td style="padding:8px 10px;border:1px solid #6ee7b7;font-weight:bold;color:#065f46;">真實總毛利額 $${fmt(m.realTotalProfit)} ｜ 真實綜合毛利率 ${fmtDec(m.realMarginRate, 1)}%（其中客單超額自費營收 +$${fmt(m.extraSelfPayRevenue)}，No-show 省下內部成本 +$${fmt(m.noshowSavedCost)}）</td>
    </tr>
  </table>

  ${v2CompareHtml}
</body>
</html>`;

  const blob = new Blob([wordHtml], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PAF_${(d.projectName || '騎乘券專案').replace(/[\\/:*?"<>|]/g, '_')}.doc`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('📥 已下載騎乘券 PAF 簽呈 Word 檔 (.doc)！', 'success');
}
