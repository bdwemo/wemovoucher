// =============================================================================
// js/state.js — 騎乘券企業採購平台：預設規格、系統參數、共用狀態 (ctx) 與工具函式
// =============================================================================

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

// 快速新增額外成本範本（明確區分「委外廠商實支」vs「WeMo 內部成本」）
export const EXTRA_COST_TEMPLATES = [
  { label: '💸 實體券印刷費', costOwner: 'external', name: '實體騎乘券印刷費', vendorName: '印刷廠商', calcType: 'perTicket', unitValue: 2, note: '依總發行單券張數計價' },
  { label: '💸 物流寄送費', costOwner: 'external', name: '票券掛號／宅配寄送費', vendorName: '物流廠商', calcType: 'fixed', unitValue: 1500, note: '固定總價' },
  { label: '💸 外部通路／代理分潤', costOwner: 'external', name: '外部通路手續費／分潤', vendorName: '通路／代理商', calcType: 'pctOfRevenue', unitValue: 5, note: '依客戶實付成交價百分比計價' },
  { label: '💸 序號平台／API 費', costOwner: 'external', name: '第三方序號平台／串接費', vendorName: '系統廠商', calcType: 'fixed', unitValue: 5000, note: '外部系統開通與發碼費' },
  { label: '🏢 內部營運／設定成本', costOwner: 'internal', name: 'WeMo 內部活動與序號設定費', vendorName: 'WeMo 內部', calcType: 'fixed', unitValue: 2000, note: '不需對外匯款之內部作業成本' },
];

export const DEFAULT_CONFIG = {
  version: '3.1',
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
    { min: 60000,  max: 149999,   label: '6萬 ~ 15萬',  bonus: 0.0 },
    { min: 150000, max: 299999,   label: '15萬 ~ 30萬', bonus: 2.5 },
    { min: 300000, max: 499999,   label: '30萬 ~ 50萬', bonus: 5.0 },
    { min: 500000, max: 999999999, label: '50萬以上',   bonus: 7.5 },
  ],
};

// Google Apps Script 後端程式碼（使用獨立分頁 VoucherProjects / VoucherSettings，不會與廣告平台衝突）
export const GAS_SCRIPT_SOURCE = [
  'function doGet(e) {',
  '  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : "getAll";',
  '  if (action === "getAll") {',
  '    return jsonResponse({ ok: true, projects: readAllProjects(), settings: readSettings() });',
  '  }',
  '  return jsonResponse({ ok: false, error: "Unknown action" });',
  '}',
  '',
  'function doPost(e) {',
  '  var body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : "{}");',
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
  'function getOrCreateSheet(name, headers) {',
  '  var ss = SpreadsheetApp.getActiveSpreadsheet();',
  '  var sheet = ss.getSheetByName(name);',
  '  if (!sheet) { sheet = ss.insertSheet(name); sheet.appendRow(headers); sheet.setFrozenRows(1); }',
  '  return sheet;',
  '}',
  '',
  'function readAllProjects() {',
  '  var sheet = getOrCreateSheet("VoucherProjects", ["id", "projectName", "clientName", "startDate", "endDate", "ticketRevenue", "internalCost", "externalCost", "realMarginRate", "updatedAt", "payloadJson"]);',
  '  var data = sheet.getDataRange().getValues();',
  '  var list = [];',
  '  for (var i = 1; i < data.length; i++) { var raw = data[i][10]; if (!raw) continue; try { list.push(JSON.parse(raw)); } catch (err) {} }',
  '  list.sort(function(a, b) { return String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")); });',
  '  return list;',
  '}',
  '',
  'function upsertProject(proj) {',
  '  var sheet = getOrCreateSheet("VoucherProjects", ["id", "projectName", "clientName", "startDate", "endDate", "ticketRevenue", "internalCost", "externalCost", "realMarginRate", "updatedAt", "payloadJson"]);',
  '  var data = sheet.getDataRange().getValues();',
  '  var s = proj.summary || {};',
  '  var rowVals = [proj.id || "", proj.projectName || "", proj.clientName || "", proj.startDate || "", proj.endDate || "", s.ticketRevenue || 0, s.totalInternalCost || 0, s.totalExternalCost || 0, s.realMarginRate || 0, proj.updatedAt || new Date().toISOString(), JSON.stringify(proj)];',
  '  for (var i = 1; i < data.length; i++) { if (String(data[i][0]) === String(proj.id)) { sheet.getRange(i + 1, 1, 1, rowVals.length).setValues([rowVals]); return; } }',
  '  sheet.appendRow(rowVals);',
  '}',
  '',
  'function deleteProjectById(id) {',
  '  var sheet = getOrCreateSheet("VoucherProjects", ["id", "projectName", "clientName", "startDate", "endDate", "ticketRevenue", "internalCost", "externalCost", "realMarginRate", "updatedAt", "payloadJson"]);',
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

export function createBlankState() {
  const today = new Date().toISOString().split('T')[0];
  const end90 = new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0];
  return {
    id: null,
    createdAt: null,
    updatedAt: null,
    projectName: '新騎乘券採購專案',
    clientName: '',
    startDate: today,
    endDate: end90,
    notes: '',
    selectedPresetId: 'v30',
    unitFace: 30,
    packSize: 1,
    packQty: 2000,
    noshowRate: 10.0,
    underRideMode: 'face', // 'face' | 'avg'
    actualDiscount: 12.5,
    extraCosts: [],
  };
}

export const ctx = {
  gasWebAppUrl: (DEFAULT_GAS_WEBAPP_URL || lsGet(LS_KEYS.gasUrl) || '').trim(),
  isGasConnected: false,
  lastSyncTime: null,
  savedProjects: [],
  isDirty: false,
  pendingConfirmCallback: null,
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
  const foldVal = Number.isInteger(remain) ? remain : Math.round(remain * 10);
  return `${foldVal} 折`;
}

export function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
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
