// =============================================================================
// js/state.js — 騎乘券企業採購平台 3.2：預設規格、系統參數、共用狀態與工具函式
// =============================================================================


export const PLATFORM_LINKS = {
  voucher: 'https://bdwemo.github.io/wemovoucher/',
  ad: 'https://bdwemo.github.io/wemoadprice/',
  rental: 'https://bdwemo.github.io/wemorental/',
};

export const DEFAULT_GAS_WEBAPP_URL = '';

export const LS_KEYS = {
  gasUrl: 'wemo_voucher_gas_url_v1',
  projects: 'wemo_voucher_projects_v1',
  config: 'wemo_voucher_config_v1',
};

export function lsGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function lsSet(key, val) {
  try { localStorage.setItem(key, val); } catch { /* ignore */ }
}
export function lsRemove(key) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

export const PRESET_VOUCHERS = [
  { id: 'v30',  label: '30 元',  sub: '單張 30×1', unitFace: 30, packSize: 1, minQty: 2000 },
  { id: 'v50',  label: '50 元',  sub: '單張 50×1', unitFace: 50, packSize: 1, minQty: 1200 },
  { id: 'v80',  label: '80 元',  sub: '單張 80×1', unitFace: 80, packSize: 1, minQty: 800  },
  { id: 'v120', label: '120 元', sub: '拆張 60×2', unitFace: 60, packSize: 2, minQty: 500  },
  { id: 'v210', label: '210 元', sub: '拆張 70×3', unitFace: 70, packSize: 3, minQty: 300  },
  { id: 'v240', label: '240 元', sub: '拆張 60×4', unitFace: 60, packSize: 4, minQty: 300  },
];

export const EXTRA_COST_TEMPLATES = [
  { label: '💸 實體券印刷費', costOwner: 'external', name: '實體騎乘券印刷費', vendorName: '印刷廠商', calcType: 'perTicket', unitValue: 2, note: '依總發行單券張數計價' },
  { label: '💸 物流寄送費', costOwner: 'external', name: '票券掛號／宅配寄送費', vendorName: '物流廠商', calcType: 'fixed', unitValue: 1500, note: '固定總價' },
  { label: '💸 外部通路／代理分潤', costOwner: 'external', name: '外部通路手續費／分潤', vendorName: '通路／代理商', calcType: 'pctOfRevenue', unitValue: 5, note: '依客戶實付成交價百分比計價' },
  { label: '🏢 內部營運／設定成本', costOwner: 'internal', name: 'WeMo 內部活動與序號設定費', vendorName: 'WeMo 內部', calcType: 'fixed', unitValue: 2000, note: '不需對外匯款之內部作業成本' },
];

export const DEFAULT_EXT_TERMS = [
  '1. 本騎乘券採單張定額抵用制，單趟騎乘金額低於票面面額恕不找零；超過票面面額之差額由使用者依平台費率自費支付。',
  '2. 票券須於約定有效期限內完成歸戶與騎乘抵用，逾期自動失效，恕不辦理展延或退費。',
  '3. 適用範圍為 WeMo Scooter 全台營運區，每趟騎乘限抵用乙張，不得兌換現金、找零或轉售。',
  '4. 本報價單有效期限為報價日起 14 日內，經雙方簽章確認後視同正式採購委刊依據。',
].join('\n');

export const DEFAULT_CONFIG = {
  version: '3.2',
  updatedAt: new Date().toISOString(),
  taxRate: 5,               // 營業稅率 (%)
  costRate: 60,             // WeMo 內部票面基礎履約成本率 (%)
  avgRideAmount: 61,        // 平均單趟騎乘金額 (元)
  targetMarginRate: 40,     // 守住目標真實毛利率 (%)
  minOrderAmount: 60000,    // 最低採購門檻 (元)
  noshowTiers: {
    low:     { key: 'low',     name: '低',   rangeText: '0% – 15%',  repRate: 10.0, baseDiscount: 12.5 },
    med:     { key: 'med',     name: '中',   rangeText: '15% – 30%', repRate: 22.5, baseDiscount: 15.0 },
    medHigh: { key: 'medHigh', name: '中高', rangeText: '30% – 50%', repRate: 40.0, baseDiscount: 20.0 },
    high:    { key: 'high',    name: '高',   rangeText: '50% 以上',  repRate: 55.0, baseDiscount: 25.0 },
  },
  amountTiers: [
    { min: 60000,  max: 149999,    label: '6萬 ~ 15萬',  bonus: 0.0 },
    { min: 150000, max: 299999,    label: '15萬 ~ 30萬', bonus: 2.5 },
    { min: 300000, max: 499999,    label: '30萬 ~ 50萬', bonus: 5.0 },
    { min: 500000, max: 999999999, label: '50萬以上',   bonus: 7.5 },
  ],
};

