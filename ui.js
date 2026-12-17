// =============================================================================
// js/ui.js — 騎乘券企業採購平台：畫面渲染、成本拆解管理、彈窗控制與初始化
// =============================================================================

import {
  PRESET_VOUCHERS, EXTRA_COST_TEMPLATES, DEFAULT_CONFIG, ctx,
  clone, fmt, fmtDec, fmtCurrency, formatTaiwanFold, escapeHtml,
  showToast, markDirty, updateHeaderStatusBar,
} from './state.js';
import { getNoshowTierByRate, computeFinancialMetrics } from './calc.js';
import {
  initCloudStorage, saveConfigToCloud, syncFromGoogleSheet,
  openCloudSyncModal, closeCloudSyncModal, saveAndTestGasUrl, disconnectGasUrl, copyGasScriptCode,
  openProjectLibrary, closeProjectLibrary, renderProjectLibrary,
  saveCurrentProject, requestNewProject, openProjectForEdit, duplicateSavedProject, requestDeleteProject,
  exportAllProjectsJSON, importAllProjectsJSON, exportFilteredProjectsCSV, clearProjectLibraryDateFilter,
  openConfirmActionModal, closeConfirmActionModal, executeConfirmAction, executeSaveThenConfirmAction,
} from './cloud.js';

// =============================================================================
// METADATA & BASIC CONTROLS
// =============================================================================
function updateMeta(field, val) {
  ctx.state[field] = val;
  markDirty();
}

function selectPreset(id) {
  ctx.state.selectedPresetId = id;
  if (id !== 'custom') {
    const found = PRESET_VOUCHERS.find(v => v.id === id);
    if (found) {
      ctx.state.unitFace = found.unitFace;
      ctx.state.packSize = found.packSize;
      ctx.state.packQty = found.minQty;
    }
  }
  markDirty();
  renderAll();
}

function fillToListPrice(targetAmount) {
  const packFace = (Number(ctx.state.unitFace) || 1) * (Number(ctx.state.packSize) || 1);
  if (packFace <= 0) return;
  ctx.state.packQty = Math.ceil(targetAmount / packFace);
  markDirty();
  renderAll();
}

function selectNoshowTier(tierKey) {
  const tier = ctx.config.noshowTiers[tierKey];
  if (!tier) return;
  ctx.state.noshowRate = tier.repRate;
  markDirty();
  renderAll();
}

function setUnderRideMode(mode) {
  ctx.state.underRideMode = mode === 'avg' ? 'avg' : 'face';
  markDirty();
  renderAll();
}

function applyRecommendedDiscount(type) {
  const m = computeFinancialMetrics();
  const targetDisc = type === 'tier' ? m.tierMaxDiscount : m.marginLimitDiscount;
  const clamped = Math.max(0, Math.min(90, Number(targetDisc.toFixed(1))));
  ctx.state.actualDiscount = clamped;
  markDirty();
  renderAll();
  showToast(type === 'tier' ? `已套用階梯建議折數 (${clamped}%)` : `已套用守住 ${ctx.config.targetMarginRate}% 毛利極限折數 (${clamped}%)`, 'success');
}

// =============================================================================
// EXTRA COSTS (INTERNAL vs EXTERNAL VENDOR CASH OUTFLOW)
// =============================================================================
function addExtraCostFromTemplate(templateIdx) {
  const tpl = EXTRA_COST_TEMPLATES[templateIdx];
  if (!Array.isArray(ctx.state.extraCosts)) ctx.state.extraCosts = [];
  const item = tpl
    ? { id: `ec_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, costOwner: tpl.costOwner, name: tpl.name, vendorName: tpl.vendorName, calcType: tpl.calcType, unitValue: tpl.unitValue, note: tpl.note }
    : { id: `ec_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, costOwner: 'external', name: '新委外廠商費用', vendorName: '', calcType: 'fixed', unitValue: 0, note: '' };
  ctx.state.extraCosts.push(item);
  markDirty();
  renderAll();
  showToast(`已新增「${item.name}」（${item.costOwner === 'external' ? '委外廠商實支' : 'WeMo 內部成本'}）`, 'info');
}

function updateExtraCostField(idx, field, val) {
  const item = ctx.state.extraCosts?.[idx];
  if (!item) return;
  if (field === 'unitValue') item.unitValue = Math.max(0, Number(val) || 0);
  else item[field] = val;
  markDirty();
  renderAll({ skipExtraCostRebuild: field === 'name' || field === 'vendorName' || field === 'unitValue' });
}

function removeExtraCostItem(idx) {
  if (!Array.isArray(ctx.state.extraCosts)) return;
  ctx.state.extraCosts.splice(idx, 1);
  markDirty();
  renderAll();
}

