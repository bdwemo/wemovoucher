// =============================================================================
// js/ui.js — 騎乘券企業採購平台 3.2：多規格購物車、V1/V2 兌換結算、雙分頁與彈窗控制
// =============================================================================

import {
  PRESET_VOUCHERS, EXTRA_COST_TEMPLATES, DEFAULT_CONFIG, ctx,
  clone, fmt, fmtDec, fmtCurrency, formatTaiwanFold, escapeHtml,
  createVoucherItemFromPreset, createBlankState,
  showToast, markDirty, updateHeaderStatusBar,
} from './state.js';
import {
  getNoshowTierByRate, computeFinancialMetrics,
  exportInternalProjectCSV, exportExternalSafeCSV,
} from './calc.js';
import {
  initCloudStorage, saveConfigToCloud, syncFromGoogleSheet,
  openCloudSyncModal, closeCloudSyncModal, saveAndTestGasUrl, disconnectGasUrl, copyGasScriptCode,
  openProjectLibrary, closeProjectLibrary, renderProjectLibrary,
  saveCurrentProject, requestNewProject, openProjectForEdit, duplicateSavedProject, requestDeleteProject,
  exportAllProjectsJSON, importAllProjectsJSON, exportFilteredProjectsCSV, clearProjectLibraryDateFilter,
  openConfirmActionModal, closeConfirmActionModal, executeConfirmAction, executeSaveThenConfirmAction,
  handleQuickAttachmentUpload, removeProjectAttachment, renderProjectAttachmentsBar,
  openFileViewer, closeFileViewer, toggleFileViewerZoom, downloadCurrentViewerFile,
} from './cloud.js';
import {
  renderExternalDocument, updateExtQuoteField,
  openPafModal, closePafModal, updatePafDraftField, downloadVoucherPafWordDoc,
} from './paf.js';

// =============================================================================
// METADATA, TABS & EXAMPLE LOADER
// =============================================================================

function navigateToPlatform(targetKey) {
  const urls = {
    voucher: 'https://bdwemo.github.io/wemovoucher/',
    ad: 'https://bdwemo.github.io/wemoadprice/',
    rental: 'https://bdwemo.github.io/wemorental/',
  };
  const base = urls[targetKey];
  if (!base || targetKey === 'voucher') return;
  const code = (ctx.state?.bundleCode || '').trim();
  const dest = code ? `${base}?bundle=${encodeURIComponent(code)}` : base;
  window.location.href = dest;
}

function renderPlatformSwitcherBar() {
  if (document.getElementById('wemo-platform-switcher-bar')) return;
  const header = document.querySelector('header');
  if (!header) return;
  const nav = document.createElement('div');
  nav.id = 'wemo-platform-switcher-bar';
  nav.className = 'w-full border-b border-slate-800 bg-slate-950/90 no-print';
  const tabs = [
    { key: 'voucher', label: '🎫 騎乘票券' },
    { key: 'ad', label: '🛵 廣告版位' },
    { key: 'rental', label: '⚡ 企業租車' },
  ];
  nav.innerHTML = `
    <div class="max-w-7xl mx-auto px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div class="inline-flex items-center gap-1 p-0.5 rounded-lg border bg-slate-800/90 border-slate-700">
        ${tabs.map(t => `<button type="button" onclick="navigateToPlatform('${t.key}')" class="px-2.5 py-1 rounded-md font-bold transition ${t.key === 'voucher' ? 'bg-emerald-500 text-slate-950 shadow-xs' : 'text-slate-300 hover:text-white hover:bg-slate-700/70'}">${t.label}</button>`).join('')}
      </div>
      <div class="text-[11px] text-slate-400 hidden sm:block">WeMo B2B 業務報價協作平台・填入母專案編號切換可自動帶入關聯</div>
    </div>
  `;
  header.insertBefore(nav, header.firstChild);
}


function applyThemeAVisuals() {
  if (!document.getElementById('wemo-theme-a-style')) {
    const st = document.createElement('style');
    st.id = 'wemo-theme-a-style';
    st.textContent = `
  header {
    background: linear-gradient(180deg, #0f172a 0%, #111827 100%) !important;
    border-bottom: 1px solid #1e293b !important;
  }
`;
    document.head.appendChild(st);
  }
  // 確保三個平台的切換列統一為方案 A 深邃暗色風格
  const nav = document.getElementById('wemo-platform-switcher-bar');
  if (nav) {
    nav.className = 'w-full border-b border-slate-800 bg-slate-950/95 no-print';
    const tabs = [
      { key: 'voucher', label: '🎫 騎乘票券' },
      { key: 'ad', label: '🛵 廣告版位' },
      { key: 'rental', label: '⚡ 企業租車' },
    ];
    nav.innerHTML = `
      <div class="max-w-7xl mx-auto px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div class="inline-flex items-center gap-1 p-0.5 rounded-lg border bg-slate-900 border-slate-700/80">
          ${tabs.map(t => `<button type="button" onclick="navigateToPlatform('${t.key}')" class="px-2.5 py-1 rounded-md font-bold transition ${t.key === 'voucher' ? 'bg-emerald-500 text-slate-950 shadow-xs' : 'text-slate-300 hover:text-white hover:bg-slate-800'}">${t.label}</button>`).join('')}
        </div>
        <div class="text-[11px] text-slate-400 hidden sm:block">WeMo B2B 業務報價協作平台・填入母專案編號切換可自動帶入關聯</div>
      </div>
    `;
  }
  // 在標題旁補上方案 A 專屬小 Icon（若尚未插入）
  if (!document.getElementById('wemo-theme-a-icon')) {
    const header = document.querySelector('header');
    const titleEl = header?.querySelector('h1, #header-project-title');
    if (titleEl && titleEl.parentElement) {
      const badge = document.createElement('div');
      badge.id = 'wemo-theme-a-icon';
      badge.className = 'w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center shadow-md shrink-0';
      badge.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 text-slate-950" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/></svg>`;
      // 若為廣告/租車平台，將原本純文字或舊綠底圓角方塊替換為統一風格小 Icon
      const existingIcon = titleEl.parentElement.parentElement?.querySelector('.bg-emerald-600.text-white.rounded-xl, .bg-emerald-500.rounded-xl');
      if (existingIcon && existingIcon.tagName === 'DIV') {
        existingIcon.replaceWith(badge);
      } else if (!true) {
        titleEl.parentElement.insertBefore(badge, titleEl.parentElement.firstChild);
        titleEl.parentElement.classList.add('flex', 'items-center', 'gap-2.5');
      }
    }
  }
}