// Google Apps Script 後端程式碼（支援 VoucherProjects / VoucherSettings 與 Google Drive 雲端附件庫）
export const GAS_SCRIPT_SOURCE = [
  'var DRIVE_FOLDER_NAME = "WeMo_騎乘券報價平台_附件庫";',
  '',
  'function doGet(e) {',
  '  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : "getAll";',
  '  if (action === "getAll") {',
  '    return jsonResponse({ ok: true, driveEnabled: true, projects: readAllProjects(), settings: readSettings() });',
  '  }',
  '  return jsonResponse({ ok: false, error: "Unknown action" });',
  '}',
  '',
  'function doPost(e) {',
  '  var body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : "{}");',
  '  if (body.action === "uploadFile" && body.base64) {',
  '    return handleUploadFile(body);',
  '  }',
  '  if (body.action === "getFile" && body.driveFileId) {',
  '    return handleGetFile(body.driveFileId);',
  '  }',
  '  var lock = LockService.getScriptLock();',
  '  lock.waitLock(15000);',
  '  try {',
  '    var action = body.action;',
  '    if (action === "saveProject" && body.project) { upsertProject(body.project); return jsonResponse({ ok: true }); }',
  '    if (action === "deleteProject" && body.id) { deleteProjectById(body.id); return jsonResponse({ ok: true }); }',
  '    if (action === "bulkImportProjects" && Array.isArray(body.projects)) { body.projects.forEach(function(p) { upsertProject(p); }); return jsonResponse({ ok: true, count: body.projects.length }); }',
  '    if (action === "saveSettings" && body.settings) { saveSettings(body.settings); return jsonResponse({ ok: true }); }',
  '    return jsonResponse({ ok: false, error: "Invalid action" });',
  '  } catch (err) {',
  '    return jsonResponse({ ok: false, error: String(err) });',
  '  } finally {',
  '    lock.releaseLock();',
  '  }',
  '}',
  '',
  'function getOrCreateDriveFolder() {',
  '  var folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);',
  '  if (folders.hasNext()) return folders.next();',
  '  return DriveApp.createFolder(DRIVE_FOLDER_NAME);',
  '}',
  '',
  'function handleUploadFile(body) {',
  '  try {',
  '    var folder = getOrCreateDriveFolder();',
  '    var safeProj = String(body.projectName || "未命名票券專案").replace(/[\\\\/:*?"<>|]/g, "_").slice(0, 40);',
  '    var fileName = safeProj + "_" + String(body.name || "attachment");',
  '    var mimeType = String(body.mimeType || "application/octet-stream");',
  '    var bytes = Utilities.base64Decode(body.base64);',
  '    var blob = Utilities.newBlob(bytes, mimeType, fileName);',
  '    var file = folder.createFile(blob);',
  '    return jsonResponse({ ok: true, driveFileId: file.getId(), driveUrl: file.getUrl(), fileName: file.getName() });',
  '  } catch (err) {',
  '    return jsonResponse({ ok: false, error: "雲端上傳失敗：" + String(err) });',
  '  }',
  '}',
  '',
  'function handleGetFile(driveFileId) {',
  '  try {',
  '    var file = DriveApp.getFileById(String(driveFileId));',
  '    var blob = file.getBlob();',
  '    var base64 = Utilities.base64Encode(blob.getBytes());',
  '    return jsonResponse({ ok: true, name: file.getName(), mimeType: blob.getContentType(), base64: base64 });',
  '  } catch (err) {',
  '    return jsonResponse({ ok: false, error: "無法讀取雲端檔案：" + String(err) });',
  '  }',
  '}',
  '',
  'function getOrCreateSheet(name, headers) {',
  '  var ss = SpreadsheetApp.getActiveSpreadsheet();',
  '  var sheet = ss.getSheetByName(name);',
  '  if (!sheet) { sheet = ss.insertSheet(name); sheet.appendRow(headers); sheet.setFrozenRows(1); }',
  '  return sheet;',
  '}',
  '',
  'function readAllProjects() {',
  '  var sheet = getOrCreateSheet("VoucherProjects", ["id", "projectName", "clientName", "stage", "startDate", "endDate", "ticketRevenue", "internalCost", "externalCost", "realMarginRate", "updatedAt", "payloadJson"]);',
  '  var data = sheet.getDataRange().getValues();',
  '  var list = [];',
  '  for (var i = 1; i < data.length; i++) {',
  '    var raw = data[i][11] || data[i][10];',
  '    if (!raw) continue;',
  '    try { list.push(JSON.parse(raw)); } catch (err) {}',
  '  }',
  '  list.sort(function(a, b) { return String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")); });',
  '  return list;',
  '}',
  '',
  'function upsertProject(proj) {',
  '  var sheet = getOrCreateSheet("VoucherProjects", ["id", "projectName", "clientName", "stage", "startDate", "endDate", "ticketRevenue", "internalCost", "externalCost", "realMarginRate", "updatedAt", "payloadJson"]);',
  '  if (sheet.getLastColumn() < 12) { sheet.getRange(1, 1, 1, 12).setValues([["id", "projectName", "clientName", "stage", "startDate", "endDate", "ticketRevenue", "internalCost", "externalCost", "realMarginRate", "updatedAt", "payloadJson"]]); }',
  '  var data = sheet.getDataRange().getValues();',
  '  var s = proj.summary || {};',
  '  var rowVals = [proj.id || "", proj.projectName || "", proj.clientName || "", proj.stage || "v1", proj.startDate || "", proj.endDate || "", s.ticketRevenue || 0, s.totalInternalCost || 0, s.totalExternalCost || 0, s.realMarginRate || 0, proj.updatedAt || new Date().toISOString(), JSON.stringify(proj)];',
  '  for (var i = 1; i < data.length; i++) { if (String(data[i][0]) === String(proj.id)) { sheet.getRange(i + 1, 1, 1, rowVals.length).setValues([rowVals]); return; } }',
  '  sheet.appendRow(rowVals);',
  '}',
  '',
  'function deleteProjectById(id) {',
  '  var sheet = getOrCreateSheet("VoucherProjects", ["id", "projectName", "clientName", "stage", "startDate", "endDate", "ticketRevenue", "internalCost", "externalCost", "realMarginRate", "updatedAt", "payloadJson"]);',
  '  var data = sheet.getDataRange().getValues();',
  '  for (var i = data.length - 1; i >= 1; i--) { if (String(data[i][0]) === String(id)) { sheet.deleteRow(i + 1); return; } }',
  '}',
  '',
  'function readSettings() {',
  '  var sheet = getOrCreateSheet("VoucherSettings", ["key", "updatedAt", "payloadJson"]);',
  '  var data = sheet.getDataRange().getValues();',
  '  for (var i = 1; i < data.length; i++) { if (String(data[i][0]) === "global" && data[i][2]) { try { return JSON.parse(data[i][2]); } catch (err) { return null; } } }',
  '  return null;',
  '}',
  '',
  'function saveSettings(settingsObj) {',
  '  var sheet = getOrCreateSheet("VoucherSettings", ["key", "updatedAt", "payloadJson"]);',
  '  var data = sheet.getDataRange().getValues();',
  '  var rowVals = ["global", new Date().toISOString(), JSON.stringify(settingsObj)];',
  '  for (var i = 1; i < data.length; i++) { if (String(data[i][0]) === "global") { sheet.getRange(i + 1, 1, 1, rowVals.length).setValues([rowVals]); return; } }',
  '  sheet.appendRow(rowVals);',
  '}',
  '',
  'function jsonResponse(obj) {',
  '  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);',
  '}',
].join('\n');