// =============================================================================
// RENDERING
// =============================================================================
function renderPresetButtons() {
  const container = document.getElementById('preset-buttons-container');
  if (!container) return;
  let html = PRESET_VOUCHERS.map(v => {
    const isActive = ctx.state.selectedPresetId === v.id;
    const activeClass = isActive ? 'border-slate-900 bg-slate-900 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400';
    const subClass = isActive ? 'text-slate-300' : 'text-slate-500';
    return `
      <button type="button" onclick="selectPreset('${v.id}')"
        class="p-2.5 rounded-xl border-2 text-left transition flex flex-col justify-between ${activeClass}">
        <span class="text-sm font-extrabold tabular-nums">${v.label}</span>
        <span class="text-[11px] font-medium ${subClass} mt-0.5">${v.sub}</span>
      </button>
    `;
  }).join('');

  const isCustom = ctx.state.selectedPresetId === 'custom';
  html += `
    <button type="button" onclick="selectPreset('custom')"
      class="p-2.5 rounded-xl border-2 text-left transition flex flex-col justify-between ${isCustom ? 'border-slate-900 bg-slate-900 text-white shadow-sm' : 'border-dashed border-slate-300 bg-slate-50 text-slate-700 hover:border-slate-400'}">
      <span class="text-sm font-extrabold">自訂面額</span>
      <span class="text-[11px] ${isCustom ? 'text-slate-300' : 'text-slate-500'} mt-0.5">自由設定</span>
    </button>
  `;
  container.innerHTML = html;
}

function renderNoshowTierButtons() {
  const container = document.getElementById('noshow-tier-buttons');
  if (!container) return;
  const currentTier = getNoshowTierByRate(ctx.state.noshowRate);
  const tiers = [
    ctx.config.noshowTiers.low,
    ctx.config.noshowTiers.med,
    ctx.config.noshowTiers.medHigh,
    ctx.config.noshowTiers.high,
  ];
  container.innerHTML = tiers.map(t => {
    const isSelected = currentTier.key === t.key;
    const cls = isSelected ? 'border-indigo-700 bg-indigo-700 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300';
    const subCls = isSelected ? 'text-indigo-200' : 'text-slate-500';
    return `
      <button type="button" onclick="selectNoshowTier('${t.key}')"
        class="p-2.5 rounded-xl border-2 text-left transition ${cls}">
        <div class="flex items-center justify-between">
          <span class="text-xs font-extrabold">${t.name}</span>
          <span class="text-[10px] font-bold px-1.5 py-0.5 rounded ${isSelected ? 'bg-indigo-900/60 text-indigo-100' : 'bg-slate-100 text-slate-600'}">上限 ${t.baseDiscount}%</span>
        </div>
        <div class="text-[11px] ${subCls} mt-1 tabular-nums">${t.rangeText}</div>
      </button>
    `;
  }).join('');
}

function renderExtraCostTemplates() {
  const bar = document.getElementById('extra-cost-template-bar');
  if (!bar) return;
  bar.innerHTML = EXTRA_COST_TEMPLATES.map((tpl, i) => `
    <button type="button" onclick="addExtraCostFromTemplate(${i})"
      class="px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition ${tpl.costOwner === 'external' ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100' : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'}">
      ＋ ${escapeHtml(tpl.label)}
    </button>
  `).join('') + `
    <button type="button" onclick="addExtraCostFromTemplate(-1)"
      class="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200 transition">
      ＋ 自訂項目
    </button>
  `;
}