function renderBundleCodeField() {
  const projInput = document.getElementById('meta-project');
  if (!projInput || !projInput.parentElement) return;
  let wrap = document.getElementById('meta-bundle-code-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'meta-bundle-code-wrap';
    wrap.className = 'sm:col-span-1 lg:col-span-2';
    wrap.innerHTML = `
      <label class="block text-[11px] font-semibold text-indigo-700 mb-1">🔗 組合包母專案編號（選填）</label>
      <input id="meta-bundle-code" type="text" placeholder="例：2026-TM-01（跨平台合併用）"
        class="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50/40 focus:bg-white text-xs font-semibold text-indigo-900 outline-none focus:ring-2 focus:ring-indigo-500"
        oninput="updateMeta('bundleCode', this.value)" />
    `;
    projInput.parentElement.insertAdjacentElement('afterend', wrap);
  }
  const el = document.getElementById('meta-bundle-code');
  if (el && document.activeElement !== el) el.value = ctx.state.bundleCode || '';
}

function applyUrlBundleParamIfPresent() {
  try {
    const params = new URLSearchParams(window.location.search);
    const b = (params.get('bundle') || '').trim();
    if (b && !ctx.state.id && !ctx.state.bundleCode) {
      ctx.state.bundleCode = b;
      showToast(`已自動帶入組合包母專案編號：${b}`, 'info');
    }
  } catch { /* ignore */ }
}

function updateMeta(field, val) {
  ctx.state[field] = val;
  markDirty();
  if (ctx.state.activeTab === 'external') renderExternalDocument(computeFinancialMetrics());
}

function setActiveTab(tab) {
  ctx.state.activeTab = tab === 'external' ? 'external' : 'internal';
  renderAll();
}

function loadMixedExample() {
  const doLoad = () => {
    const s = createBlankState();
    s.projectName = '票券_科技大廠福委會_三節混搭騎乘券案';
    s.clientName = '範例科技股份有限公司職工福利委員會';
    s.handlerName = 'WeMo 業務部';
    s.noshowRate = 18.0; // 中級 No-show
    s.actualDiscount = 15.0;
    s.voucherItems = [
      createVoucherItemFromPreset('v30', { title: '員工普獎 - 30元單張券', packQty: 2000 }),
      createVoucherItemFromPreset('v80', { title: '部門績優加碼 - 80元單張券', packQty: 500 }),
      createVoucherItemFromPreset('v240', { title: '主管禮遇包 - 240元組合(60×4)', packQty: 250 }),
    ];
    s.extraCosts = [
      { id: `ec_${Date.now()}_1`, costOwner: 'external', name: '實體禮封與序號卡印製', vendorName: '合作印刷廠', calcType: 'fixed', unitValue: 4500, note: '主管禮遇包實體印製' },
      { id: `ec_${Date.now()}_2`, costOwner: 'internal', name: 'WeMo 內部企業專屬歸戶頁設定', vendorName: 'WeMo 內部', calcType: 'fixed', unitValue: 1500, note: '' },
    ];
    ctx.state = s;
    ctx.isDirty = false;
    renderAll();
    showToast('已載入「多規格混搭＋委外印刷」範例專案（總牌價 $160,000）', 'success');
  };
  if (ctx.isDirty) {
    openConfirmActionModal('載入混搭範例將覆蓋目前內容', '目前專案尚有未儲存變更，確定要載入範例嗎？', '直接載入', doLoad, true);
  } else {
    doLoad();
  }
}

// =============================================================================
// FEATURE 1: MULTI-SPEC VOUCHER SHOPPING CART
// =============================================================================
function addPresetToCart(presetId) {
  if (!Array.isArray(ctx.state.voucherItems)) ctx.state.voucherItems = [];
  const newItem = createVoucherItemFromPreset(presetId);
  // 若目前清單只有 1 筆且數量為 0，直接替換該筆；否則加入購物車成為混搭組合
  if (ctx.state.voucherItems.length === 1 && Number(ctx.state.voucherItems[0].packQty) === 0) {
    ctx.state.voucherItems[0] = newItem;
  } else {
    ctx.state.voucherItems.push(newItem);
  }
  markDirty();
  renderAll();
  showToast(`已加入「${newItem.title}」至採購清單`, 'success');
}

function resetCartToSingle(presetId = 'v30') {
  ctx.state.voucherItems = [createVoucherItemFromPreset(presetId)];
  markDirty();
  renderAll();
  showToast('已重設為單一規格清單', 'info');
}

function updateCartItemField(idx, field, val) {
  const item = ctx.state.voucherItems?.[idx];
  if (!item) return;
  if (field === 'title') {
    item.title = val;
  } else if (field === 'unitFace') {
    item.unitFace = Math.max(1, parseFloat(val) || 1);
    item.presetId = 'custom';
  } else if (field === 'packSize') {
    item.packSize = Math.max(1, parseInt(val, 10) || 1);
    item.presetId = 'custom';
  } else if (field === 'packQty') {
    item.packQty = Math.max(0, parseInt(val, 10) || 0);
  }
  markDirty();
  renderAll({ skipCartRebuild: true });
}

function removeCartItem(idx) {
  if (!Array.isArray(ctx.state.voucherItems)) return;
  if (ctx.state.voucherItems.length <= 1) {
    ctx.state.voucherItems[0].packQty = 0;
    markDirty();
    renderAll();
    return;
  }
  ctx.state.voucherItems.splice(idx, 1);
  markDirty();
  renderAll();
}

function fillToListPrice(targetAmount) {
  if (!Array.isArray(ctx.state.voucherItems) || ctx.state.voucherItems.length === 0) {
    ctx.state.voucherItems = [createVoucherItemFromPreset('v30')];
  }
  const items = ctx.state.voucherItems;
  const lastIdx = items.length - 1;
  let otherSum = 0;
  for (let i = 0; i < lastIdx; i++) {
    const pFace = (Number(items[i].unitFace) || 1) * (Number(items[i].packSize) || 1);
    otherSum += pFace * (Number(items[i].packQty) || 0);
  }
  const lastItem = items[lastIdx];
  const lastPackFace = Math.max(1, (Number(lastItem.unitFace) || 1) * (Number(lastItem.packSize) || 1));
  if (items.length === 1) {
    lastItem.packQty = Math.ceil(targetAmount / lastPackFace);
  } else {
    const gap = Math.max(0, targetAmount - otherSum);
    if (gap === 0) {
      showToast(`前幾項規格合計已達 ${fmtCurrency(otherSum)}（超過目標 ${fmtCurrency(targetAmount)}）`, 'info');
      return;
    }
    lastItem.packQty = Math.ceil(gap / lastPackFace);
  }
  markDirty();
  renderAll();
}

