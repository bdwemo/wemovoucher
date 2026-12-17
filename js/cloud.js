// =============================================================================
// js/cloud.js — 專案庫管理（支援 V1/V2 對照與區間報表）、雲端同步與內建附件檢視器
// =============================================================================

import {
  LS_KEYS, GAS_SCRIPT_SOURCE, ctx,
  lsGet, lsSet, lsRemove, clone, fmt, fmtDec, fmtCurrency, formatTaiwanFold, escapeHtml,
  buildSpecSummaryText, normalizeProjectState, showToast, markDirty, createBlankState,
} from './state.js?v=3.2.2';
import { computeFinancialMetrics, downloadCSV } from './calc.js?v=3.2.2';

export function persistLocalCache() {
  lsSet(LS_KEYS.projects, JSON.stringify(ctx.savedProjects));
  lsSet(LS_KEYS.config, JSON.stringify(ctx.config));
}

export function loadLocalCache() {
  try {
    const rawCfg = lsGet(LS_KEYS.config);
    if (rawCfg) {
      const parsed = JSON.parse(rawCfg);
      if (parsed && parsed.noshowTiers && Array.isArray(parsed.amountTiers)) {
        ctx.config = { ...ctx.config, ...parsed };
      }
    }
  } catch { /* ignore */ }

  try {
    const rawProj = lsGet(LS_KEYS.projects);
    if (rawProj) {
      const parsed = JSON.parse(rawProj);
      if (Array.isArray(parsed)) {
        ctx.savedProjects = parsed;
        updateProjectCountBadges();
      }
    }
  } catch { /* ignore */ }
}

export async function gasGetAll(targetUrl) {
  const url = targetUrl || ctx.gasWebAppUrl;
  if (!url) throw new Error('尚未設定網址');
  const sep = url.includes('?') ? '&' : '?';
  const resp = await fetch(`${url}${sep}action=getAll&t=${Date.now()}`, { method: 'GET', redirect: 'follow' });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();
  if (!data || !data.ok) throw new Error(data?.error || '回應格式異常');
  return data;
}

export async function gasPost(action, payload) {
  if (!ctx.gasWebAppUrl) return null;
  const resp = await fetch(ctx.gasWebAppUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, ...payload }),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();
  if (!data || !data.ok) throw new Error(data?.error || '寫入失敗');
  ctx.lastSyncTime = new Date();
  updateCloudModalStatus();
  return data;
}

export async function saveConfigToCloud() {
  ctx.config.updatedAt = new Date().toISOString();
  persistLocalCache();
  if (ctx.isGasConnected && ctx.gasWebAppUrl) {
    try { await gasPost('saveSettings', { settings: ctx.config }); }
    catch (err) { console.warn('Settings cloud sync failed:', err); }
  }
}

export function updateSyncBadge(text, mode = 'local') {
  const el = document.getElementById('header-sync-mode');
  if (!el) return;
  el.textContent = text;
  const styles = {
    connected: 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 hover:bg-emerald-500/30 transition cursor-pointer',
    loading: 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-sky-500/20 text-sky-300 border border-sky-400/40 transition cursor-pointer',
    error: 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-400/40 hover:bg-rose-500/30 transition cursor-pointer',
    local: 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 transition cursor-pointer',
  };
  el.className = styles[mode] || styles.local;
}