function renderExtraCostsList(m, skipRebuild = false) {
  const container = document.getElementById('extra-costs-list');
  const countBadge = document.getElementById('extra-costs-count-badge');
  const summaryEl = document.getElementById('extra-costs-summary-bar');
  const list = m.extraCostBreakdown;

  if (countBadge) countBadge.textContent = `${list.length} 項`;
  if (summaryEl) {
    summaryEl.innerHTML = `
      <span class="text-amber-800 font-bold">🏢 額外內部成本：${fmtCurrency(m.extraInternalCost)}</span>
      <span class="text-slate-300">｜</span>
      <span class="text-rose-700 font-bold">💸 委外廠商實支（需付款給廠商）：${fmtCurrency(m.totalExternalCost)}</span>
    `;
  }
  if (!container) return;

  if (skipRebuild) {
    list.forEach((item, idx) => {
      const cell = document.getElementById(`ec-subtotal-${idx}`);
      if (cell) cell.textContent = fmtCurrency(item.amount);
    });
    return;
  }

  if (list.length === 0) {
    container.innerHTML = `
      <div class="py-5 px-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-center text-xs text-slate-500">
        目前無額外項目（僅計算 WeMo 內部 60% 騎乘履約成本）。若有<strong>印刷、物流、外部平台或代理抽成</strong>等需付款給廠商的費用，請點上方按鈕新增。
      </div>
    `;
    return;
  }

  container.innerHTML = list.map((item, idx) => `
    <div class="p-3 rounded-xl border ${item.isExternal ? 'border-rose-200 bg-rose-50/35' : 'border-amber-200 bg-amber-50/35'} space-y-2 text-xs">
      <div class="flex flex-wrap items-center gap-2">
        <select class="px-2 py-1.5 rounded-lg border font-bold outline-none ${item.isExternal ? 'border-rose-300 bg-white text-rose-700' : 'border-amber-300 bg-white text-amber-800'}"
          onchange="updateExtraCostField(${idx}, 'costOwner', this.value)">
          <option value="external" ${item.isExternal ? 'selected' : ''}>💸 委外廠商實支（需對外付款）</option>
          <option value="internal" ${!item.isExternal ? 'selected' : ''}>🏢 WeMo 內部成本（不對外匯款）</option>
        </select>
        <input type="text" value="${escapeHtml(item.name)}" placeholder="費用項目名稱"
          class="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-slate-900"
          oninput="updateExtraCostField(${idx}, 'name', this.value)" />
        <input type="text" value="${escapeHtml(item.vendorName || '')}" placeholder="廠商／部門名稱"
          class="w-32 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 outline-none focus:ring-2 focus:ring-slate-900"
          oninput="updateExtraCostField(${idx}, 'vendorName', this.value)" />
        <button type="button" onclick="removeExtraCostItem(${idx})" class="px-2 py-1 text-slate-400 hover:text-rose-600 font-bold text-base leading-none" title="移除">&times;</button>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div class="flex flex-wrap items-center gap-2">
          <select class="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-medium outline-none"
            onchange="updateExtraCostField(${idx}, 'calcType', this.value)">
            <option value="fixed" ${item.calcType === 'fixed' ? 'selected' : ''}>固定總價 (含稅 NT$)</option>
            <option value="perTicket" ${item.calcType === 'perTicket' ? 'selected' : ''}>依總發行單券張數 (元/張)</option>
            <option value="perPack" ${item.calcType === 'perPack' ? 'selected' : ''}>依採購套數 (元/套)</option>
            <option value="pctOfRevenue" ${item.calcType === 'pctOfRevenue' ? 'selected' : ''}>依成交價抽成 (%)</option>
          </select>
          <div class="flex items-center gap-1">
            <input type="number" min="0" step="${item.calcType === 'pctOfRevenue' ? '0.5' : '1'}" value="${item.unitValue}"
              class="w-28 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-right font-extrabold text-slate-900 tabular-nums outline-none focus:ring-2 focus:ring-slate-900"
              oninput="updateExtraCostField(${idx}, 'unitValue', this.value)" />
            <span class="text-[11px] font-bold text-slate-500">${item.calcType === 'pctOfRevenue' ? '%' : (item.calcType === 'perTicket' ? '元/張' : (item.calcType === 'perPack' ? '元/套' : '元'))}</span>
          </div>
        </div>
        <div class="text-right tabular-nums">
          <span class="text-[11px] text-slate-500 mr-1">小計 (含稅)</span>
          <span id="ec-subtotal-${idx}" class="text-sm font-black ${item.isExternal ? 'text-rose-700' : 'text-amber-800'}">${fmtCurrency(item.amount)}</span>
        </div>
      </div>
    </div>
  `).join('');
}

function renderTopKPICards(m) {
  const el = document.getElementById('top-kpi-cards');
  if (!el) return;
  const taxPct = Math.round(m.taxRate * 100);
  const isUnderTarget = m.realMarginRate < ctx.config.targetMarginRate - 0.05;

  el.innerHTML = `
    <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm tabular-nums">
      <div class="text-xs text-slate-500">客戶實付成交價（含稅 ${taxPct}%）</div>
      <div class="text-2xl font-extrabold text-slate-900 mt-1">${fmtCurrency(m.ticketRevenue)}</div>
      <div class="text-[11px] text-slate-500 mt-1">未稅換算：${fmtCurrency(m.ticketRevenueUntaxed)} ｜ ${formatTaiwanFold(m.discountPct)}</div>
    </div>
    <div class="bg-white rounded-2xl border border-amber-200 p-4 shadow-sm tabular-nums">
      <div class="text-xs font-semibold text-amber-800">🏢 WeMo 內部總成本（含稅 ${taxPct}%）</div>
      <div class="text-2xl font-extrabold text-amber-700 mt-1">${fmtCurrency(m.totalInternalCost)}</div>
      <div class="text-[11px] text-slate-500 mt-1">未稅 ${fmtCurrency(m.totalInternalCostUntaxed)}（履約 ${fmtCurrency(m.redeemedVoucherInternalCost)} + 額外 ${fmtCurrency(m.extraInternalCost)}）</div>
    </div>
    <div class="bg-white rounded-2xl border border-rose-200 p-4 shadow-sm tabular-nums">
      <div class="text-xs font-semibold text-rose-700">💸 委外廠商實支（含稅 ${taxPct}%）</div>
      <div class="text-2xl font-extrabold text-rose-600 mt-1">${fmtCurrency(m.totalExternalCost)}</div>
      <div class="text-[11px] text-slate-500 mt-1">未稅 ${fmtCurrency(m.totalExternalCostUntaxed)} ｜ 實付扣委外留存 ${fmtCurrency(m.netCashRetention)}</div>
    </div>
    <div class="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-2xl border border-emerald-200 p-4 shadow-sm tabular-nums">
      <div class="text-xs font-semibold text-emerald-800">營運預估真實毛利 / 毛利率</div>
      <div class="text-2xl font-extrabold ${isUnderTarget ? 'text-rose-600' : 'text-emerald-700'} mt-1">${fmtCurrency(m.realTotalProfit)}</div>
      <div class="text-xs font-bold ${isUnderTarget ? 'text-rose-600' : 'text-emerald-700'} mt-1">真實 ${fmtDec(m.realMarginRate, 1)}%（保底 ${fmtDec(m.baseMarginRate, 1)}%）</div>
    </div>
  `;
}