// =============================================================================
// FEATURE 4: STAGE 1 (V1 ESTIMATION) -> STAGE 2 (V2 ACTUAL REDEMPTION SETTLEMENT)
// =============================================================================
function lockV1AndEnterV2() {
  const mV1 = computeFinancialMetrics({ forceStage: 'v1' });
  if (mV1.totalSingleTickets <= 0) {
    showToast('請先在採購清單輸入至少一項票券數量再進入階段 2', 'warning');
    return;
  }
  ctx.state.v1Snapshot = {
    listPrice: mV1.listPrice,
    discountPct: mV1.discountPct,
    ticketRevenue: mV1.ticketRevenue,
    v1NoshowRate: mV1.v1NoshowRate,
    v1AvgRide: mV1.activeAvgRide,
    v1EstRedeemedTotal: mV1.redeemedTickets,
    totalSingleTickets: mV1.totalSingleTickets,
    totalInternalCost: mV1.totalInternalCost,
    totalExternalCost: mV1.totalExternalCost,
    baseProfit: mV1.baseProfit,
    baseMarginRate: Number(mV1.baseMarginRate.toFixed(1)),
    realTotalProfit: mV1.realTotalProfit,
    realMarginRate: Number(mV1.realMarginRate.toFixed(1)),
    netCashRetention: mV1.netCashRetention,
    takenAt: new Date().toISOString(),
  };

  const v1RedeemedRatio = 1 - (Math.max(0, Math.min(95, Number(ctx.state.noshowRate) || 0)) / 100);
  ctx.state.voucherItems.forEach(it => {
    const single = Math.round((Number(it.packSize) || 1) * (Number(it.packQty) || 0));
    if (it.v2ActualRedeemed === null || it.v2ActualRedeemed === undefined) {
      it.v2ActualRedeemed = Math.round(single * v1RedeemedRatio);
    } else {
      it.v2ActualRedeemed = Math.min(single, Math.max(0, Number(it.v2ActualRedeemed) || 0));
    }
  });

  if (!ctx.state.v2ActualAvgRide || Number(ctx.state.v2ActualAvgRide) <= 0) {
    ctx.state.v2ActualAvgRide = ctx.config.avgRideAmount || 61;
  }

  ctx.state.stage = 'v2';
  ctx.state.v2Finalized = false;
  markDirty();
  renderAll();
  showToast('已鎖定 V1 報價估算並進入階段 2！可輸入到期實際兌換張數與廠商最終發票金額。', 'success');
}

function returnToV1() {
  ctx.state.stage = 'v1';
  markDirty();
  renderAll();
  showToast('已返回階段 1 檢視 V1 報價估算（階段 2 結算資料已保留）', 'info');
}

function updateV2ItemRedeemed(idx, val) {
  if (ctx.state.v2Finalized) return;
  const it = ctx.state.voucherItems?.[idx];
  if (!it) return;
  const single = Math.round((Number(it.packSize) || 1) * (Number(it.packQty) || 0));
  it.v2ActualRedeemed = Math.max(0, Math.min(single, Math.round(Number(val) || 0)));
  markDirty();
  renderAll({ skipV2TableRebuild: true });
}

function updateV2ItemNoshowCount(idx, val) {
  if (ctx.state.v2Finalized) return;
  const it = ctx.state.voucherItems?.[idx];
  if (!it) return;
  const single = Math.round((Number(it.packSize) || 1) * (Number(it.packQty) || 0));
  const nsCount = Math.max(0, Math.min(single, Math.round(Number(val) || 0)));
  it.v2ActualRedeemed = single - nsCount;
  markDirty();
  renderAll({ skipV2TableRebuild: false });
}

function applyV2QuickPreset(mode) {
  if (ctx.state.v2Finalized) {
    showToast('結算已鎖定，請先點選「🔓 解除最終鎖定」', 'warning');
    return;
  }
  const v1Ratio = 1 - (Math.max(0, Math.min(95, Number(ctx.state.noshowRate) || 0)) / 100);
  ctx.state.voucherItems.forEach(it => {
    const single = Math.round((Number(it.packSize) || 1) * (Number(it.packQty) || 0));
    it.v2ActualRedeemed = mode === 'full' ? single : Math.round(single * v1Ratio);
  });
  if (mode === 'v1') ctx.state.v2ActualAvgRide = ctx.config.avgRideAmount || 61;
  markDirty();
  renderAll();
  showToast(mode === 'full' ? '已帶入 100% 全數兌換（0% No-show）' : '已還原為 V1 預估兌換張數與客單價', 'info');
}

function updateV2AvgRide(val) {
  if (ctx.state.v2Finalized) return;
  ctx.state.v2ActualAvgRide = Math.max(1, Number(val) || ctx.config.avgRideAmount || 61);
  markDirty();
  renderAll({ skipV2TableRebuild: true });
}

function finalizeV2Settlement() {
  openConfirmActionModal(
    '確認鎖定階段 2 最終結算版本？',
    '鎖定後，實際兌換張數、客單價與委外廠商費用將轉為唯讀保護狀態，並於專案庫標記為「✅ V2 定案」。',
    '✅ 確認鎖定結算',
    () => {
      ctx.state.v2Finalized = true;
      ctx.state.v2FinalizedAt = new Date().toISOString();
      markDirty();
      renderAll();
      showToast('🎉 已鎖定階段 2 最終結算！請記得點擊「💾 儲存專案」保存。', 'success');
    },
    false
  );
}

function unlockV2Settlement() {
  ctx.state.v2Finalized = false;
  markDirty();
  renderAll();
  showToast('已解除最終鎖定，可繼續修改實際兌換與結算資料', 'info');
}

// =============================================================================
// NO-SHOW, UNDER-RIDE & EXTRA COSTS
// =============================================================================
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