export function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function createVoucherItemFromPreset(presetId = 'v30', overrides = {}) {
  const found = PRESET_VOUCHERS.find(v => v.id === presetId);
  const unitFace = found ? found.unitFace : 100;
  const packSize = found ? found.packSize : 1;
  const packQty = found ? found.minQty : 600;
  const defaultTitle = found
    ? (found.packSize > 1 ? `${found.label}組合券 (${found.unitFace}元×${found.packSize}張)` : `${found.label}單張騎乘券`)
    : '自訂面額騎乘券';
  return {
    id: `vi_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    presetId: found ? found.id : 'custom',
    title: defaultTitle,
    unitFace,
    packSize,
    packQty,
    v2ActualRedeemed: null,
    ...overrides,
  };
}

export function createBlankState() {
  const today = new Date().toISOString().split('T')[0];
  const end90 = new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0];
  return {
    id: null,
    createdAt: null,
    updatedAt: null,
    projectName: '新騎乘券採購專案',
    bundleCode: '',
    clientName: '',
    handlerName: '',
    objective: '拓展 WeMo 企業騎乘券採購營收與會員騎乘活躍度',
    startDate: today,
    endDate: end90,
    notes: '',
    activeTab: 'internal', // 'internal' | 'external'
    stage: 'v1',           // 'v1' | 'v2'
    v1Snapshot: null,
    v2ActualAvgRide: null,
    v2SettlementNotes: '',
    v2Finalized: false,
    v2FinalizedAt: null,
    voucherItems: [createVoucherItemFromPreset('v30')],
    noshowRate: 10.0,
    underRideMode: 'face', // 'face' | 'avg'
    includeExtraSelfPay: true,
    actualDiscount: 12.5,
    extraCosts: [],
    attachments: [],
    extQuoteConfig: {
      deliveryMethod: '電子序號檔（Excel 加密交付）',
      paymentTerms: '簽約確認後開立統一發票，發票開立後 30 日內匯款完成。',
      validDays: 14,
      termsText: DEFAULT_EXT_TERMS,
    },
  };
}

// 相容舊版單一規格專案存檔，自動升級為多規格陣列與 V1/V2 結構
export function normalizeProjectState(raw) {
  const base = createBlankState();
  const s = { ...base, ...clone(raw || {}) };
  if (!Array.isArray(s.voucherItems) || s.voucherItems.length === 0) {
    const presetId = s.selectedPresetId || 'custom';
    const found = PRESET_VOUCHERS.find(v => v.id === presetId);
    const uFace = Math.max(1, Number(s.unitFace) || (found ? found.unitFace : 30));
    const pSize = Math.max(1, Number(s.packSize) || (found ? found.packSize : 1));
    const pQty = Math.max(1, Number(s.packQty) || (found ? found.minQty : 2000));
    s.voucherItems = [
      createVoucherItemFromPreset(presetId, {
        title: pSize > 1 ? `${uFace * pSize}元組合券 (${uFace}元×${pSize}張)` : `${uFace}元單張騎乘券`,
        unitFace: uFace,
        packSize: pSize,
        packQty: pQty,
      }),
    ];
  } else {
    s.voucherItems = s.voucherItems.map(it => ({
      id: it.id || `vi_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      presetId: it.presetId || 'custom',
      title: it.title || `${Number(it.unitFace) || 30}元騎乘券`,
      unitFace: Math.max(1, Number(it.unitFace) || 30),
      packSize: Math.max(1, Number(it.packSize) || 1),
      packQty: Math.max(0, Number(it.packQty) ?? 1),
      v2ActualRedeemed: (it.v2ActualRedeemed !== undefined && it.v2ActualRedeemed !== null && it.v2ActualRedeemed !== '')
        ? Number(it.v2ActualRedeemed)
        : null,
    }));
  }
  if (!Array.isArray(s.extraCosts)) s.extraCosts = [];
  if (!Array.isArray(s.attachments)) s.attachments = [];
  s.extQuoteConfig = { ...base.extQuoteConfig, ...(s.extQuoteConfig || {}) };
  if (!s.stage) s.stage = 'v1';
  if (s.v2Finalized === undefined) s.v2Finalized = false;
  if (!s.activeTab) s.activeTab = 'internal';
  if (s.includeExtraSelfPay === undefined) s.includeExtraSelfPay = true;
  return s;
}