export function renderAll(options = {}) {
  const state = ctx.state;
  const config = ctx.config;
  const m = computeFinancialMetrics();

  const setVal = (id, v) => { const el = document.getElementById(id); if (el && document.activeElement !== el) el.value = v ?? ''; };
  setVal('meta-project', state.projectName);
  setVal('meta-client', state.clientName);
  setVal('meta-start', state.startDate);
  setVal('meta-end', state.endDate);
  setVal('meta-notes', state.notes);
  setVal('inputUnitFace', state.unitFace);
  setVal('inputPackSize', state.packSize);
  setVal('inputPackQty', state.packQty);
  setVal('inputNoshowRate', state.noshowRate);
  setVal('sliderNoshowRate', Math.min(70, Number(state.noshowRate) || 0));
  setVal('inputActualDiscount', state.actualDiscount);
  setVal('sliderActualDiscount', Math.min(50, Number(state.actualDiscount) || 0));

  updateHeaderStatusBar();
  renderPresetButtons();
  renderNoshowTierButtons();
  renderTopKPICards(m);
  renderExtraCostsList(m, Boolean(options.skipExtraCostRebuild));

  // Under-ride toggle buttons
  const btnFace = document.getElementById('btnUnderModeFace');
  const btnAvg = document.getElementById('btnUnderModeAvg');
  if (btnFace && btnAvg) {
    if (state.underRideMode === 'face') {
      btnFace.className = 'text-left p-3 rounded-xl border-2 transition flex items-start gap-2.5 border-slate-900 bg-slate-900 text-white';
      btnAvg.className = 'text-left p-3 rounded-xl border-2 transition flex items-start gap-2.5 border-slate-200 bg-white text-slate-700 hover:border-slate-300';
    } else {
      btnAvg.className = 'text-left p-3 rounded-xl border-2 transition flex items-start gap-2.5 border-blue-900 bg-blue-900 text-white';
      btnFace.className = 'text-left p-3 rounded-xl border-2 transition flex items-start gap-2.5 border-slate-200 bg-white text-slate-700 hover:border-slate-300';
    }
  }

  // Card 1
  document.getElementById('displayPackFace').textContent = `${m.packFace.toLocaleString()} 元`;
  document.getElementById('unitTypeText').textContent = state.packSize > 1 ? '套' : '張';
  document.getElementById('unitSuffixBadge').textContent = state.packSize > 1 ? '套' : '張';
  document.getElementById('totalSingleTickets').textContent = m.totalSingleTickets.toLocaleString();
  document.getElementById('displayListPrice').textContent = fmtCurrency(m.listPrice);

  const preset = PRESET_VOUCHERS.find(v => v.id === state.selectedPresetId);
  const minQtyHint = document.getElementById('minQtyHint');
  if (minQtyHint) {
    minQtyHint.textContent = preset ? `(規格低消 ${preset.minQty.toLocaleString()} ${preset.packSize > 1 ? '套' : '張'})` : '';
  }

  const box = document.getElementById('thresholdAlertBox');
  const title = document.getElementById('thresholdTitle');
  const sub = document.getElementById('thresholdSub');
  if (m.listPrice < config.minOrderAmount) {
    const diff = config.minOrderAmount - m.listPrice;
    box.className = 'rounded-xl p-3 bg-amber-50 border border-amber-300 flex items-center justify-between gap-2';
    title.className = 'text-xs font-bold text-amber-900';
    title.textContent = `未達 ${fmtCurrency(config.minOrderAmount)} 最低採購門檻（差 ${fmtCurrency(diff)}）`;
    sub.className = 'text-[11px] text-amber-800';
    sub.textContent = '未滿 6 萬建議不予批量折扣（階梯上限 0%）';
  } else {
    box.className = 'rounded-xl p-3 bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2';
    title.className = 'text-xs font-bold text-emerald-900';
    title.textContent = `已達批量採購門檻（${m.amtTier.label}級距）`;
    sub.className = 'text-[11px] text-emerald-700';
    sub.textContent = `採購金額階梯加成：+${m.amtTier.bonus.toFixed(1)}%（No-show ${m.nsTier.name}級起步 ${m.nsTier.baseDiscount}%）`;
  }

  // Card 2
  document.getElementById('noshowBadgeLabel').textContent = `${m.nsTier.name} (${state.noshowRate}%)`;

  // Card 3
  document.getElementById('avgRideHeaderVal').textContent = config.avgRideAmount;
  const effectTag = document.getElementById('ticketEffectTag');
  const effectExp = document.getElementById('rideEffectExplanation');
  if (state.unitFace < config.avgRideAmount) {
    const diff = config.avgRideAmount - state.unitFace;
    effectTag.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-900';
    effectTag.textContent = `超額補差額 (+${diff} 元/張)`;
    effectExp.innerHTML = `目前單張面額 <strong>${state.unitFace} 元</strong> 小於平均騎乘 <strong>${config.avgRideAmount} 元</strong>。預估已兌換的 <strong>${Math.round(m.redeemedTickets).toLocaleString()} 張</strong>券，每張將帶動客人<strong>原價自費補差額 ${diff} 元</strong>（不享折扣，直接貢獻 ${100 - config.costRate}% 標準毛利）。`;
  } else if (state.unitFace > config.avgRideAmount) {
    const remain = state.unitFace - config.avgRideAmount;
    effectTag.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-900';
    effectTag.textContent = `未達面額餘額 (${remain} 元/張)`;
    effectExp.innerHTML = `目前單張面額 <strong>${state.unitFace} 元</strong> 大於平均騎乘 <strong>${config.avgRideAmount} 元</strong>（單趟平均剩餘 <strong>${remain} 元</strong>）。請選擇要用「原本面額」保守估算，或「平均騎乘 ${config.avgRideAmount} 元」認列未用完餘額溢價。`;
  } else {
    effectTag.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-800';
    effectTag.textContent = '貼齊平均騎乘金額';
    effectExp.innerHTML = `目前單張面額 <strong>${state.unitFace} 元</strong> 與平均騎乘金額一致，無額外補差額或未用完餘額。`;
  }

  // Card 4 (Dual-Track)
  const bonusVal = m.amtTier ? m.amtTier.bonus : 0;
  const baseVal = m.amtTier ? m.nsTier.baseDiscount : 0;
  document.getElementById('tierFormulaTag').textContent = m.amtTier ? `${baseVal}% + ${bonusVal}%` : '未滿6萬';
  document.getElementById('recTierDiscount').textContent = `${m.tierMaxDiscount.toFixed(1)}%`;
  document.getElementById('recTierFold').textContent = `(${formatTaiwanFold(m.tierMaxDiscount)})`;
  const tierDiscAmt = Math.round(m.listPrice * (m.tierMaxDiscount / 100));
  document.getElementById('recTierAmount').textContent = fmtCurrency(tierDiscAmt);
  document.getElementById('recTierFinal').textContent = fmtCurrency(m.listPrice - tierDiscAmt);

  document.getElementById('targetMarginBadge').textContent = `${config.targetMarginRate}%`;
  document.getElementById('recMarginDiscount').textContent = `${m.marginLimitDiscount.toFixed(1)}%`;
  document.getElementById('recMarginFold').textContent = `(${formatTaiwanFold(m.marginLimitDiscount)})`;
  const marginDiscAmt = Math.round(m.listPrice * (m.marginLimitDiscount / 100));
  document.getElementById('recMarginAmount').textContent = fmtCurrency(marginDiscAmt);
  document.getElementById('recMarginFinal').textContent = fmtCurrency(m.listPrice - marginDiscAmt);

  document.getElementById('actualFoldBadge').textContent = formatTaiwanFold(state.actualDiscount);
  document.getElementById('summaryListPrice').textContent = fmtCurrency(m.listPrice);
  document.getElementById('summaryDiscountAmt').textContent = `-${fmtCurrency(m.discountAmount)}`;
  document.getElementById('summaryFinalPrice').textContent = fmtCurrency(m.ticketRevenue);

  const authBanner = document.getElementById('authStatusBanner');
  const authText = document.getElementById('authStatusText');
  const isOverTier = state.actualDiscount > m.tierMaxDiscount + 0.01;
  const isUnderMargin = m.realMarginRate < config.targetMarginRate - 0.05;
  if (!isOverTier && !isUnderMargin) {
    authBanner.className = 'text-xs rounded-xl px-3 py-2 bg-emerald-950/90 border border-emerald-700/70 text-emerald-300 flex items-center gap-2';
    authText.textContent = `安全報價：未超過階梯建議上限 (${m.tierMaxDiscount.toFixed(1)}%)，且扣除內部與委外成本後真實毛利率達標 (≥ ${config.targetMarginRate}%)。`;
  } else if (isOverTier && !isUnderMargin) {
    authBanner.className = 'text-xs rounded-xl px-3 py-2 bg-amber-950/90 border border-amber-600/70 text-amber-200 flex items-center gap-2';
    authText.textContent = `需主管特批：折數 (${state.actualDiscount}%) 已高於階梯建議 (${m.tierMaxDiscount.toFixed(1)}%)，但真實毛利率仍守住 ${config.targetMarginRate}% 以上。`;
  } else {
    authBanner.className = 'text-xs rounded-xl px-3 py-2 bg-rose-950/90 border border-rose-600/70 text-rose-200 flex items-center gap-2';
    authText.textContent = `毛利預警：計入內部與委外成本後真實毛利率 (${m.realMarginRate.toFixed(1)}%) 低於 ${config.targetMarginRate}% 目標線，建議折數控制在 ${m.marginLimitDiscount.toFixed(1)}% 以內。`;
  }

  // Card 5 (Dual-Perspective Breakdown with Internal vs External Cost Split)
  document.getElementById('baseRevenue').textContent = fmtCurrency(m.ticketRevenue);
  document.getElementById('baseInternalCost').textContent = `-${fmtCurrency(m.baseInternalTotalCost)}`;
  document.getElementById('baseExternalCost').textContent = `-${fmtCurrency(m.totalExternalCost)}`;
  document.getElementById('baseProfit').textContent = fmtCurrency(m.baseProfit);
  document.getElementById('baseMarginRate').textContent = `${m.baseMarginRate.toFixed(1)}%`;

  document.getElementById('realTicketRev').textContent = fmtCurrency(m.ticketRevenue);
  document.getElementById('realExtraRev').textContent = `+${fmtCurrency(m.extraSelfPayRevenue)}`;
  document.getElementById('realInternalCostLabel').textContent = `③ WeMo 內部總成本 (含履約 ${config.costRate}%)`;
  document.getElementById('realInternalCost').textContent = `-${fmtCurrency(m.totalInternalCost)}`;
  document.getElementById('realExternalCost').textContent = `-${fmtCurrency(m.totalExternalCost)}`;
  document.getElementById('noshowSavedCost').textContent = `+${fmtCurrency(m.noshowSavedCost)}`;
  document.getElementById('realNetCash').textContent = fmtCurrency(m.netCashRetention);

  const extraRow = document.getElementById('extraProfitBreakdownRow');
  const extraLbl = document.getElementById('extraProfitBreakdownLabel');
  const extraVal = document.getElementById('extraProfitBreakdownVal');
  if (state.unitFace < config.avgRideAmount) {
    extraRow.classList.remove('hidden');
    extraLbl.textContent = `↳ 超額自費貢獻純利 (${100 - config.costRate}%)`;
    extraVal.textContent = `+${fmtCurrency(m.extraSelfPayProfit)}`;
  } else if (state.unitFace > config.avgRideAmount && state.underRideMode === 'avg') {
    extraRow.classList.remove('hidden');
    extraLbl.textContent = `↳ 未騎完面額省下內部成本`;
    extraVal.textContent = `+${fmtCurrency(m.underFaceSavedCost)}`;
  } else {
    extraRow.classList.add('hidden');
  }

  document.getElementById('realTotalProfit').textContent = fmtCurrency(m.realTotalProfit);
  document.getElementById('realMarginRate').textContent = `${m.realMarginRate.toFixed(1)}%`;

  const pill = document.getElementById('realMarginStatusPill');
  if (m.realMarginRate >= config.targetMarginRate - 0.05) {
    pill.className = 'text-[10px] font-bold bg-emerald-600 text-white px-2 py-0.5 rounded-full';
    pill.textContent = `達標 ≥ ${config.targetMarginRate}%`;
  } else {
    pill.className = 'text-[10px] font-bold bg-rose-600 text-white px-2 py-0.5 rounded-full';
    pill.textContent = `低於 ${config.targetMarginRate}% 目標`;
  }

  if (window.lucide) window.lucide.createIcons();
}