export function updateCloudModalStatus() {
  const pill = document.getElementById('cloud-status-pill');
  const lastEl = document.getElementById('cloud-last-sync');
  if (pill) {
    if (ctx.isGasConnected) {
      pill.textContent = '已連線 Google 試算表';
      pill.className = 'px-2 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-100 text-emerald-800';
    } else if (ctx.gasWebAppUrl) {
      pill.textContent = '連線異常';
      pill.className = 'px-2 py-0.5 text-[11px] font-semibold rounded-full bg-rose-100 text-rose-700';
    } else {
      pill.textContent = '未連線（本機暫存模式）';
      pill.className = 'px-2 py-0.5 text-[11px] font-semibold rounded-full bg-slate-200 text-slate-700';
    }
  }
  if (lastEl) {
    lastEl.textContent = ctx.lastSyncTime
      ? `最後同步：${ctx.lastSyncTime.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
      : '';
  }
}

export async function syncFromGoogleSheet(showNotify = false) {
  if (!ctx.gasWebAppUrl) {
    if (showNotify) showToast('請先輸入 Google Apps Script 網址', 'warning');
    return false;
  }
  try {
    updateSyncBadge('☁️ 同步中...', 'loading');
    const data = await gasGetAll(ctx.gasWebAppUrl);
    ctx.isGasConnected = true;
    ctx.lastSyncTime = new Date();
    if (Array.isArray(data.projects)) {
      ctx.savedProjects = data.projects;
      updateProjectCountBadges();
    }
    if (data.settings && data.settings.noshowTiers && Array.isArray(data.settings.amountTiers)) {
      ctx.config = { ...ctx.config, ...data.settings };
    }
    persistLocalCache();
    updateSyncBadge('☁️ Google 試算表已連線', 'connected');
    updateCloudModalStatus();
    ctx.renderAll();
    const modal = document.getElementById('modal-projects');
    if (modal && !modal.classList.contains('hidden')) renderProjectLibrary();
    if (showNotify) showToast(`同步完成！共載入 ${ctx.savedProjects.length} 筆票券專案`, 'success');
    return true;
  } catch (err) {
    console.warn('Google Sheet sync error:', err);
    ctx.isGasConnected = false;
    updateSyncBadge('⚠️ 試算表連線失敗', 'error');
    updateCloudModalStatus();
    if (showNotify) showToast('連線失敗：請確認網址結尾為 /exec 且存取權限設為「所有人」', 'error');
    return false;
  }
}

export async function initCloudStorage() {
  loadLocalCache();
  ctx.renderAll();
  if (ctx.gasWebAppUrl) {
    await syncFromGoogleSheet(false);
  } else {
    updateSyncBadge('💾 本機暫存（點此連試算表）', 'local');
  }
}

export function openCloudSyncModal() {
  const input = document.getElementById('input-gas-url');
  const preview = document.getElementById('gas-script-preview');
  if (input) input.value = ctx.gasWebAppUrl || '';
  if (preview) preview.value = GAS_SCRIPT_SOURCE;
  updateCloudModalStatus();
  const m = document.getElementById('modal-cloud-sync');
  if (m) { m.classList.remove('hidden'); m.classList.add('flex'); }
}

export function closeCloudSyncModal() {
  const m = document.getElementById('modal-cloud-sync');
  if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
}

export async function saveAndTestGasUrl() {
  const input = document.getElementById('input-gas-url');
  const url = (input?.value || '').trim();
  if (!url || !url.startsWith('https://script.google.com/')) {
    showToast('請貼入有效的 Google Apps Script 網址（https://script.google.com/.../exec）', 'warning');
    return;
  }
  const btn = document.getElementById('btn-test-gas');
  if (btn) { btn.disabled = true; btn.textContent = '連線測試中...'; }
  ctx.gasWebAppUrl = url;
  lsSet(LS_KEYS.gasUrl, url);
  const ok = await syncFromGoogleSheet(true);
  if (btn) { btn.disabled = false; btn.textContent = '🔗 測試並連線'; }
  if (!ok) lsRemove(LS_KEYS.gasUrl);
}

export function disconnectGasUrl() {
  ctx.gasWebAppUrl = '';
  ctx.isGasConnected = false;
  lsRemove(LS_KEYS.gasUrl);
  const input = document.getElementById('input-gas-url');
  if (input) input.value = '';
  updateSyncBadge('💾 本機暫存（點此連試算表）', 'local');
  updateCloudModalStatus();
  showToast('已中斷 Google 試算表連線，改回本機暫存模式', 'info');
}

export function copyGasScriptCode() {
  const preview = document.getElementById('gas-script-preview');
  if (!preview) return;
  preview.value = GAS_SCRIPT_SOURCE;
  preview.focus();
  preview.select();
  try {
    document.execCommand('copy');
    showToast('已複製票券平台專用 Apps Script 程式碼！', 'success');
  } catch {
    showToast('請手動按 Ctrl+C / Cmd+C 複製', 'info');
  }
}

// =============================================================================
// PROJECT LIBRARY & SAVE / LOAD / EXPORT (WITH V1 vs V2 SUPPORT)
// =============================================================================
export function updateProjectCountBadges() {
  const count = ctx.savedProjects.length;
  const b1 = document.getElementById('project-count-badge');
  const b2 = document.getElementById('lib-total-badge');
  if (b1) b1.textContent = count;
  if (b2) b2.textContent = `${count} 筆專案`;
}

export async function saveCurrentProject(saveAsNew = false) {
  const state = ctx.state;
  const isV2 = state.stage === 'v2';
  const mCurrent = computeFinancialMetrics();
  const mV1 = computeFinancialMetrics({ forceStage: 'v1' });
  const now = new Date().toISOString();
  const projId = (!saveAsNew && state.id) ? state.id : `vproj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  if (saveAsNew && state.id) state.projectName = `${state.projectName || '未命名騎乘券專案'} (複本)`;

  const specSummary = buildSpecSummaryText(state.voucherItems);
  const v1Snap = state.v1Snapshot;

  const record = {
    id: projId,
    projectName: state.projectName || '未命名騎乘券專案',
    clientName: state.clientName || '',
    stage: state.stage || 'v1',
    startDate: state.startDate || '',
    endDate: state.endDate || '',
    notes: state.notes || '',
    createdAt: (!saveAsNew && state.createdAt) ? state.createdAt : now,
    updatedAt: now,
    summary: {
      specSummary,
      itemCount: (state.voucherItems || []).filter(i => Number(i.packQty) > 0).length,
      totalSingleTickets: mCurrent.totalSingleTickets,
      listPrice: mCurrent.listPrice,
      actualDiscount: Number(state.actualDiscount) || 0,
      noshowRate: Number(state.noshowRate) || 0,
      v1NoshowRate: (isV2 && v1Snap) ? Number(v1Snap.v1NoshowRate ?? state.noshowRate) : Number(state.noshowRate || 0),
      v2NoshowRate: isV2 ? Number(mCurrent.effectiveNoshowRate.toFixed(1)) : null,
      ticketRevenue: mCurrent.ticketRevenue,
      ticketRevenueUntaxed: mCurrent.ticketRevenueUntaxed,
      extraSelfPayRevenue: mCurrent.extraSelfPayRevenue,
      totalRealRevenue: mCurrent.totalRealRevenue,
      totalInternalCost: mCurrent.totalInternalCost,
      totalInternalCostUntaxed: mCurrent.totalInternalCostUntaxed,
      v1InternalCost: (isV2 && v1Snap) ? Number(v1Snap.totalInternalCost ?? mV1.totalInternalCost) : mCurrent.totalInternalCost,
      v2InternalCost: isV2 ? mCurrent.totalInternalCost : null,
      totalExternalCost: mCurrent.totalExternalCost,
      totalExternalCostUntaxed: mCurrent.totalExternalCostUntaxed,
      v1ExternalCost: (isV2 && v1Snap) ? Number(v1Snap.totalExternalCost ?? mV1.totalExternalCost) : mCurrent.totalExternalCost,
      v2ExternalCost: isV2 ? mCurrent.totalExternalCost : null,
      totalCombinedCost: mCurrent.totalCombinedCost,
      baseProfit: mCurrent.baseProfit,
      baseMarginRate: Number(mCurrent.baseMarginRate.toFixed(1)),
      realTotalProfit: mCurrent.realTotalProfit,
      realMarginRate: Number(mCurrent.realMarginRate.toFixed(1)),
      v1RealMarginRate: (isV2 && v1Snap) ? Number(v1Snap.realMarginRate ?? mV1.realMarginRate.toFixed(1)) : Number(mCurrent.realMarginRate.toFixed(1)),
      v2RealMarginRate: isV2 ? Number(mCurrent.realMarginRate.toFixed(1)) : null,
      v2Finalized: Boolean(state.v2Finalized),
      netCashRetention: mCurrent.netCashRetention,
    },
    stateSnapshot: clone({ ...state, id: projId, createdAt: (!saveAsNew && state.createdAt) ? state.createdAt : now, updatedAt: now }),
  };

  state.id = projId;
  state.createdAt = record.createdAt;
  state.updatedAt = now;
  ctx.isDirty = false;

  const idx = ctx.savedProjects.findIndex(p => p.id === projId);
  if (idx >= 0) ctx.savedProjects[idx] = record;
  else ctx.savedProjects.unshift(record);
  ctx.savedProjects.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  persistLocalCache();
  updateProjectCountBadges();

  if (ctx.isGasConnected && ctx.gasWebAppUrl) {
    try {
      await gasPost('saveProject', { project: record });
      showToast(saveAsNew ? `已另存至試算表「${record.projectName}」` : `已同步儲存至試算表「${record.projectName}」`, 'success');
    } catch (err) {
      console.error('Save voucher project failed:', err);
      showToast('試算表同步失敗，已先保存於本機瀏覽器', 'warning');
    }
  } else {
    showToast(saveAsNew ? `已另存新專案「${record.projectName}」` : `已儲存專案「${record.projectName}」`, 'success');
  }
  ctx.renderAll();
}

export function openProjectLibrary() {
  renderProjectLibrary();
  const m = document.getElementById('modal-projects');
  if (m) { m.classList.remove('hidden'); m.classList.add('flex'); }
}

export function closeProjectLibrary() {
  const m = document.getElementById('modal-projects');
  if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
}

function getProjectSchedule(p) {
  return {
    start: String(p.startDate || p.stateSnapshot?.startDate || '').trim(),
    end: String(p.endDate || p.stateSnapshot?.endDate || '').trim(),
  };
}

export function getFilteredProjects() {
  const q = (document.getElementById('lib-search')?.value || '').trim().toLowerCase();
  const fStage = document.getElementById('lib-filter-stage')?.value || 'all';
  const fCost = document.getElementById('lib-filter-cost')?.value || 'all';
  const fStart = (document.getElementById('lib-filter-start')?.value || '').trim();
  const fEnd = (document.getElementById('lib-filter-end')?.value || '').trim();

  return ctx.savedProjects.filter(p => {
    if (q && !(p.projectName || '').toLowerCase().includes(q) && !(p.clientName || '').toLowerCase().includes(q)) return false;
    const pStage = p.stage || p.stateSnapshot?.stage || 'v1';
    if (fStage !== 'all' && pStage !== fStage) return false;
    const extCost = Number(p.summary?.totalExternalCost || 0);
    if (fCost === 'hasExternal' && extCost <= 0) return false;
    if (fCost === 'internalOnly' && extCost > 0) return false;
    if (fStart || fEnd) {
      const { start, end } = getProjectSchedule(p);
      const effStart = start || end;
      const effEnd = end || start;
      if (!effStart && !effEnd) return false;
      if (fStart && effEnd < fStart) return false;
      if (fEnd && effStart > fEnd) return false;
    }
    return true;
  });
}

export function clearProjectLibraryDateFilter() {
  const s = document.getElementById('lib-filter-start');
  const e = document.getElementById('lib-filter-end');
  if (s) s.value = '';
  if (e) e.value = '';
  renderProjectLibrary();
}

export function exportFilteredProjectsCSV() {
  const filtered = getFilteredProjects();
  if (filtered.length === 0) {
    showToast('目前篩選條件下沒有可匯出的專案', 'warning');
    return;
  }
  const fStart = (document.getElementById('lib-filter-start')?.value || '').trim();
  const fEnd = (document.getElementById('lib-filter-end')?.value || '').trim();
  const rangeLabel = (fStart || fEnd) ? `${fStart || '不限'}_${fEnd || '不限'}` : '全部區間';
  const taxRate = (Number(ctx.config.taxRate) || 5) / 100;

  let sumList = 0, sumTicketRev = 0, sumTicketRevUntax = 0, sumInt = 0, sumExt = 0, sumRealRev = 0, sumRealProfit = 0, sumNetCash = 0;

  const rows = [
    ['WeMo 騎乘券專案區間報表（含 No-show 校正對照）', `篩選效期：${rangeLabel}`, `匯出時間：${new Date().toLocaleString('zh-TW')}`, `共 ${filtered.length} 筆專案`],
    [],
    [
      '專案名稱', '客戶 / 企業', '階段', '效期開始', '效期結束',
      '採購規格', '總發行單券(張)', '折扣 (% OFF)',
      '預估 No-show (%)', '實際 No-show (%)', 'No-show 誤差(實際-預估)',
      '牌價總額', '客戶實付成交價 (含稅)', '客戶實付成交價 (未稅)',
      'WeMo 內部成本 (含稅)', 'WeMo 內部成本 (未稅)',
      '委外廠商實支 (含稅)', '委外廠商實支 (未稅)',
      '現金淨留存 (實付-委外)',
      '帳面保底毛利率', '預估真實毛利率 (V1)', '實際結算毛利率 (V2)', '採用真實總毛利',
      '最後更新', '備註'
    ],
  ];

  filtered.forEach(p => {
    const s = p.summary || {};
    const pStage = p.stage || p.stateSnapshot?.stage || 'v1';
    const isV2 = pStage === 'v2';
    const isFinal = Boolean(s.v2Finalized ?? p.stateSnapshot?.v2Finalized);
    const stageStr = isV2 ? (isFinal ? 'V2 結算定案' : 'V2 兌換結算中') : 'V1 報價估算';

    const { start, end } = getProjectSchedule(p);
    const listPrice = Number(s.listPrice || 0);
    const ticketRev = Number(s.ticketRevenue || 0);
    const ticketRevUntax = Number(s.ticketRevenueUntaxed ?? Math.round(ticketRev / (1 + taxRate)));
    const intCost = Number(s.totalInternalCost || 0);
    const intCostUntax = Number(s.totalInternalCostUntaxed ?? Math.round(intCost / (1 + taxRate)));
    const extCost = Number(s.totalExternalCost || 0);
    const extCostUntax = Number(s.totalExternalCostUntaxed ?? Math.round(extCost / (1 + taxRate)));
    const netCash = Number(s.netCashRetention ?? (ticketRev - extCost));
    const realRev = Number(s.totalRealRevenue ?? ticketRev);
    const realProfit = Number(s.realTotalProfit || 0);

    const estNs = Number(s.v1NoshowRate ?? s.noshowRate ?? 0);
    const actNs = isV2 && s.v2NoshowRate !== null && s.v2NoshowRate !== undefined ? Number(s.v2NoshowRate) : null;
    const nsDiff = actNs !== null ? `${actNs - estNs >= 0 ? '+' : ''}${fmtDec(actNs - estNs, 1)}%` : '';

    const estMargin = Number(s.v1RealMarginRate ?? s.realMarginRate ?? 0);
    const actMargin = isV2 ? Number(s.v2RealMarginRate ?? s.realMarginRate ?? 0) : null;

    sumList += listPrice;
    sumTicketRev += ticketRev;
    sumTicketRevUntax += ticketRevUntax;
    sumInt += intCost;
    sumExt += extCost;
    sumRealRev += realRev;
    sumRealProfit += realProfit;
    sumNetCash += netCash;

    rows.push([
      p.projectName || '未命名專案',
      p.clientName || '',
      stageStr,
      start,
      end,
      s.specSummary || '',
      s.totalSingleTickets || 0,
      `${Number(s.actualDiscount || 0)}%`,
      `${fmtDec(estNs, 1)}%`,
      actNs !== null ? `${fmtDec(actNs, 1)}%` : '',
      nsDiff,
      listPrice,
      ticketRev,
      ticketRevUntax,
      intCost,
      intCostUntax,
      extCost,
      extCostUntax,
      netCash,
      `${fmtDec(s.baseMarginRate || 0, 1)}%`,
      `${fmtDec(estMargin, 1)}%`,
      actMargin !== null ? `${fmtDec(actMargin, 1)}%` : '',
      realProfit,
      p.updatedAt ? new Date(p.updatedAt).toLocaleString('zh-TW') : '',
      p.notes || '',
    ]);
  });

  const avgMargin = sumRealRev > 0 ? (sumRealProfit / sumRealRev) * 100 : 0;
  rows.push([]);
  rows.push([
    `合計（共 ${filtered.length} 筆）`, '', '', '', '', '', '', '', '', '', '',
    sumList, sumTicketRev, sumTicketRevUntax,
    sumInt, Math.round(sumInt / (1 + taxRate)),
    sumExt, Math.round(sumExt / (1 + taxRate)),
    sumNetCash,
    '', '', `${fmtDec(avgMargin, 1)}%`, sumRealProfit,
    '', ''
  ]);

  downloadCSV(`WeMo騎乘券報表_${rangeLabel}_${new Date().toISOString().slice(0, 10)}.csv`, rows);
  showToast(`已匯出 ${filtered.length} 筆騎乘券專案試算表 (CSV)！`, 'success');
}

export function renderProjectLibrary() {
  const filtered = getFilteredProjects();
  const taxRate = (Number(ctx.config.taxRate) || 5) / 100;
  const sumEl = document.getElementById('lib-filter-summary');

  if (sumEl) {
    if (filtered.length > 0) {
      let totRev = 0, totExt = 0, totProfit = 0, totRealRev = 0;
      filtered.forEach(p => {
        const s = p.summary || {};
        totRev += Number(s.ticketRevenue || 0);
        totExt += Number(s.totalExternalCost || 0);
        totProfit += Number(s.realTotalProfit || 0);
        totRealRev += Number(s.totalRealRevenue ?? s.ticketRevenue ?? 0);
      });
      const avgM = totRealRev > 0 ? (totProfit / totRealRev) * 100 : 0;
      sumEl.textContent = `符合 ${filtered.length} 筆 ｜ 成交總額 ${fmtCurrency(totRev)} ｜ 委外實支 ${fmtCurrency(totExt)} ｜ 總毛利 ${fmtCurrency(totProfit)}（整體毛利率 ${fmtDec(avgM, 1)}%）`;
    } else {
      sumEl.textContent = '符合 0 筆';
    }
  }

  const tbody = document.getElementById('project-library-tbody');
  if (!tbody) return;
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="py-12 text-center text-slate-400">目前沒有符合條件的已存專案，請調整篩選條件或點擊右上角「💾 儲存專案」！</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(p => {
    const isCurrent = ctx.state.id === p.id;
    const s = p.summary || {};
    const pStage = p.stage || p.stateSnapshot?.stage || 'v1';
    const isV2 = pStage === 'v2';
    const isFinal = Boolean(s.v2Finalized ?? p.stateSnapshot?.v2Finalized);

    const stageTag = isV2
      ? (isFinal
          ? `<span class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-300 font-semibold text-[10px]">✅ V2 定案</span>`
          : `<span class="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 font-semibold text-[10px]">⏳ V2 結算中</span>`)
      : `<span class="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-medium text-[10px]">V1 估算</span>`;

    const { start, end } = getProjectSchedule(p);
    const ticketRev = Number(s.ticketRevenue || 0);
    const ticketRevUntax = Number(s.ticketRevenueUntaxed ?? Math.round(ticketRev / (1 + taxRate)));
    const intCost = Number(s.totalInternalCost || 0);
    const extCost = Number(s.totalExternalCost || 0);

    const estNs = Number(s.v1NoshowRate ?? s.noshowRate ?? 0);
    const actNs = isV2 && s.v2NoshowRate !== null && s.v2NoshowRate !== undefined ? Number(s.v2NoshowRate) : null;

    const estMargin = Number(s.v1RealMarginRate ?? s.realMarginRate ?? 0);
    const actMargin = isV2 ? Number(s.v2RealMarginRate ?? s.realMarginRate ?? 0) : null;
    const baseMargin = Number(s.baseMarginRate || 0);

    const nsHtml = actNs !== null
      ? `<span class="text-slate-400">預估 ${fmtDec(estNs, 1)}%</span> → <strong class="${actNs >= estNs ? 'text-emerald-700' : 'text-rose-600'}">實際 ${fmtDec(actNs, 1)}%</strong>`
      : `預估 NS ${fmtDec(estNs, 1)}%`;

    const marginHtml = actMargin !== null
      ? `<div class="text-[10px] text-slate-400">預估 ${fmtDec(estMargin, 1)}%</div><div class="font-extrabold ${actMargin < ctx.config.targetMarginRate ? 'text-rose-600' : 'text-emerald-700'}">實際 ${fmtDec(actMargin, 1)}%</div>`
      : `<div class="font-extrabold ${estMargin < ctx.config.targetMarginRate ? 'text-rose-600' : 'text-emerald-700'}">預估 ${fmtDec(estMargin, 1)}%</div><div class="text-[10px] text-slate-400">保底 ${fmtDec(baseMargin, 1)}%</div>`;

    const updatedStr = p.updatedAt ? new Date(p.updatedAt).toLocaleString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';

    return `
      <tr class="${isCurrent ? 'bg-emerald-50/40' : 'hover:bg-slate-50'} transition">
        <td class="py-3 px-4">
          <div class="font-bold text-slate-900 flex items-center gap-1.5">
            ${escapeHtml(p.projectName || '未命名專案')}
            ${isCurrent ? '<span class="px-1.5 py-0.5 text-[10px] rounded bg-emerald-600 text-white">編輯中</span>' : ''}
          </div>
          <div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(p.clientName || '未填寫客戶')} ${p.notes ? '・' + escapeHtml(p.notes) : ''}</div>
        </td>
        <td class="py-3 px-3 whitespace-nowrap text-slate-600">
          ${(!start && !end) ? '<span class="text-slate-400">未設定</span>' : `<div class="font-medium">${escapeHtml(start || '—')}</div><div class="text-[10px] text-slate-400">～ ${escapeHtml(end || '—')}</div>`}
        </td>
        <td class="py-3 px-3 whitespace-nowrap">
          <div class="flex items-center gap-1.5">${stageTag}<span class="font-semibold text-slate-800">${escapeHtml(s.specSummary || '—')}</span></div>
          <div class="text-[10px] text-slate-500 mt-0.5">${Number(s.actualDiscount || 0)}% OFF (${formatTaiwanFold(s.actualDiscount || 0)}) ｜ ${nsHtml}</div>
        </td>
        <td class="py-3 px-3 text-right whitespace-nowrap">
          <div class="font-bold text-slate-900">${fmtCurrency(ticketRev)}</div>
          <div class="text-[10px] text-slate-400">未稅 ${fmtCurrency(ticketRevUntax)}</div>
        </td>
        <td class="py-3 px-3 text-right whitespace-nowrap">
          <div class="text-[11px] font-semibold text-amber-800">🏢 內部 ${fmtCurrency(intCost)}</div>
          <div class="text-[11px] font-bold ${extCost > 0 ? 'text-rose-600' : 'text-slate-400'}">💸 委外 ${fmtCurrency(extCost)}</div>
        </td>
        <td class="py-3 px-3 text-right whitespace-nowrap">${marginHtml}</td>
        <td class="py-3 px-3 text-slate-500 whitespace-nowrap">${updatedStr}</td>
        <td class="py-3 px-4 text-right whitespace-nowrap">
          <div class="inline-flex items-center gap-1.5">
            <button onclick="openProjectForEdit('${p.id}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-semibold transition">開啟編輯</button>
            <button onclick="duplicateSavedProject('${p.id}')" class="px-2 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium transition">複製</button>
            <button onclick="requestDeleteProject('${p.id}')" class="px-2 py-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 font-medium transition">刪除</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

export function openConfirmActionModal(title, desc, btnText, callback, allowSaveFirst = false) {
  const tEl = document.getElementById('confirm-action-title');
  const dEl = document.getElementById('confirm-action-desc');
  const bEl = document.getElementById('confirm-action-btn');
  const sEl = document.getElementById('confirm-action-save-btn');
  if (tEl) tEl.textContent = title;
  if (dEl) dEl.textContent = desc;
  if (bEl) bEl.textContent = btnText;
  if (sEl) sEl.classList.toggle('hidden', !allowSaveFirst);
  ctx.pendingConfirmCallback = callback;
  const m = document.getElementById('modal-confirm-action');
  if (m) { m.classList.remove('hidden'); m.classList.add('flex'); }
}

export function closeConfirmActionModal() {
  ctx.pendingConfirmCallback = null;
  const m = document.getElementById('modal-confirm-action');
  if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
}

export async function executeConfirmAction() {
  const cb = ctx.pendingConfirmCallback;
  closeConfirmActionModal();
  if (cb) await cb();
}

export async function executeSaveThenConfirmAction() {
  const cb = ctx.pendingConfirmCallback;
  closeConfirmActionModal();
  await saveCurrentProject(false);
  if (cb) await cb();
}

export function openProjectForEdit(id) {
  const proj = ctx.savedProjects.find(p => p.id === id);
  if (!proj || !proj.stateSnapshot) return;
  const doLoad = () => {
    ctx.state = normalizeProjectState(proj.stateSnapshot);
    ctx.state.id = proj.id;
    ctx.isDirty = false;
    closeProjectLibrary();
    ctx.renderAll();
    showToast(`已載入專案「${ctx.state.projectName}」繼續編輯`, 'success');
  };
  if (ctx.isDirty) {
    openConfirmActionModal('切換專案確認', `目前專案「${ctx.state.projectName || '未命名專案'}」尚有未儲存的變更，確定要直接切換嗎？`, '直接切換', doLoad, true);
  } else {
    doLoad();
  }
}

export async function duplicateSavedProject(id) {
  const proj = ctx.savedProjects.find(p => p.id === id);
  if (!proj) return;
  const now = new Date().toISOString();
  const newId = `vproj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const copy = clone(proj);
  copy.id = newId;
  copy.projectName = `${proj.projectName} (複本)`;
  copy.createdAt = now;
  copy.updatedAt = now;
  if (copy.stateSnapshot) {
    copy.stateSnapshot.id = newId;
    copy.stateSnapshot.projectName = copy.projectName;
  }
  ctx.savedProjects.unshift(copy);
  persistLocalCache();
  updateProjectCountBadges();
  renderProjectLibrary();
  if (ctx.isGasConnected && ctx.gasWebAppUrl) {
    try { await gasPost('saveProject', { project: copy }); } catch (err) { console.error(err); }
  }
  showToast(`已複製為「${copy.projectName}」`, 'success');
}

export function requestDeleteProject(id) {
  const proj = ctx.savedProjects.find(p => p.id === id);
  if (!proj) return;
  openConfirmActionModal('確認刪除專案', `確定要永久刪除專案「${proj.projectName}」嗎？此操作無法復原。`, '確認刪除', async () => {
    ctx.savedProjects = ctx.savedProjects.filter(p => p.id !== id);
    persistLocalCache();
    updateProjectCountBadges();
    renderProjectLibrary();
    if (ctx.isGasConnected && ctx.gasWebAppUrl) {
      try { await gasPost('deleteProject', { id }); } catch (err) { console.error(err); }
    }
    if (ctx.state.id === id) {
      ctx.state.id = null;
      markDirty();
    }
    showToast(`已刪除專案「${proj.projectName}」`, 'info');
  }, false);
}

export function requestNewProject() {
  const doCreate = () => {
    ctx.state = createBlankState();
    ctx.isDirty = false;
    ctx.renderAll();
    showToast('已建立空白騎乘券新專案', 'info');
  };
  if (ctx.isDirty) {
    openConfirmActionModal('建立新專案確認', `目前專案「${ctx.state.projectName || '未命名專案'}」尚有未儲存的變更，確定要捨棄並建立新專案嗎？`, '捨棄並新增', doCreate, true);
  } else {
    doCreate();
  }
}

export function exportAllProjectsJSON() {
  const blob = new Blob([JSON.stringify({ version: '3.2', exportedAt: new Date().toISOString(), projects: ctx.savedProjects }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `wemo-voucher-projects-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('已匯出全部騎乘券專案備份 (JSON)', 'success');
}

export function importAllProjectsJSON(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      const list = Array.isArray(parsed.projects) ? parsed.projects : [];
      if (list.length === 0) throw new Error('無專案資料');
      list.forEach(p => {
        const pid = p.id || `vproj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        p.id = pid;
        if (p.stateSnapshot) p.stateSnapshot = normalizeProjectState(p.stateSnapshot);
        const idx = ctx.savedProjects.findIndex(x => x.id === pid);
        if (idx >= 0) ctx.savedProjects[idx] = p;
        else ctx.savedProjects.unshift(p);
      });
      if (ctx.isGasConnected && ctx.gasWebAppUrl) {
        await gasPost('bulkImportProjects', { projects: list });
      }
      persistLocalCache();
      updateProjectCountBadges();
      renderProjectLibrary();
      showToast(`已成功匯入 ${list.length} 筆專案！`, 'success');
    } catch {
      showToast('匯入失敗：請確認為合法的備份 JSON 檔。', 'error');
    }
    event.target.value = '';
  };
  reader.readAsText(file);
}

// =============================================================================
// PROJECT ATTACHMENTS & BUILT-IN VIEWER (INDEXEDDB + PDF.JS + DRIVE CLOUD SYNC)
// =============================================================================
function openLocalFileDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return; }
    const req = indexedDB.open('wemo_voucher_files_v1', 1);
    req.onupgradeneeded = (e) => {
      const idb = e.target.result;
      if (!idb.objectStoreNames.contains('files')) idb.createObjectStore('files', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveLocalFile(fileRecord) {
  if (!fileRecord || !fileRecord.id) return;
  ctx.localFileCache.set(fileRecord.id, fileRecord);
  try {
    const idb = await openLocalFileDb();
    await new Promise((resolve, reject) => {
      const tx = idb.transaction('files', 'readwrite');
      tx.objectStore('files').put(fileRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* fallback to memory */ }
}

async function getLocalFile(fileId) {
  if (!fileId) return null;
  if (ctx.localFileCache.has(fileId)) return ctx.localFileCache.get(fileId);
  try {
    const idb = await openLocalFileDb();
    const found = await new Promise((resolve, reject) => {
      const tx = idb.transaction('files', 'readonly');
      const req = tx.objectStore('files').get(fileId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (found) ctx.localFileCache.set(fileId, found);
    return found;
  } catch { return null; }
}

async function deleteLocalFile(fileId) {
  if (!fileId) return;
  ctx.localFileCache.delete(fileId);
  try {
    const idb = await openLocalFileDb();
    const tx = idb.transaction('files', 'readwrite');
    tx.objectStore('files').delete(fileId);
  } catch { /* ignore */ }
}

async function uploadAttachmentToCloud(fileId, fullRec) {
  if (!ctx.isGasConnected || !ctx.gasWebAppUrl) return;
  const base64 = String(fullRec.dataUrl || '').includes(',') ? fullRec.dataUrl.split(',')[1] : '';
  if (!base64) return;
  const att = (ctx.state.attachments || []).find(a => a.id === fileId);
  if (att) { att.cloudStatus = 'uploading'; renderProjectAttachmentsBar(); }
  try {
    const res = await gasPost('uploadFile', {
      name: fullRec.name,
      mimeType: fullRec.mimeType,
      base64,
      projectName: ctx.state.projectName || '未命名票券專案',
    });
    if (res && res.driveFileId) {
      const target = (ctx.state.attachments || []).find(a => a.id === fileId);
      if (target) {
        target.driveFileId = res.driveFileId;
        target.driveUrl = res.driveUrl || '';
        target.cloudStatus = 'synced';
        markDirty();
        renderProjectAttachmentsBar();
      }
      await saveCurrentProject(false);
      showToast(`☁️ 「${fullRec.name}」已同步至雲端並自動儲存專案！`, 'success');
    }
  } catch {
    const target = (ctx.state.attachments || []).find(a => a.id === fileId);
    if (target) { target.cloudStatus = 'local'; renderProjectAttachmentsBar(); }
    showToast(`「${fullRec.name}」目前暫存於本機（若需跨電腦檢視請更新 Apps Script 並授權 Drive）`, 'warning');
  }
}

export function registerProjectAttachment(fileObj, category = '採購/廠商單據') {
  if (!fileObj || !fileObj.dataUrl) return null;
  if (!Array.isArray(ctx.state.attachments)) ctx.state.attachments = [];
  const fileId = fileObj.id || `vatt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const uploadedAt = fileObj.uploadedAt || new Date().toISOString();
  const fullRec = {
    id: fileId,
    name: fileObj.name || '未命名檔案',
    mimeType: fileObj.mimeType || 'image/png',
    dataUrl: fileObj.dataUrl,
    category,
    uploadedAt,
  };
  saveLocalFile(fullRec);

  const meta = {
    id: fileId,
    name: fullRec.name,
    mimeType: fullRec.mimeType,
    category,
    uploadedAt,
    driveFileId: fileObj.driveFileId || null,
    driveUrl: fileObj.driveUrl || '',
    cloudStatus: fileObj.driveFileId ? 'synced' : (ctx.isGasConnected ? 'uploading' : 'local'),
  };
  const existingIdx = ctx.state.attachments.findIndex(a => a.id === fileId);
  if (existingIdx >= 0) ctx.state.attachments[existingIdx] = meta;
  else ctx.state.attachments.push(meta);

  renderProjectAttachmentsBar();
  if (!meta.driveFileId && ctx.isGasConnected && ctx.gasWebAppUrl) {
    uploadAttachmentToCloud(fileId, fullRec);
  }
  return fileId;
}

export function handleQuickAttachmentUpload(event) {
  const files = Array.from(event.target?.files || []);
  if (files.length === 0) return;
  const supportedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'];
  let loaded = 0;
  files.forEach(file => {
    const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png');
    if (!supportedTypes.includes(mimeType) && !mimeType.startsWith('image/')) {
      showToast(`不支援的檔案格式：${file.name}`, 'warning');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast(`檔案超過 15MB：${file.name}`, 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      registerProjectAttachment({ name: file.name, mimeType, dataUrl: String(e.target.result || '') }, '單據附件');
      markDirty();
      loaded++;
      if (loaded === 1) showToast(`已附加「${file.name}」（點擊檔名即可預覽）`, 'success');
    };
    reader.readAsDataURL(file);
  });
  event.target.value = '';
}

export function removeProjectAttachment(fileId) {
  if (!Array.isArray(ctx.state.attachments)) return;
  const target = ctx.state.attachments.find(a => a.id === fileId);
  ctx.state.attachments = ctx.state.attachments.filter(a => a.id !== fileId);
  deleteLocalFile(fileId);
  markDirty();
  renderProjectAttachmentsBar();
  showToast(`已移除附件「${target?.name || '檔案'}」`, 'info');
}

export function renderProjectAttachmentsBar() {
  const bar = document.getElementById('project-attachments-bar');
  if (!bar) return;
  const list = Array.isArray(ctx.state.attachments) ? ctx.state.attachments : [];
  if (list.length === 0) {
    bar.innerHTML = `<span class="text-[11px] text-slate-400">尚無附加單據（可上傳客戶採購單 PO、印刷／物流報價單或發票，點檔名直接檢視）</span>`;
    return;
  }
  bar.innerHTML = list.map(att => {
    const isPdf = att.mimeType === 'application/pdf' || String(att.name || '').toLowerCase().endsWith('.pdf');
    const icon = isPdf ? '📑' : '🖼️';
    const cloudIcon = att.driveFileId
      ? `<span title="已同步至雲端">☁️</span>`
      : (att.cloudStatus === 'uploading' ? `<span class="animate-pulse">⏳</span>` : '');
    return `
      <span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50/80 border border-blue-200 text-[11px] max-w-[280px]">
        <button type="button" onclick="openFileViewer('${att.id}', '${escapeHtml(att.name)}')" class="inline-flex items-center gap-1 text-blue-700 hover:text-blue-900 font-semibold truncate cursor-pointer">
          <span>${icon}</span>${cloudIcon}<span class="underline truncate">${escapeHtml(att.name)}</span>
        </button>
        <button type="button" onclick="removeProjectAttachment('${att.id}')" class="text-slate-400 hover:text-rose-600 font-bold pl-0.5 leading-none">&times;</button>
      </span>
    `;
  }).join('');
}

function dataUrlToUint8Array(dataUrl) {
  const parts = String(dataUrl || '').split(',');
  const binStr = atob(parts[1] || '');
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
  return bytes;
}

function dataUrlToBlobUrl(dataUrl, fallbackMime = 'application/octet-stream') {
  try {
    const parts = String(dataUrl || '').split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
    return URL.createObjectURL(new Blob([dataUrlToUint8Array(dataUrl)], { type: mime }));
  } catch { return null; }
}

function revokeCurrentViewerBlob() {
  if (ctx.currentViewerBlobUrl) {
    try { URL.revokeObjectURL(ctx.currentViewerBlobUrl); } catch { /* ignore */ }
    ctx.currentViewerBlobUrl = null;
  }
}

async function renderPdfToViewer(fileObj, bodyEl) {
  bodyEl.className = 'flex-1 overflow-auto bg-slate-100/90 p-4 flex items-center justify-center min-h-[340px]';
  bodyEl.innerHTML = `<div class="py-12 text-slate-600 text-xs font-semibold">正在渲染 PDF 預覽畫面...</div>`;
  try {
    if (typeof window.pdfjsLib === 'undefined') throw new Error('PDF engine not loaded');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const pdfBytes = dataUrlToUint8Array(fileObj.dataUrl);
    let pdfDoc;
    try { pdfDoc = await window.pdfjsLib.getDocument({ data: pdfBytes }).promise; }
    catch { pdfDoc = await window.pdfjsLib.getDocument({ data: pdfBytes, disableWorker: true }).promise; }

    const wrap = document.createElement('div');
    wrap.className = 'w-full flex flex-col items-center gap-4 py-1';
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.className = 'file-viewer-pdf-canvas max-w-full h-auto rounded-xl shadow-md border border-slate-200 bg-white cursor-zoom-in';
      canvas.onclick = () => toggleFileViewerZoom();
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      wrap.appendChild(canvas);
    }
    bodyEl.innerHTML = '';
    bodyEl.className = 'flex-1 overflow-auto bg-slate-100/90 p-4 flex flex-col items-center min-h-[340px]';
    bodyEl.appendChild(wrap);
    const btnZoom = document.getElementById('btn-file-viewer-zoom');
    if (btnZoom) { btnZoom.classList.remove('hidden'); btnZoom.textContent = '🔍 放大原尺寸'; }
  } catch {
    bodyEl.innerHTML = `<div class="bg-white p-6 rounded-2xl border border-slate-200 text-center text-xs space-y-2"><div class="text-2xl">📑</div><div class="font-bold">PDF 預覽失敗，請點右上角「⬇️ 下載檔案」開啟。</div></div>`;
  }
}

export function showFileInViewer(fileObj) {
  revokeCurrentViewerBlob();
  ctx.currentViewerFile = fileObj;
  ctx.isViewerZoomed = false;
  const modal = document.getElementById('modal-file-viewer');
  const titleEl = document.getElementById('file-viewer-title');
  const bodyEl = document.getElementById('file-viewer-body');
  const btnZoom = document.getElementById('btn-file-viewer-zoom');
  const btnDl = document.getElementById('btn-file-viewer-download');
  if (!modal || !bodyEl) return;

  if (titleEl) titleEl.textContent = fileObj.name || '單據預覽';
  const isPdf = fileObj.mimeType === 'application/pdf' || String(fileObj.name || '').toLowerCase().endsWith('.pdf');
  ctx.currentViewerBlobUrl = dataUrlToBlobUrl(fileObj.dataUrl, fileObj.mimeType);
  if (btnDl) btnDl.classList.remove('hidden');

  if (isPdf) {
    if (btnZoom) btnZoom.classList.add('hidden');
    renderPdfToViewer(fileObj, bodyEl);
  } else {
    bodyEl.className = 'flex-1 overflow-auto bg-slate-100/90 p-4 flex items-center justify-center min-h-[340px]';
    if (btnZoom) { btnZoom.classList.remove('hidden'); btnZoom.textContent = '🔍 放大原尺寸'; }
    bodyEl.innerHTML = `<img id="file-viewer-img" src="${fileObj.dataUrl}" onclick="toggleFileViewerZoom()" class="max-h-[72vh] max-w-full rounded-xl shadow-md border border-slate-200 bg-white object-contain cursor-zoom-in" />`;
  }
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

export async function openFileViewer(fileId, fallbackName = '') {
  const localObj = await getLocalFile(fileId);
  if (localObj && localObj.dataUrl) { showFileInViewer(localObj); return; }

  const meta = (ctx.state.attachments || []).find(a => a.id === fileId);
  const modal = document.getElementById('modal-file-viewer');
  const titleEl = document.getElementById('file-viewer-title');
  const bodyEl = document.getElementById('file-viewer-body');
  if (!modal || !bodyEl) return;

  if (meta?.driveFileId && ctx.isGasConnected && ctx.gasWebAppUrl) {
    if (titleEl) titleEl.textContent = meta.name || fallbackName || '讀取雲端單據中...';
    bodyEl.innerHTML = `<div class="py-12 text-xs font-semibold text-slate-600">☁️ 正在從雲端硬碟讀取「${escapeHtml(meta.name)}」...</div>`;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    try {
      const res = await gasPost('getFile', { driveFileId: meta.driveFileId });
      if (res && res.base64) {
        const mimeType = res.mimeType || meta.mimeType || 'application/octet-stream';
        const rec = { id: fileId, name: meta.name || res.name, mimeType, dataUrl: `data:${mimeType};base64,${res.base64}`, uploadedAt: meta.uploadedAt, driveFileId: meta.driveFileId };
        await saveLocalFile(rec);
        showFileInViewer(rec);
        return;
      }
    } catch { /* fallthrough */ }
  }

  if (titleEl) titleEl.textContent = meta?.name || fallbackName || '找不到檔案';
  bodyEl.innerHTML = `<div class="bg-white p-6 rounded-2xl border border-slate-200 text-center text-xs max-w-md space-y-2"><div class="text-2xl">💻</div><div class="font-bold text-slate-900">此檔案僅儲存在原上傳電腦</div><p class="text-slate-600">請在原電腦重新上傳並連線 Google 試算表雲端附件庫，即可跨裝置檢視。</p></div>`;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

export function closeFileViewer() {
  revokeCurrentViewerBlob();
  ctx.currentViewerFile = null;
  const modal = document.getElementById('modal-file-viewer');
  if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
}

export function toggleFileViewerZoom() {
  const img = document.getElementById('file-viewer-img');
  const canvases = document.querySelectorAll('.file-viewer-pdf-canvas');
  const btn = document.getElementById('btn-file-viewer-zoom');
  ctx.isViewerZoomed = !ctx.isViewerZoomed;
  if (img) {
    img.className = ctx.isViewerZoomed
      ? 'max-w-none rounded-xl shadow-md border border-slate-200 bg-white cursor-zoom-out'
      : 'max-h-[72vh] max-w-full rounded-xl shadow-md border border-slate-200 bg-white object-contain cursor-zoom-in';
  }
  canvases.forEach(c => {
    c.className = ctx.isViewerZoomed
      ? 'file-viewer-pdf-canvas max-w-none rounded-xl shadow-md border border-slate-200 bg-white cursor-zoom-out'
      : 'file-viewer-pdf-canvas max-w-full h-auto rounded-xl shadow-md border border-slate-200 bg-white cursor-zoom-in';
  });
  if (btn) btn.textContent = ctx.isViewerZoomed ? '🔎 恢復適合視窗' : '🔍 放大原尺寸';
}

export function downloadCurrentViewerFile() {
  if (!ctx.currentViewerFile || !ctx.currentViewerFile.dataUrl) return;
  const a = document.createElement('a');
  a.href = ctx.currentViewerBlobUrl || ctx.currentViewerFile.dataUrl;
  a.download = ctx.currentViewerFile.name || 'wemo-voucher-attachment';
  a.click();
}