function setIncludeExtraSelfPay(flag) {
  ctx.state.includeExtraSelfPay = Boolean(flag);
  markDirty();
  renderAll();
  showToast(ctx.state.includeExtraSelfPay ? '已切換：計入客單超額自費（營運視角）' : '已切換：純看本批票券毛利（財務視角）', 'info');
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

function addExtraCostFromTemplate(templateIdx) {
  if (ctx.state.stage === 'v2' && ctx.state.v2Finalized) {
    showToast('V2 最終結算已鎖定，請先解除鎖定再修改費用', 'warning');
    return;
  }
  const tpl = EXTRA_COST_TEMPLATES[templateIdx];
  if (!Array.isArray(ctx.state.extraCosts)) ctx.state.extraCosts = [];
  const item = tpl
    ? { id: `ec_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, costOwner: tpl.costOwner, name: tpl.name, vendorName: tpl.vendorName, calcType: tpl.calcType, unitValue: tpl.unitValue, note: tpl.note }
    : { id: `ec_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, costOwner: 'external', name: '新委外廠商費用', vendorName: '', calcType: 'fixed', unitValue: 0, note: '' };
  ctx.state.extraCosts.push(item);
  markDirty();
  renderAll();
  showToast(`已新增「${item.name}」`, 'info');
}

function updateExtraCostField(idx, field, val) {
  if (ctx.state.stage === 'v2' && ctx.state.v2Finalized) return;
  const item = ctx.state.extraCosts?.[idx];
  if (!item) return;
  if (field === 'unitValue') item.unitValue = Math.max(0, Number(val) || 0);
  else item[field] = val;
  markDirty();
  renderAll({ skipExtraCostRebuild: field === 'name' || field === 'vendorName' || field === 'unitValue' });
}

function removeExtraCostItem(idx) {
  if (ctx.state.stage === 'v2' && ctx.state.v2Finalized) return;
  if (!Array.isArray(ctx.state.extraCosts)) return;
  ctx.state.extraCosts.splice(idx, 1);
  markDirty();
  renderAll();
}

// =============================================================================
// RENDERING COMPONENTS
// =============================================================================
function renderPresetButtons() {
  const container = document.getElementById('preset-buttons-container');
  if (!container) return;
  const html = PRESET_VOUCHERS.map(v => `
    <button type="button" onclick="addPresetToCart('${v.id}')"
      class="p-2.5 rounded-xl border border-slate-200 bg-white hover:border-emerald-500 hover:bg-emerald-50/50 text-left transition flex flex-col justify-between group shadow-2xs">
      <div class="flex items-center justify-between">
        <span class="text-sm font-extrabold text-slate-900 group-hover:text-emerald-800 tabular-nums">${v.label}</span>
        <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 group-hover:bg-emerald-600 group-hover:text-white text-slate-600 transition">＋加入</span>
      </div>
      <span class="text-[11px] font-medium text-slate-500 mt-0.5">${v.sub}（低消 ${fmt(v.minQty)}${v.packSize > 1 ? '套' : '張'}）</span>
    </button>
  `).join('') + `
    <button type="button" onclick="addPresetToCart('custom')"
      class="p-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:border-slate-900 hover:bg-white text-left transition flex flex-col justify-between group">
      <div class="flex items-center justify-between">
        <span class="text-sm font-extrabold text-slate-800">自訂規格</span>
        <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 group-hover:bg-slate-900 group-hover:text-white text-slate-700 transition">＋新增</span>
      </div>
      <span class="text-[11px] text-slate-500 mt-0.5">自由設定面額與拆張</span>
    </button>
  `;
  container.innerHTML = html;
}

function renderCartTable(m, skipRebuild = false) {
  const tbody = document.getElementById('voucher-cart-tbody');
  const countBadge = document.getElementById('cart-item-count-badge');
  if (countBadge) countBadge.textContent = `${m.itemBreakdowns.length} 項規格 ｜ 總發行 ${fmt(m.totalSingleTickets)} 張`;
  if (!tbody) return;

  if (skipRebuild) {
    const rows = tbody.querySelectorAll('tr[data-cart-idx]');
    if (rows.length === m.itemBreakdowns.length) {
      m.itemBreakdowns.forEach((b, idx) => {
        const tr = rows[idx];
        const unitLabel = tr.querySelector('[data-cell="unitSuffix"]');
        if (unitLabel) unitLabel.textContent = b.packSize > 1 ? '套' : '張';
        const singleCell = tr.querySelector('[data-cell="singleTickets"]');
        if (singleCell) singleCell.textContent = `${fmt(b.singleTickets)} 張`;
        const subCell = tr.querySelector('[data-cell="listSubtotal"]');
        if (subCell) subCell.textContent = fmtCurrency(b.listSubtotal);
      });
      return;
    }
  }

  tbody.innerHTML = m.itemBreakdowns.map((b, idx) => `
    <tr data-cart-idx="${idx}" class="hover:bg-slate-50/80 transition">
      <td class="py-2 px-2">
        <input type="text" value="${escapeHtml(b.title)}" placeholder="例如：員工普獎 30元券"
          class="w-full min-w-[135px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 text-xs outline-none focus:ring-2 focus:ring-slate-900"
          oninput="updateCartItemField(${idx}, 'title', this.value)" />
      </td>
      <td class="py-2 px-1.5">
        <input type="number" min="1" value="${b.unitFace}"
          class="w-20 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-right font-bold text-slate-900 text-xs tabular-nums outline-none focus:ring-2 focus:ring-slate-900"
          oninput="updateCartItemField(${idx}, 'unitFace', this.value)" />
      </td>
      <td class="py-2 px-1.5">
        <input type="number" min="1" value="${b.packSize}"
          class="w-16 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-right font-bold text-slate-900 text-xs tabular-nums outline-none focus:ring-2 focus:ring-slate-900"
          oninput="updateCartItemField(${idx}, 'packSize', this.value)" />
      </td>
      <td class="py-2 px-1.5">
        <div class="flex items-center justify-end gap-1">
          <input type="number" min="0" step="1" value="${b.packQty}"
            class="w-24 px-2 py-1.5 rounded-lg border border-emerald-400 bg-white text-right font-extrabold text-emerald-900 text-xs tabular-nums outline-none focus:ring-2 focus:ring-emerald-500"
            oninput="updateCartItemField(${idx}, 'packQty', this.value)" />
          <span data-cell="unitSuffix" class="text-[11px] font-bold text-slate-500 w-4">${b.packSize > 1 ? '套' : '張'}</span>
        </div>
      </td>
      <td data-cell="singleTickets" class="py-2 px-2 text-right text-xs text-slate-600 font-medium whitespace-nowrap tabular-nums">${fmt(b.singleTickets)} 張</td>
      <td data-cell="listSubtotal" class="py-2 px-2.5 text-right text-xs font-extrabold text-slate-900 whitespace-nowrap tabular-nums">${fmtCurrency(b.listSubtotal)}</td>
      <td class="py-2 px-1.5 text-center">
        <button type="button" onclick="removeCartItem(${idx})" class="text-slate-400 hover:text-rose-600 font-bold text-base leading-none" title="移除此規格">&times;</button>
      </td>
    </tr>
  `).join('');
}

function renderV2SettlementPanel(m, skipTableRebuild = false) {
  const panel = document.getElementById('v2-settlement-panel');
  if (!panel) return;
  const s = ctx.state;
  const isV2 = s.stage === 'v2';
  panel.classList.toggle('hidden', !isV2);
  if (!isV2) return;

  const isFinal = Boolean(s.v2Finalized);
  const pill = document.getElementById('v2-status-pill');
  if (pill) {
    pill.textContent = isFinal ? '✅ 已鎖定最終結算版本' : '⏳ 到期兌換與廠商結算中';
    pill.className = isFinal
      ? 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300'
      : 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300';
  }

  ['btn-v2-preset-v1', 'btn-v2-preset-full', 'btn-v2-finalize'].forEach(id => {
    document.getElementById(id)?.classList.toggle('hidden', isFinal);
  });
  document.getElementById('btn-v2-unlock')?.classList.toggle('hidden', !isFinal);

  const avgInput = document.getElementById('v2-actual-avg-ride');
  if (avgInput) {
    avgInput.disabled = isFinal;
    if (document.activeElement !== avgInput) avgInput.value = m.activeAvgRide;
  }
  const noteInput = document.getElementById('v2-settlement-notes');
  if (noteInput) {
    noteInput.disabled = isFinal;
    if (document.activeElement !== noteInput) noteInput.value = s.v2SettlementNotes || '';
  }

  const tbody = document.getElementById('v2-redemption-tbody');
  if (tbody && !skipTableRebuild) {
    tbody.innerHTML = m.itemBreakdowns.filter(b => b.singleTickets > 0).map(b => `
      <tr class="border-b border-slate-100">
        <td class="py-2.5 px-3 font-bold text-slate-900">${escapeHtml(b.title)}<div class="text-[10px] text-slate-400 font-normal">單張 $${fmt(b.unitFace)}</div></td>
        <td class="py-2.5 px-3 text-right font-semibold">${fmt(b.singleTickets)} 張</td>
        <td class="py-2.5 px-3 text-right text-slate-500">${fmt(b.v1EstRedeemed)} 張 <span class="text-[10px]">(NS ${fmtDec(s.noshowRate, 1)}%)</span></td>
        <td class="py-2 px-3 text-right">
          <input type="number" min="0" max="${b.singleTickets}" value="${Math.round(b.itemRedeemed)}" ${isFinal ? 'disabled' : ''}
            class="w-28 px-2.5 py-1.5 rounded-lg border ${isFinal ? 'bg-slate-100 border-slate-200 text-slate-600' : 'bg-white border-sky-400 text-sky-900 focus:ring-2 focus:ring-sky-500'} text-right font-extrabold outline-none tabular-nums"
            oninput="updateV2ItemRedeemed(${b.idx}, this.value)" />
        </td>
        <td class="py-2 px-3 text-right">
          <input type="number" min="0" max="${b.singleTickets}" value="${Math.round(b.itemNoshowTickets)}" ${isFinal ? 'disabled' : ''}
            class="w-24 px-2 py-1.5 rounded-lg border ${isFinal ? 'bg-slate-100 border-slate-200 text-slate-500' : 'bg-white border-slate-300 text-slate-700 focus:ring-2 focus:ring-sky-500'} text-right font-semibold outline-none tabular-nums"
            onchange="updateV2ItemNoshowCount(${b.idx}, this.value)" />
        </td>
        <td class="py-2.5 px-3 text-right font-extrabold ${b.itemNoshowRate >= s.noshowRate ? 'text-emerald-700' : 'text-rose-600'}" id="v2-row-ns-${b.idx}">
          ${fmtDec(b.itemNoshowRate, 1)}%
        </td>
      </tr>
    `).join('');
  } else if (tbody && skipTableRebuild) {
    m.itemBreakdowns.forEach(b => {
      const nsCell = document.getElementById(`v2-row-ns-${b.idx}`);
      if (nsCell) nsCell.textContent = `${fmtDec(b.itemNoshowRate, 1)}%`;
    });
  }

  // V1 vs V2 Diff Cards
  const diffGrid = document.getElementById('v2-diff-grid');
  const v1 = s.v1Snapshot || computeFinancialMetrics({ forceStage: 'v1' });
  if (diffGrid && v1) {
    const nsDiff = m.effectiveNoshowRate - (v1.v1NoshowRate ?? s.noshowRate);
    const profitDiff = m.realTotalProfit - v1.realTotalProfit;
    diffGrid.innerHTML = `
      <div class="bg-white rounded-xl border border-sky-200 p-3.5 tabular-nums">
        <div class="text-[11px] text-slate-500">No-show 未兌換率（預估 → 實際）</div>
        <div class="text-sm font-extrabold text-slate-900 mt-1">${fmtDec(v1.v1NoshowRate ?? s.noshowRate, 1)}% → <span class="${nsDiff >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtDec(m.effectiveNoshowRate, 1)}%</span></div>
        <div class="text-[11px] font-semibold ${nsDiff >= 0 ? 'text-emerald-600' : 'text-rose-600'} mt-0.5">
          偏差 ${nsDiff >= 0 ? '+' : ''}${fmtDec(nsDiff, 1)}%（未兌換 ${fmt(m.noshowTickets)} 張）
        </div>
      </div>
      <div class="bg-white rounded-xl border border-sky-200 p-3.5 tabular-nums">
        <div class="text-[11px] text-slate-500">🏢 WeMo 內部總成本（V1 → V2 含稅）</div>
        <div class="text-sm font-extrabold text-slate-900 mt-1">${fmtCurrency(v1.totalInternalCost)} → ${fmtCurrency(m.totalInternalCost)}</div>
        <div class="text-[11px] text-slate-500 mt-0.5">未稅：${fmtCurrency(m.totalInternalCostUntaxed)}（實際客單 $${m.activeAvgRide}）</div>
      </div>
      <div class="bg-white rounded-xl border border-sky-200 p-3.5 tabular-nums">
        <div class="text-[11px] text-slate-500">💸 委外廠商實支（V1 → V2 含稅）</div>
        <div class="text-sm font-extrabold text-slate-900 mt-1">${fmtCurrency(v1.totalExternalCost)} → ${fmtCurrency(m.totalExternalCost)}</div>
        <div class="text-[11px] text-slate-500 mt-0.5">現金淨留存：${fmtCurrency(m.netCashRetention)}</div>
      </div>
      <div class="bg-white rounded-xl border border-emerald-200 p-3.5 tabular-nums">
        <div class="text-[11px] text-emerald-800 font-semibold">真實總毛利 / 毛利率（V1 → V2）</div>
        <div class="text-sm font-extrabold text-slate-900 mt-1">${fmtCurrency(v1.realTotalProfit)} → <span class="${profitDiff >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${fmtCurrency(m.realTotalProfit)}</span></div>
        <div class="text-[11px] font-bold ${m.realMarginRate >= ctx.config.targetMarginRate ? 'text-emerald-700' : 'text-rose-600'} mt-0.5">
          ${fmtDec(v1.realMarginRate, 1)}% → ${fmtDec(m.realMarginRate, 1)}%（${profitDiff >= 0 ? '+' : ''}${fmtCurrency(profitDiff)}）
        </div>
      </div>
    `;
  }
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
  const isLocked = ctx.state.stage === 'v2' && ctx.state.v2Finalized;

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
        <select ${isLocked ? 'disabled' : ''} class="px-2 py-1.5 rounded-lg border font-bold outline-none ${item.isExternal ? 'border-rose-300 bg-white text-rose-700' : 'border-amber-300 bg-white text-amber-800'}"
          onchange="updateExtraCostField(${idx}, 'costOwner', this.value)">
          <option value="external" ${item.isExternal ? 'selected' : ''}>💸 委外廠商實支（需對外付款）</option>
          <option value="internal" ${!item.isExternal ? 'selected' : ''}>🏢 WeMo 內部成本（不對外匯款）</option>
        </select>
        <input type="text" ${isLocked ? 'disabled' : ''} value="${escapeHtml(item.name)}" placeholder="費用項目名稱"
          class="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-slate-900"
          oninput="updateExtraCostField(${idx}, 'name', this.value)" />
        <input type="text" ${isLocked ? 'disabled' : ''} value="${escapeHtml(item.vendorName || '')}" placeholder="廠商／部門名稱"
          class="w-32 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 outline-none focus:ring-2 focus:ring-slate-900"
          oninput="updateExtraCostField(${idx}, 'vendorName', this.value)" />
        ${!isLocked ? `<button type="button" onclick="removeExtraCostItem(${idx})" class="px-2 py-1 text-slate-400 hover:text-rose-600 font-bold text-base leading-none" title="移除">&times;</button>` : ''}
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div class="flex flex-wrap items-center gap-2">
          <select ${isLocked ? 'disabled' : ''} class="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-medium outline-none"
            onchange="updateExtraCostField(${idx}, 'calcType', this.value)">
            <option value="fixed" ${item.calcType === 'fixed' ? 'selected' : ''}>固定總價 (含稅 NT$)</option>
            <option value="perTicket" ${item.calcType === 'perTicket' ? 'selected' : ''}>依總發行單券張數 (元/張)</option>
            <option value="perPack" ${item.calcType === 'perPack' ? 'selected' : ''}>依採購套數 (元/套)</option>
            <option value="pctOfRevenue" ${item.calcType === 'pctOfRevenue' ? 'selected' : ''}>依成交價抽成 (%)</option>
          </select>
          <div class="flex items-center gap-1">
            <input type="number" ${isLocked ? 'disabled' : ''} min="0" step="${item.calcType === 'pctOfRevenue' ? '0.5' : '1'}" value="${item.unitValue}"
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
  const voucherIntCost = m.voucherOnlyFulfillCost + m.extraInternalCost;
  const voucherIntCostUntaxed = Math.round(voucherIntCost / (1 + m.taxRate));
  const intSub = m.extraInternalCost > 0
    ? `未稅 ${fmtCurrency(voucherIntCostUntaxed)}（票面履約 ${fmtCurrency(m.voucherOnlyFulfillCost)} + 額外 ${fmtCurrency(m.extraInternalCost)}）`
    : `未稅 ${fmtCurrency(voucherIntCostUntaxed)}（僅計本批票券履約 ${fmtCurrency(m.voucherOnlyFulfillCost)}）`;

  el.innerHTML = `
    <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm tabular-nums">
      <div class="text-xs text-slate-500">客戶實付成交價（含稅 ${taxPct}%）</div>
      <div class="text-2xl font-extrabold text-slate-900 mt-1">${fmtCurrency(m.ticketRevenue)}</div>
      <div class="text-[11px] text-slate-500 mt-1">未稅換算：${fmtCurrency(m.ticketRevenueUntaxed)} ｜ ${formatTaiwanFold(m.discountPct)}</div>
    </div>
    <div class="bg-white rounded-2xl border border-amber-200 p-4 shadow-sm tabular-nums">
      <div class="text-xs font-semibold text-amber-800">🏢 本批票券履約成本（含稅 ${taxPct}%）</div>
      <div class="text-2xl font-extrabold text-amber-700 mt-1">${fmtCurrency(voucherIntCost)}</div>
      <div class="text-[11px] text-slate-500 mt-1">${intSub}</div>
    </div>
    <div class="bg-white rounded-2xl border border-rose-200 p-4 shadow-sm tabular-nums">
      <div class="text-xs font-semibold text-rose-700">💸 委外廠商實支（含稅 ${taxPct}%）</div>
      <div class="text-2xl font-extrabold text-rose-600 mt-1">${fmtCurrency(m.totalExternalCost)}</div>
      <div class="text-[11px] text-slate-500 mt-1">未稅 ${fmtCurrency(m.totalExternalCostUntaxed)} ｜ 實付扣委外留存 ${fmtCurrency(m.netCashRetention)}</div>
    </div>
    <div class="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-2xl border border-emerald-200 p-4 shadow-sm tabular-nums">
      <div class="text-xs font-semibold text-emerald-800">${m.isV2 ? '階段 2 實際結算真實毛利' : '營運預估真實毛利 / 毛利率'}</div>
      <div class="text-2xl font-extrabold ${isUnderTarget ? 'text-rose-600' : 'text-emerald-700'} mt-1">${fmtCurrency(m.realTotalProfit)}</div>
      <div class="text-xs font-bold ${isUnderTarget ? 'text-rose-600' : 'text-emerald-700'} mt-1">真實 ${fmtDec(m.realMarginRate, 1)}%（保底 ${fmtDec(m.baseMarginRate, 1)}%）</div>
    </div>
  `;
}

export function renderAll(options = {}) {
  const state = ctx.state;
  const config = ctx.config;
  const m = computeFinancialMetrics();
  const isV2 = state.stage === 'v2';

  const setVal = (id, v) => { const el = document.getElementById(id); if (el && document.activeElement !== el) el.value = v ?? ''; };
  setVal('meta-project', state.projectName);
  setVal('meta-client', state.clientName);
  setVal('meta-handler', state.handlerName);
  setVal('meta-start', state.startDate);
  setVal('meta-end', state.endDate);
  setVal('meta-notes', state.notes);
  setVal('inputNoshowRate', state.noshowRate);
  setVal('sliderNoshowRate', Math.min(70, Number(state.noshowRate) || 0));
  setVal('inputActualDiscount', state.actualDiscount);
  setVal('sliderActualDiscount', Math.min(50, Number(state.actualDiscount) || 0));

  // External tab config fields
  setVal('ext-delivery-method', state.extQuoteConfig?.deliveryMethod);
  setVal('ext-valid-days', state.extQuoteConfig?.validDays ?? 14);
  setVal('ext-payment-terms', state.extQuoteConfig?.paymentTerms);
  setVal('ext-terms-text', state.extQuoteConfig?.termsText);

  updateHeaderStatusBar();
  renderPlatformSwitcherBar();
  applyThemeAVisuals();
  renderBundleCodeField();
  renderProjectAttachmentsBar();

  // Stage controls
  document.getElementById('stage-v1-controls')?.classList.toggle('hidden', isV2);
  const v2Ctrl = document.getElementById('stage-v2-controls');
  if (v2Ctrl) { v2Ctrl.classList.toggle('hidden', !isV2); v2Ctrl.classList.toggle('flex', isV2); }

  // Workspace tabs
  const isInt = state.activeTab !== 'external';
  document.getElementById('view-internal')?.classList.toggle('hidden', !isInt);
  document.getElementById('view-external')?.classList.toggle('hidden', isInt);
  const tabInt = document.getElementById('tab-internal');
  const tabExt = document.getElementById('tab-external');
  if (tabInt && tabExt) {
    tabInt.className = isInt
      ? 'px-4 sm:px-5 py-3 text-sm font-bold border-b-2 border-emerald-600 text-emerald-700 bg-white rounded-t-lg'
      : 'px-4 sm:px-5 py-3 text-sm font-semibold border-b-2 border-transparent text-slate-500 hover:text-slate-800 rounded-t-lg';
    tabExt.className = !isInt
      ? 'px-4 sm:px-5 py-3 text-sm font-bold border-b-2 border-emerald-600 text-emerald-700 bg-white rounded-t-lg'
      : 'px-4 sm:px-5 py-3 text-sm font-semibold border-b-2 border-transparent text-slate-500 hover:text-slate-800 rounded-t-lg';
  }

  renderPresetButtons();
  renderCartTable(m, Boolean(options.skipCartRebuild));
  renderV2SettlementPanel(m, Boolean(options.skipV2TableRebuild));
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

  // Threshold alert box
  document.getElementById('displayListPrice').textContent = fmtCurrency(m.listPrice);
  const box = document.getElementById('thresholdAlertBox');
  const title = document.getElementById('thresholdTitle');
  const sub = document.getElementById('thresholdSub');
  if (m.listPrice < config.minOrderAmount) {
    const diff = config.minOrderAmount - m.listPrice;
    box.className = 'rounded-xl p-3 bg-amber-50 border border-amber-300 flex items-center justify-between gap-2';
    title.className = 'text-xs font-bold text-amber-900';
    title.textContent = `合計未達 ${fmtCurrency(config.minOrderAmount)} 最低採購門檻（差 ${fmtCurrency(diff)}）`;
    sub.className = 'text-[11px] text-amber-800';
    sub.textContent = '未滿 6 萬建議不予批量折扣（階梯上限 0%）';
  } else {
    box.className = 'rounded-xl p-3 bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2';
    title.className = 'text-xs font-bold text-emerald-900';
    title.textContent = `合計已達批量採購門檻（${m.amtTier.label}級距）`;
    sub.className = 'text-[11px] text-emerald-700';
    sub.textContent = `混搭合併牌價加成：+${m.amtTier.bonus.toFixed(1)}%（No-show ${m.nsTier.name}級起步 ${m.nsTier.baseDiscount}%）`;
  }

  // No-show badge
  document.getElementById('noshowBadgeLabel').textContent = isV2
    ? `V1 預估 ${state.noshowRate}% ｜ V2 實際 ${fmtDec(m.effectiveNoshowRate, 1)}%`
    : `${m.nsTier.name} (${state.noshowRate}%)`;

  // Card 4: Avg ride explanation (handles mixed specs cleanly)
  document.getElementById('avgRideHeaderVal').textContent = m.activeAvgRide;
  const effectTag = document.getElementById('ticketEffectTag');
  const effectExp = document.getElementById('rideEffectExplanation');
  if (m.hasUnderAvgItem && m.hasOverAvgItem) {
    effectTag.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-900';
    effectTag.textContent = '多規格雙向混合精算';
    effectExp.innerHTML = `目前採購清單包含<strong>小於 ${m.activeAvgRide} 元</strong>與<strong>大於 ${m.activeAvgRide} 元</strong>之混搭規格：小面額券已逐項計入客人原價自費補差額營收（共 <strong>+${fmtCurrency(m.extraSelfPayRevenue)}</strong>）；大面額券則依下方所選模式計算履約成本。`;
  } else if (m.hasUnderAvgItem) {
    effectTag.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-900';
    effectTag.textContent = `超額補差額 (+${fmtCurrency(m.extraSelfPayRevenue)})`;
    effectExp.innerHTML = `清單內單張面額小於平均騎乘 <strong>${m.activeAvgRide} 元</strong>。${isV2 ? '實際' : '預估'}已兌換的 <strong>${fmt(m.redeemedTickets)} 張</strong>券，將帶動客人<strong>原價自費補差額共 ${fmtCurrency(m.extraSelfPayRevenue)}</strong>（不享折扣，貢獻 ${100 - config.costRate}% 標準毛利）。`;
  } else if (m.hasOverAvgItem) {
    effectTag.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-900';
    effectTag.textContent = '大面額未騎滿效應';
    effectExp.innerHTML = `清單內單張面額大於平均騎乘 <strong>${m.activeAvgRide} 元</strong>。請在下方選擇要用「原本面額」保守估算，或「平均騎乘 ${m.activeAvgRide} 元」認列未用完餘額省下之履約成本。`;
  } else {
    effectTag.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-800';
    effectTag.textContent = '貼齊平均騎乘金額';
    effectExp.innerHTML = `目前單張面額與平均騎乘金額（${m.activeAvgRide} 元）一致，無額外補差額或未用完餘額。`;
  }

  // Card 5: Dual-track discount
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

  // Card 6: Dual-Perspective P&L
  document.getElementById('baseRevenue').textContent = fmtCurrency(m.ticketRevenue);
  document.getElementById('baseInternalCost').textContent = `-${fmtCurrency(m.baseInternalTotalCost)}`;
  document.getElementById('baseExternalCost').textContent = `-${fmtCurrency(m.totalExternalCost)}`;
  document.getElementById('baseProfit').textContent = fmtCurrency(m.baseProfit);
  document.getElementById('baseMarginRate').textContent = `${m.baseMarginRate.toFixed(1)}%`;

  document.getElementById('realPerspectiveTitle').textContent = isV2 ? '視角二：階段 2 實際結算毛利' : '視角二：營運預估真實毛利';
  const realTitleEl = document.getElementById('realPerspectiveTitle');
  if (realTitleEl && realTitleEl.parentElement) {
    let toggleBar = document.getElementById('extra-selfpay-toggle-bar');
    if (!toggleBar) {
      toggleBar = document.createElement('div');
      toggleBar.id = 'extra-selfpay-toggle-bar';
      toggleBar.className = 'flex items-center gap-1 p-1 rounded-xl bg-white border border-emerald-200 mb-2.5 text-[11px]';
      realTitleEl.parentElement.insertAdjacentElement('afterend', toggleBar);
    }
    const inc = m.includeExtraSelfPay !== false;
    toggleBar.innerHTML = `
      <button type="button" onclick="setIncludeExtraSelfPay(true)" class="flex-1 py-1 px-2 rounded-lg font-bold transition ${inc ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'}">含客單超額自費（營運）</button>
      <button type="button" onclick="setIncludeExtraSelfPay(false)" class="flex-1 py-1 px-2 rounded-lg font-bold transition ${!inc ? 'bg-slate-800 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'}">純看票券本身（財務）</button>
    `;
  }
  document.getElementById('realTicketRev').textContent = fmtCurrency(m.ticketRevenue);
  const extraRevEl = document.getElementById('realExtraRev');
  if (extraRevEl) {
    extraRevEl.textContent = m.includeExtraSelfPay ? `+${fmtCurrency(m.extraSelfPayRevenue)}` : '未計入 ($0)';
    extraRevEl.className = m.includeExtraSelfPay ? 'font-semibold text-blue-700' : 'font-medium text-slate-400';
  }
  document.getElementById('realInternalCostLabel').textContent = `③ 本批票券履約成本 (${config.costRate}%)`;
  document.getElementById('realInternalCost').textContent = `-${fmtCurrency(m.voucherOnlyFulfillCost + m.extraInternalCost)}`;
  document.getElementById('realExternalCost').textContent = `-${fmtCurrency(m.totalExternalCost)}`;
  document.getElementById('noshowSavedCost').textContent = `+${fmtCurrency(m.noshowSavedCost)}`;
  document.getElementById('realNetCash').textContent = fmtCurrency(m.netCashRetention);

  const extraRow = document.getElementById('extraProfitBreakdownRow');
  const extraLbl = document.getElementById('extraProfitBreakdownLabel');
  const extraVal = document.getElementById('extraProfitBreakdownVal');
  if (m.extraSelfPayProfit > 0) {
    extraRow.classList.remove('hidden');
    extraLbl.textContent = `↳ 超額自費貢獻純利 (${100 - config.costRate}%)`;
    extraVal.textContent = `+${fmtCurrency(m.extraSelfPayProfit)}`;
  } else if (m.underFaceSavedCost > 0) {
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

  if (!isInt) renderExternalDocument(m);
  if (window.lucide) window.lucide.createIcons();
}

// =============================================================================
// MATRIX MODAL, SETTINGS & COPY SUMMARY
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

function copyQuoteSummary() {
  const s = ctx.state;
  const m = computeFinancialMetrics();
  const itemLines = m.itemBreakdowns.filter(b => b.packQty > 0).map(b =>
    `  - ${b.title}：$${fmt(b.unitFace)}×${b.packSize} × ${fmt(b.packQty)}${b.packSize > 1 ? '套' : '張'} (共 ${fmt(b.singleTickets)}張) = 牌價 ${fmtCurrency(b.listSubtotal)}`
  );
  const externalLines = m.extraCostBreakdown.filter(x => x.isExternal).map(x => `  - ${x.name}${x.vendorName ? ` (${x.vendorName})` : ''}：${fmtCurrency(x.amount)}`);
  const internalExtraLines = m.extraCostBreakdown.filter(x => !x.isExternal).map(x => `  - ${x.name}：${fmtCurrency(x.amount)}`);

  const lines = [
    `【WeMo 騎乘券企業採購報價與毛利評估摘要（${m.isV2 ? 'V2 實際結算' : 'V1 報價估算'}）】`,
    `• 專案名稱：${s.projectName || '未命名專案'}${s.clientName ? `（客戶：${s.clientName}）` : ''}`,
    `• 票券效期：${s.startDate || '待定'} ~ ${s.endDate || '待定'}`,
    `• 採購規格明細（共發行 ${fmt(m.totalSingleTickets)} 張）：`,
    ...itemLines,
    `• 採購牌價總額：${fmtCurrency(m.listPrice)}`,
    `• 報價折扣：${s.actualDiscount}% OFF (${formatTaiwanFold(s.actualDiscount)})，折讓 ${fmtCurrency(m.discountAmount)}`,
    `• 客戶實付成交價：${fmtCurrency(m.ticketRevenue)}（含稅）／ 未稅 ${fmtCurrency(m.ticketRevenueUntaxed)}`,
    `----------------------------------`,
    `• 🏢 WeMo 內部總成本：${fmtCurrency(m.totalInternalCost)}（票面履約 ${fmtCurrency(m.voucherOnlyFulfillCost)} ＋ 超額履約 ${fmtCurrency(m.extraSelfPayFulfillCost)} ＋ 額外內部 ${fmtCurrency(m.extraInternalCost)}）`,
    ...internalExtraLines,
    `• 💸 委外廠商實支（需付款給外部廠商）：${fmtCurrency(m.totalExternalCost)}`,
    ...(externalLines.length > 0 ? externalLines : ['  - 無額外委外付款項目']),
    `• 💵 實付扣除委外後現金留存：${fmtCurrency(m.netCashRetention)}`,
    `----------------------------------`,
    `• ${m.isV2 ? `實際結算 No-show：${fmtDec(m.effectiveNoshowRate, 1)}%（V1 預估 ${s.noshowRate}%）` : `主管評估 No-show：${m.nsTier.name}級 (${s.noshowRate}%)`}`,
    `• 公司階梯建議上限：${m.tierMaxDiscount.toFixed(1)}% OFF ｜ 守住 ${ctx.config.targetMarginRate}% 真實毛利極限：${m.marginLimitDiscount.toFixed(1)}% OFF`,
    `• 帳面保底毛利 (0% No-show)：${fmtCurrency(m.baseProfit)} (${m.baseMarginRate.toFixed(1)}%)`,
    `• ${m.isV2 ? '階段 2 實際結算真實毛利' : '營運預估真實毛利'} (客單${m.activeAvgRide}元)：${fmtCurrency(m.realTotalProfit)} (${m.realMarginRate.toFixed(1)}%)`,
  ];

  const ta = document.createElement('textarea');
  ta.value = lines.join('\n');
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast('📋 已複製完整報價與成本結構摘要！', 'success');
  } catch {
    showToast('複製失敗，請手動選取複製', 'warning');
  }
  document.body.removeChild(ta);
}

// =============================================================================
// INPUT BINDING & BOOTSTRAP
// =============================================================================
function bindInputEvents() {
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
  navigateToPlatform, updateMeta, setActiveTab, loadMixedExample,
  addPresetToCart, resetCartToSingle, updateCartItemField, removeCartItem, fillToListPrice,
  lockV1AndEnterV2, returnToV1, updateV2ItemRedeemed, updateV2ItemNoshowCount, applyV2QuickPreset,
  updateV2AvgRide, finalizeV2Settlement, unlockV2Settlement,
  selectNoshowTier, setUnderRideMode, setIncludeExtraSelfPay, applyRecommendedDiscount,
  addExtraCostFromTemplate, updateExtraCostField, removeExtraCostItem,
  toggleMatrixModal, applyMatrixCell, toggleSettingsDrawer, saveConfigAndClose, resetDefaultConfig, copyQuoteSummary,
  exportInternalProjectCSV, exportExternalSafeCSV, updateExtQuoteField,
  openPafModal, closePafModal, updatePafDraftField, downloadVoucherPafWordDoc,
  openCloudSyncModal, closeCloudSyncModal, saveAndTestGasUrl, syncFromGoogleSheet, disconnectGasUrl, copyGasScriptCode,
  openProjectLibrary, closeProjectLibrary, renderProjectLibrary,
  saveCurrentProject, requestNewProject, openProjectForEdit, duplicateSavedProject, requestDeleteProject,
  exportAllProjectsJSON, importAllProjectsJSON, exportFilteredProjectsCSV, clearProjectLibraryDateFilter,
  closeConfirmActionModal, executeConfirmAction, executeSaveThenConfirmAction,
  handleQuickAttachmentUpload, removeProjectAttachment, openFileViewer, closeFileViewer, toggleFileViewerZoom, downloadCurrentViewerFile,
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeFileViewer(); closePafModal(); closeConfirmActionModal(); closeCloudSyncModal(); closeProjectLibrary();
    document.getElementById('matrixModal')?.classList.add('hidden');
    document.getElementById('settingsDrawer')?.classList.add('hidden');
  }
});

renderExtraCostTemplates();
bindInputEvents();
applyUrlBundleParamIfPresent();
initCloudStorage();