// =============================================================================
// MATRIX MODAL & SETTINGS MODAL
// =============================================================================
function toggleMatrixModal() {
  const modal = document.getElementById('matrixModal');
  if (!modal) return;
  if (modal.classList.contains('hidden')) {
    renderMatrixTable();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  } else {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

function renderMatrixTable() {
  const c = ctx.config;
  document.getElementById('tblBaseLow').textContent = `${c.noshowTiers.low.baseDiscount}%`;
  document.getElementById('tblBaseMed').textContent = `${c.noshowTiers.med.baseDiscount}%`;
  document.getElementById('tblBaseMedHigh').textContent = `${c.noshowTiers.medHigh.baseDiscount}%`;
  document.getElementById('tblBaseHigh').textContent = `${c.noshowTiers.high.baseDiscount}%`;

  const tbody = document.getElementById('matrixTableBody');
  const nsKeys = ['low', 'med', 'medHigh', 'high'];
  tbody.innerHTML = c.amountTiers.map(amtTier => {
    const cells = nsKeys.map((k, idx) => {
      const totalDisc = c.noshowTiers[k].baseDiscount + amtTier.bonus;
      return `
        <td class="py-3 px-4 text-center ${idx % 2 === 0 ? 'bg-slate-50/70' : ''}">
          <button type="button" onclick="applyMatrixCell(${amtTier.min}, '${k}', ${totalDisc})"
            class="w-full py-1.5 px-2 rounded-lg hover:bg-blue-900 hover:text-white transition group">
            <div class="font-extrabold text-sm text-slate-900 group-hover:text-white">${totalDisc.toFixed(1)}%</div>
            <div class="text-[10px] text-slate-500 group-hover:text-blue-200">${formatTaiwanFold(totalDisc)}</div>
          </button>
        </td>
      `;
    }).join('');
    return `<tr class="hover:bg-slate-50"><td class="py-3 px-4 font-bold text-slate-900">${amtTier.label}</td><td class="py-3 px-4 font-semibold text-blue-700">+${amtTier.bonus.toFixed(1)}%</td>${cells}</tr>`;
  }).join('');
}

function applyMatrixCell(minAmount, nsKey, totalDisc) {
  fillToListPrice(minAmount);
  selectNoshowTier(nsKey);
  ctx.state.actualDiscount = totalDisc;
  markDirty();
  renderAll();
  toggleMatrixModal();
  showToast(`已帶入「${fmtCurrency(minAmount)}級距 × No-show ${ctx.config.noshowTiers[nsKey].name}」上限 ${totalDisc}%`, 'success');
}

function toggleSettingsDrawer() {
  const drawer = document.getElementById('settingsDrawer');
  if (!drawer) return;
  if (drawer.classList.contains('hidden')) {
    populateSettingsInputs();
    drawer.classList.remove('hidden');
    drawer.classList.add('flex');
  } else {
    drawer.classList.add('hidden');
    drawer.classList.remove('flex');
  }
}

function populateSettingsInputs() {
  const c = ctx.config;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  set('cfgTaxRate', c.taxRate ?? 5);
  set('cfgCostRate', c.costRate);
  set('cfgAvgRide', c.avgRideAmount);
  set('cfgTargetMargin', c.targetMarginRate);
  set('cfgNsRepLow', c.noshowTiers.low.repRate);
  set('cfgNsDiscLow', c.noshowTiers.low.baseDiscount);
  set('cfgNsRepMed', c.noshowTiers.med.repRate);
  set('cfgNsDiscMed', c.noshowTiers.med.baseDiscount);
  set('cfgNsRepMedHigh', c.noshowTiers.medHigh.repRate);
  set('cfgNsDiscMedHigh', c.noshowTiers.medHigh.baseDiscount);
  set('cfgNsRepHigh', c.noshowTiers.high.repRate);
  set('cfgNsDiscHigh', c.noshowTiers.high.baseDiscount);
  set('cfgTierBonus0', c.amountTiers[0].bonus);
  set('cfgTierBonus1', c.amountTiers[1].bonus);
  set('cfgTierBonus2', c.amountTiers[2].bonus);
  set('cfgTierBonus3', c.amountTiers[3].bonus);
}

function saveConfigAndClose() {
  const c = ctx.config;
  const num = (id, fb) => { const v = parseFloat(document.getElementById(id)?.value); return isNaN(v) ? fb : v; };
  c.taxRate = Math.max(0, Math.min(30, num('cfgTaxRate', 5)));
  c.costRate = Math.max(1, Math.min(99, num('cfgCostRate', 60)));
  c.avgRideAmount = Math.max(1, num('cfgAvgRide', 61));
  c.targetMarginRate = Math.max(1, Math.min(95, num('cfgTargetMargin', 40)));
  c.noshowTiers.low.repRate = num('cfgNsRepLow', 10);
  c.noshowTiers.low.baseDiscount = num('cfgNsDiscLow', 12.5);
  c.noshowTiers.med.repRate = num('cfgNsRepMed', 22.5);
  c.noshowTiers.med.baseDiscount = num('cfgNsDiscMed', 15);
  c.noshowTiers.medHigh.repRate = num('cfgNsRepMedHigh', 40);
  c.noshowTiers.medHigh.baseDiscount = num('cfgNsDiscMedHigh', 20);
  c.noshowTiers.high.repRate = num('cfgNsRepHigh', 55);
  c.noshowTiers.high.baseDiscount = num('cfgNsDiscHigh', 25);
  c.amountTiers[0].bonus = num('cfgTierBonus0', 0);
  c.amountTiers[1].bonus = num('cfgTierBonus1', 2.5);
  c.amountTiers[2].bonus = num('cfgTierBonus2', 5);
  c.amountTiers[3].bonus = num('cfgTierBonus3', 7.5);

  saveConfigToCloud();
  renderAll();
  toggleSettingsDrawer();
  showToast('已更新規則參數並重新精算', 'success');
}

function resetDefaultConfig() {
  ctx.config = clone(DEFAULT_CONFIG);
  populateSettingsInputs();
  saveConfigToCloud();
  renderAll();
  showToast('已還原為系統預設參數', 'info');
}

// =============================================================================
// COPY QUOTE SUMMARY
// =============================================================================
function copyQuoteSummary() {
  const s = ctx.state;
  const m = computeFinancialMetrics();
  const specText = s.packSize > 1
    ? `${m.packFace}元組合包 (${s.unitFace}元×${s.packSize}張) × ${fmt(s.packQty)}套 (共 ${fmt(m.totalSingleTickets)}張)`
    : `${s.unitFace}元單張券 × ${fmt(s.packQty)}張`;

  const externalLines = m.extraCostBreakdown.filter(x => x.isExternal).map(x => `  - ${x.name}${x.vendorName ? ` (${x.vendorName})` : ''}：${fmtCurrency(x.amount)}`);
  const internalExtraLines = m.extraCostBreakdown.filter(x => !x.isExternal).map(x => `  - ${x.name}：${fmtCurrency(x.amount)}`);

  const lines = [
    `【WeMo 騎乘券企業採購報價與毛利評估摘要】`,
    `• 專案名稱：${s.projectName || '未命名專案'}${s.clientName ? `（客戶：${s.clientName}）` : ''}`,
    `• 票券效期：${s.startDate || '待定'} ~ ${s.endDate || '待定'}`,
    `• 採購規格：${specText}`,
    `• 採購牌價總額：${fmtCurrency(m.listPrice)}`,
    `• 報價折扣：${s.actualDiscount}% OFF (${formatTaiwanFold(s.actualDiscount)})，折讓 ${fmtCurrency(m.discountAmount)}`,
    `• 客戶實付成交價：${fmtCurrency(m.ticketRevenue)}（含稅）／ 未稅 ${fmtCurrency(m.ticketRevenueUntaxed)}`,
    `----------------------------------`,
    `• 🏢 WeMo 內部總成本：${fmtCurrency(m.totalInternalCost)}（含騎乘履約 ${fmtCurrency(m.redeemedVoucherInternalCost)} ＋ 額外內部 ${fmtCurrency(m.extraInternalCost)}）`,
    ...internalExtraLines,
    `• 💸 委外廠商實支（需付款給外部廠商）：${fmtCurrency(m.totalExternalCost)}`,
    ...(externalLines.length > 0 ? externalLines : ['  - 無額外委外付款項目']),
    `• 實付扣除委外後現金留存：${fmtCurrency(m.netCashRetention)}`,
    `----------------------------------`,
    `• 主管評估 No-show：${m.nsTier.name}級 (${s.noshowRate}%)`,
    `• 公司階梯建議上限：${m.tierMaxDiscount.toFixed(1)}% OFF ｜ 守住 ${ctx.config.targetMarginRate}% 真實毛利極限：${m.marginLimitDiscount.toFixed(1)}% OFF`,
    `• 帳面保底毛利 (0% No-show)：${fmtCurrency(m.baseProfit)} (${m.baseMarginRate.toFixed(1)}%)`,
    `• 營運預估真實毛利 (含客單${ctx.config.avgRideAmount}元與No-show)：${fmtCurrency(m.realTotalProfit)} (${m.realMarginRate.toFixed(1)}%)`,
  ];

  const ta = document.createElement('textarea');
  ta.value = lines.join('\n');
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast('已複製完整報價與成本結構摘要！', 'success');
  } catch {
    showToast('複製失敗，請手動選取複製', 'warning');
  }
  document.body.removeChild(ta);
}

// =============================================================================
// INPUT BINDING & BOOTSTRAP
// =============================================================================
function bindInputEvents() {
  document.getElementById('inputUnitFace')?.addEventListener('input', e => {
    ctx.state.unitFace = Math.max(1, parseFloat(e.target.value) || 1);
    ctx.state.selectedPresetId = 'custom';
    markDirty(); renderAll();
  });
  document.getElementById('inputPackSize')?.addEventListener('input', e => {
    ctx.state.packSize = Math.max(1, parseInt(e.target.value, 10) || 1);
    ctx.state.selectedPresetId = 'custom';
    markDirty(); renderAll();
  });
  document.getElementById('inputPackQty')?.addEventListener('input', e => {
    ctx.state.packQty = Math.max(1, parseInt(e.target.value, 10) || 1);
    markDirty(); renderAll();
  });
  document.getElementById('inputNoshowRate')?.addEventListener('input', e => {
    ctx.state.noshowRate = Math.max(0, Math.min(95, parseFloat(e.target.value) || 0));
    markDirty(); renderAll();
  });
  document.getElementById('sliderNoshowRate')?.addEventListener('input', e => {
    ctx.state.noshowRate = parseFloat(e.target.value) || 0;
    markDirty(); renderAll();
  });
  document.getElementById('inputActualDiscount')?.addEventListener('input', e => {
    ctx.state.actualDiscount = Math.max(0, Math.min(95, parseFloat(e.target.value) || 0));
    markDirty(); renderAll();
  });
  document.getElementById('sliderActualDiscount')?.addEventListener('input', e => {
    ctx.state.actualDiscount = parseFloat(e.target.value) || 0;
    markDirty(); renderAll();
  });
}

ctx.renderAll = renderAll;

Object.assign(window, {
  updateMeta, selectPreset, fillToListPrice, selectNoshowTier, setUnderRideMode, applyRecommendedDiscount,
  addExtraCostFromTemplate, updateExtraCostField, removeExtraCostItem,
  toggleMatrixModal, applyMatrixCell, toggleSettingsDrawer, saveConfigAndClose, resetDefaultConfig, copyQuoteSummary,
  openCloudSyncModal, closeCloudSyncModal, saveAndTestGasUrl, syncFromGoogleSheet, disconnectGasUrl, copyGasScriptCode,
  openProjectLibrary, closeProjectLibrary, renderProjectLibrary,
  saveCurrentProject, requestNewProject, openProjectForEdit, duplicateSavedProject, requestDeleteProject,
  exportAllProjectsJSON, importAllProjectsJSON, exportFilteredProjectsCSV, clearProjectLibraryDateFilter,
  closeConfirmActionModal, executeConfirmAction, executeSaveThenConfirmAction,
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeConfirmActionModal(); closeCloudSyncModal(); closeProjectLibrary();
    document.getElementById('matrixModal')?.classList.add('hidden');
    document.getElementById('settingsDrawer')?.classList.add('hidden');
  }
});

renderExtraCostTemplates();
bindInputEvents();
initCloudStorage();