export const ctx = {
  gasWebAppUrl: (DEFAULT_GAS_WEBAPP_URL || lsGet(LS_KEYS.gasUrl) || '').trim(),
  isGasConnected: false,
  lastSyncTime: null,
  savedProjects: [],
  isDirty: false,
  pendingConfirmCallback: null,
  localFileCache: new Map(),
  currentViewerFile: null,
  currentViewerBlobUrl: null,
  isViewerZoomed: false,
  pafDraft: null,
  config: clone(DEFAULT_CONFIG),
  state: createBlankState(),
  renderAll: () => {},
};

// 格式化工具
export const fmt = (n) => new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 }).format(Math.round(n || 0));
export const fmtDec = (n, d = 1) => new Intl.NumberFormat('zh-TW', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n || 0);

export function fmtCurrency(num) {
  const n = Number(num) || 0;
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.round(Math.abs(n)).toLocaleString('zh-TW')}`;
}

export function formatTaiwanFold(discountPct) {
  const d = Number(discountPct) || 0;
  if (d <= 0) return '原價 (無折扣)';
  const remain = Number((100 - d).toFixed(2));
  const fold = remain / 10; // 例如 12.5% OFF -> 87.5 / 10 = 8.75 折；5% OFF -> 95 / 10 = 9.5 折
  const foldText = Number(fold.toFixed(2)).toString();
  return `${foldText} 折`;
}

export function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

export function buildSpecSummaryText(voucherItems) {
  const items = Array.isArray(voucherItems) ? voucherItems.filter(i => Number(i.packQty) > 0) : [];
  if (items.length === 0) return '尚未設定規格';
  if (items.length === 1) {
    const it = items[0];
    const pFace = (Number(it.unitFace) || 0) * (Number(it.packSize) || 1);
    return it.packSize > 1
      ? `${pFace}元(${it.unitFace}×${it.packSize}) × ${fmt(it.packQty)}套`
      : `${it.unitFace}元 × ${fmt(it.packQty)}張`;
  }
  const first = items[0];
  const firstText = first.packSize > 1 ? `${first.unitFace * first.packSize}元×${fmt(first.packQty)}套` : `${first.unitFace}元×${fmt(first.packQty)}張`;
  return `混搭 ${items.length} 規格（${firstText} 等）`;
}

export function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const colors = {
    success: 'bg-slate-900 text-white border-emerald-500/50',
    info: 'bg-slate-800 text-white border-slate-600',
    warning: 'bg-amber-600 text-white border-amber-400',
    error: 'bg-rose-600 text-white border-rose-400',
  };
  const el = document.createElement('div');
  el.className = `px-4 py-2.5 rounded-xl shadow-xl border text-xs font-semibold flex items-center gap-2 transition-all transform translate-y-2 opacity-0 ${colors[type] || colors.info}`;
  el.textContent = message;
  container.appendChild(el);
  requestAnimationFrame(() => el.classList.remove('translate-y-2', 'opacity-0'));
  setTimeout(() => {
    el.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => el.remove(), 300);
  }, 2800);
}

export function markDirty() {
  ctx.isDirty = true;
  updateHeaderStatusBar();
}

export function updateHeaderStatusBar() {
  const state = ctx.state;
  const titleEl = document.getElementById('header-project-title');
  if (titleEl) titleEl.textContent = state.projectName || '未命名騎乘券專案';

  const stageBadge = document.getElementById('header-stage-badge');
  if (stageBadge) {
    if (state.stage === 'v2' && state.v2Finalized) {
      stageBadge.textContent = '✅ V2 結算定案';
      stageBadge.className = 'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500 text-slate-950';
    } else if (state.stage === 'v2') {
      stageBadge.textContent = '⏳ V2 兌換結算中';
      stageBadge.className = 'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-400 text-slate-950';
    } else {
      stageBadge.textContent = 'V1 報價估算';
      stageBadge.className = 'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-400 text-slate-950';
    }
  }

  const saveInd = document.getElementById('header-save-indicator');
  if (saveInd) {
    if (ctx.isDirty) {
      saveInd.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-400/40';
      saveInd.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>未儲存變更`;
    } else if (state.id) {
      saveInd.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40';
      saveInd.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>已儲存`;
    } else {
      saveInd.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-800 text-slate-300 border border-slate-700';
      saveInd.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span>尚未建立存檔`;
    }
  }
}
