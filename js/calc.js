// =============================================================================
// js/calc.js — 多規格混搭購物車、內部 vs 委外成本、V1 報價估算 vs V2 實際兌換結算精算引擎
// =============================================================================

import { ctx, fmt, fmtDec, formatTaiwanFold } from './state.js';

export function getNoshowTierByRate(rate) {
  const t = ctx.config.noshowTiers;
  if (rate < 15) return t.low;
  if (rate < 30) return t.med;
  if (rate < 50) return t.medHigh;
  return t.high;
}

export function getAmountTier(listPrice) {
  if (listPrice < ctx.config.minOrderAmount) return null;
  for (const tier of ctx.config.amountTiers) {
    if (listPrice >= tier.min && listPrice <= tier.max) return tier;
  }
  return ctx.config.amountTiers[ctx.config.amountTiers.length - 1];
}

export function calcExtraCostItemAmount(item, { totalSingleTickets, totalPacks, ticketRevenue }) {
  const val = Math.max(0, Number(item.unitValue) || 0);
  if (item.calcType === 'perTicket') return Math.round(val * totalSingleTickets);
  if (item.calcType === 'perPack') return Math.round(val * totalPacks);
  if (item.calcType === 'pctOfRevenue') return Math.round((val / 100) * ticketRevenue);
  return Math.round(val);
}

export function computeFinancialMetrics(opts = {}) {
  const state = opts.stateOverride || ctx.state;
  const config = ctx.config;
  const effectiveStage = opts.forceStage || state.stage || 'v1';
  const isV2 = effectiveStage === 'v2';

  const discountPct = (opts.discountPctOverride !== undefined && opts.discountPctOverride !== null)
    ? Number(opts.discountPctOverride)
    : Number(state.actualDiscount || 0);

  const taxRate = (Number(config.taxRate) || 5) / 100;
  const costRatio = (Number(config.costRate) || 60) / 100;
  const standardMarginRatio = 1 - costRatio;

  const v1AvgRide = Number(config.avgRideAmount) || 61;
  const activeAvgRide = (isV2 && state.v2ActualAvgRide !== null && state.v2ActualAvgRide !== undefined && Number(state.v2ActualAvgRide) > 0)
    ? Number(state.v2ActualAvgRide)
    : v1AvgRide;

  const includeExtraSelfPay = state.includeExtraSelfPay !== false;
  const v1NoshowRate = Math.max(0, Math.min(95, Number(state.noshowRate) || 0));
  const v1NoshowRatio = v1NoshowRate / 100;
  const v1RedeemedRatio = 1 - v1NoshowRatio;

  const rawItems = Array.isArray(state.voucherItems) ? state.voucherItems : [];

  let listPrice = 0;
  let totalPacks = 0;
  let totalSingleTickets = 0;
  let redeemedTickets = 0;
  let v1EstRedeemedTotal = 0;

  let extraSelfPayRevenue = 0;
  let voucherOnlyFulfillCost = 0;
  let extraSelfPayFulfillCost = 0;
  let noshowSavedCost = 0;
  let underFaceSavedCost = 0;

  let hasUnderAvgItem = false;
  let hasOverAvgItem = false;

  const itemBreakdowns = rawItems.map((it, idx) => {
    const unitFace = Math.max(1, Number(it.unitFace) || 1);
    const packSize = Math.max(1, Number(it.packSize) || 1);
    const packQty = Math.max(0, Number(it.packQty) || 0);
    const packFace = unitFace * packSize;
    const listSubtotal = Math.round(packFace * packQty);
    const singleTickets = Math.round(packSize * packQty);

    const v1EstRedeemed = singleTickets * v1RedeemedRatio;
    const defaultV2Redeemed = Math.round(v1EstRedeemed);

    let itemRedeemed = v1EstRedeemed;
    if (isV2) {
      if (it.v2ActualRedeemed !== null && it.v2ActualRedeemed !== undefined && it.v2ActualRedeemed !== '') {
        itemRedeemed = Math.max(0, Math.min(singleTickets, Number(it.v2ActualRedeemed) || 0));
      } else {
        itemRedeemed = defaultV2Redeemed;
      }
    }

    const itemNoshowTickets = Math.max(0, singleTickets - itemRedeemed);
    const itemNoshowRate = singleTickets > 0 ? (itemNoshowTickets / singleTickets) * 100 : v1NoshowRate;

    if (packQty > 0) {
      if (unitFace < activeAvgRide) hasUnderAvgItem = true;
      if (unitFace > activeAvgRide) hasOverAvgItem = true;
    }

    let itemExtraRev = 0;
    let itemVoucherCost = 0;
    let itemExtraCost = 0;
    let itemUnderSaved = 0;

    if (unitFace < activeAvgRide) {
      const perTicketExtra = activeAvgRide - unitFace;
      itemVoucherCost = itemRedeemed * unitFace * costRatio;
      if (includeExtraSelfPay) {
        itemExtraRev = itemRedeemed * perTicketExtra;
        itemExtraCost = itemExtraRev * costRatio;
      }
    } else {
      const fullVoucherCost = itemRedeemed * unitFace * costRatio;
      if (state.underRideMode === 'avg') {
        itemVoucherCost = itemRedeemed * activeAvgRide * costRatio;
        itemUnderSaved = fullVoucherCost - itemVoucherCost;
      } else {
        itemVoucherCost = fullVoucherCost;
      }
    }

    const itemNoshowSaved = itemNoshowTickets * unitFace * costRatio;

    listPrice += listSubtotal;
    totalPacks += packQty;
    totalSingleTickets += singleTickets;
    v1EstRedeemedTotal += v1EstRedeemed;
    redeemedTickets += itemRedeemed;

    extraSelfPayRevenue += itemExtraRev;
    voucherOnlyFulfillCost += itemVoucherCost;
    extraSelfPayFulfillCost += itemExtraCost;
    noshowSavedCost += itemNoshowSaved;
    underFaceSavedCost += itemUnderSaved;

    return {
      idx,
      item: it,
      title: it.title || `${unitFace}元騎乘券`,
      unitFace,
      packSize,
      packQty,
      packFace,
      listSubtotal,
      singleTickets,
      v1EstRedeemed: Math.round(v1EstRedeemed),
      defaultV2Redeemed,
      itemRedeemed,
      itemNoshowTickets,
      itemNoshowRate,
      itemExtraRev: Math.round(itemExtraRev),
      itemFulfillCost: Math.round(itemVoucherCost + itemExtraCost),
    };
  });

  extraSelfPayRevenue = Math.round(extraSelfPayRevenue);
  voucherOnlyFulfillCost = Math.round(voucherOnlyFulfillCost);
  extraSelfPayFulfillCost = Math.round(extraSelfPayFulfillCost);
  const redeemedVoucherInternalCost = voucherOnlyFulfillCost + extraSelfPayFulfillCost;
  noshowSavedCost = Math.round(noshowSavedCost);
  underFaceSavedCost = Math.round(underFaceSavedCost);

  const effectiveNoshowRate = totalSingleTickets > 0
    ? ((totalSingleTickets - redeemedTickets) / totalSingleTickets) * 100
    : v1NoshowRate;

  // 1. 公司階梯建議最大折扣（依 V1 主管預估 No-show 等級與總牌價級距）
  const nsTier = getNoshowTierByRate(v1NoshowRate);
  const amtTier = getAmountTier(listPrice);
  const tierMaxDiscount = amtTier ? (Number(nsTier.baseDiscount) + Number(amtTier.bonus)) : 0;

  // 2. 實際報價成交額（含稅為主、未稅為輔）
  const discRatio = Math.max(0, Math.min(95, discountPct)) / 100;
  const discountAmount = Math.round(listPrice * discRatio);
  const ticketRevenue = listPrice - discountAmount;
  const ticketRevenueUntaxed = Math.round(ticketRevenue / (1 + taxRate));
  const taxAmount = ticketRevenue - ticketRevenueUntaxed;

  // 3. 額外成本拆解：🏢 WeMo 內部成本 vs 💸 委外廠商實支
  const extraCosts = Array.isArray(state.extraCosts) ? state.extraCosts : [];
  let extraInternalFixed = 0;
  let extraInternalPctRatio = 0;
  let extraExternalFixed = 0;
  let extraExternalPctRatio = 0;

  const extraCostBreakdown = extraCosts.map(item => {
    const amount = calcExtraCostItemAmount(item, { totalSingleTickets, totalPacks, ticketRevenue });
    const isExternal = item.costOwner !== 'internal';
    if (item.calcType === 'pctOfRevenue') {
      const ratio = Math.max(0, Number(item.unitValue) || 0) / 100;
      if (isExternal) extraExternalPctRatio += ratio;
      else extraInternalPctRatio += ratio;
    } else {
      if (isExternal) extraExternalFixed += amount;
      else extraInternalFixed += amount;
    }
    return {
      ...item,
      isExternal,
      amount,
      amountUntaxed: Math.round(amount / (1 + taxRate)),
    };
  });

  const extraInternalCost = extraCostBreakdown.filter(x => !x.isExternal).reduce((s, x) => s + x.amount, 0);
  const totalExternalCost = extraCostBreakdown.filter(x => x.isExternal).reduce((s, x) => s + x.amount, 0);
  const totalExternalCostUntaxed = Math.round(totalExternalCost / (1 + taxRate));

  // 4. 視角一：帳面保底毛利（0% No-show、100% 票面全數騎完）
  const baseVoucherInternalCost = Math.round(listPrice * costRatio);
  const baseInternalTotalCost = baseVoucherInternalCost + extraInternalCost;
  const baseTotalCost = baseInternalTotalCost + totalExternalCost;
  const baseProfit = ticketRevenue - baseTotalCost;
  const baseMarginRate = ticketRevenue > 0 ? (baseProfit / ticketRevenue) * 100 : 0;

  // 5. 視角二：營運真實毛利（V1 為預估真實、V2 為實際結算）
  const totalInternalCost = redeemedVoucherInternalCost + extraInternalCost;
  const totalInternalCostUntaxed = Math.round(totalInternalCost / (1 + taxRate));
  const totalCombinedCost = totalInternalCost + totalExternalCost;
  const totalCombinedCostUntaxed = Math.round(totalCombinedCost / (1 + taxRate));

  const totalRealRevenue = ticketRevenue + extraSelfPayRevenue;
  const totalRealRevenueUntaxed = Math.round(totalRealRevenue / (1 + taxRate));
  const realTotalProfit = totalRealRevenue - totalCombinedCost;
  const realMarginRate = totalRealRevenue > 0 ? (realTotalProfit / totalRealRevenue) * 100 : 0;

  const netCashRetention = ticketRevenue - totalExternalCost;
  const netCashRetentionUntaxed = Math.round(netCashRetention / (1 + taxRate));

  // 6. 反推：守住目標真實毛利率的最高允許折數
  const targetM = (Number(config.targetMarginRate) || 40) / 100;
  const pctCostRatio = extraInternalPctRatio + extraExternalPctRatio;
  const fixedAndRedeemedCosts = redeemedVoucherInternalCost + extraInternalFixed + extraExternalFixed;

  let marginLimitDiscount = 0;
  const denom = 1 - pctCostRatio - targetM;
  if (listPrice > 0 && denom > 0.0001) {
    const minAllowedTicketRev = (fixedAndRedeemedCosts - extraSelfPayRevenue * (1 - targetM)) / denom;
    const rawMaxDisc = ((listPrice - minAllowedTicketRev) / listPrice) * 100;
    marginLimitDiscount = Math.max(0, Math.min(90, rawMaxDisc));
  }

  return {
    isV2,
    includeExtraSelfPay,
    taxRate,
    activeAvgRide,
    v1NoshowRate,
    effectiveNoshowRate,
    hasUnderAvgItem,
    hasOverAvgItem,
    itemBreakdowns,
    totalPacks,
    listPrice,
    totalSingleTickets,
    v1EstRedeemedTotal: Math.round(v1EstRedeemedTotal),
    redeemedTickets: Math.round(redeemedTickets),
    noshowTickets: Math.max(0, totalSingleTickets - Math.round(redeemedTickets)),
    nsTier,
    amtTier,
    tierMaxDiscount,
    marginLimitDiscount,
    discountPct,
    discountAmount,
    ticketRevenue,
    ticketRevenueUntaxed,
    taxAmount,
    extraCostBreakdown,
    // 視角一（帳面保底）
    baseVoucherInternalCost,
    baseInternalTotalCost,
    baseTotalCost,
    baseProfit,
    baseMarginRate,
    // 視角二（營運真實 / V2 實際結算）
    extraSelfPayRevenue,
    extraSelfPayProfit: Math.round(extraSelfPayRevenue * standardMarginRatio),
    voucherOnlyFulfillCost,
    extraSelfPayFulfillCost,
    redeemedVoucherInternalCost,
    extraInternalCost,
    totalInternalCost,
    totalInternalCostUntaxed,
    totalExternalCost,
    totalExternalCostUntaxed,
    totalCombinedCost,
    totalCombinedCostUntaxed,
    noshowSavedCost,
    underFaceSavedCost,
    totalRealRevenue,
    totalRealRevenueUntaxed,
    realTotalProfit,
    realMarginRate,
    netCashRetention,
    netCashRetentionUntaxed,
  };
}

export function downloadCSV(filename, rows) {
  const csv = '\ufeff' + rows.map(r => r.map(cell => {
    const s = String(cell ?? '');
    return (s.includes(',') || s.includes('"') || s.includes('\n')) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// 匯出單案內部精算明細 CSV
export function exportInternalProjectCSV() {
  const s = ctx.state;
  const m = computeFinancialMetrics();
  const rows = [
    ['WeMo 騎乘券內部定價與毛利精算表', `階段：${s.stage === 'v2' ? (s.v2Finalized ? 'V2 最終結算定案' : 'V2 兌換結算中') : 'V1 報價估算'}`],
    ['專案名稱', s.projectName || '', '採購企業', s.clientName || '', '效期', `${s.startDate || ''} ~ ${s.endDate || ''}`],
    [],
    ['【一、採購規格明細】'],
    ['項次', '品項名稱', '單張面額(元)', '每套張數', '採購數量', '單位', '總發行單券(張)', '牌價小計(元)', '預估/實際兌換(張)', '未兌換率(%)'],
    ...m.itemBreakdowns.map((b, i) => [
      i + 1, b.title, b.unitFace, b.packSize, b.packQty, b.packSize > 1 ? '套' : '張',
      b.singleTickets, b.listSubtotal, Math.round(b.itemRedeemed), `${fmtDec(b.itemNoshowRate, 1)}%`
    ]),
    ['合計', '', '', '', m.totalPacks, '', m.totalSingleTickets, m.listPrice, m.redeemedTickets, `${fmtDec(m.effectiveNoshowRate, 1)}%`],
    [],
    ['【二、額外成本明細（區分內部 vs 委外實支）】'],
    ['成本歸屬', '項目名稱', '廠商/部門', '計價方式', '設定數值', '小計(含稅)', '小計(未稅)'],
    ...m.extraCostBreakdown.map(c => [
      c.isExternal ? '委外廠商實支(需對外付款)' : 'WeMo 內部成本',
      c.name, c.vendorName || '', c.calcType, c.unitValue, c.amount, c.amountUntaxed
    ]),
    [],
    ['【三、損益與毛利彙總】'],
    ['採購牌價總額', m.listPrice],
    ['實際談判折扣', `${m.discountPct}% OFF (${formatTaiwanFold(m.discountPct)})`],
    ['客戶實付成交價 (含稅)', m.ticketRevenue],
    ['客戶實付成交價 (未稅)', m.ticketRevenueUntaxed],
    ['WeMo 內部總成本 (含稅)', m.totalInternalCost],
    ['委外廠商實支總額 (含稅)', m.totalExternalCost],
    ['現金淨留存 (實付 - 委外實支)', m.netCashRetention],
    ['帳面保底毛利 (0% No-show)', m.baseProfit, '帳面毛利率', `${fmtDec(m.baseMarginRate, 1)}%`],
    ['營運真實總毛利', m.realTotalProfit, '真實綜合毛利率', `${fmtDec(m.realMarginRate, 1)}%`],
  ];
  downloadCSV(`WeMo騎乘券內部試算_${(s.projectName || '未命名').replace(/[\\/:*?"<>|]/g, '_')}.csv`, rows);
}

// 匯出對外安全報價單 CSV（完全隱藏內部成本、No-show 與毛利率）
export function exportExternalSafeCSV() {
  const s = ctx.state;
  const m = computeFinancialMetrics();
  const ext = s.extQuoteConfig || {};
  const rows = [
    ['WeMo Scooter 威摩科技股份有限公司 — 企業騎乘券採購報價單'],
    ['報價日期', new Date().toLocaleDateString('zh-TW'), '有效天數', `${ext.validDays || 14} 日`],
    ['專案名稱', s.projectName || '', '採購企業', s.clientName || ''],
    ['票券效期', `${s.startDate || '依合約約定'} ~ ${s.endDate || '依合約約定'}`, '交付方式', ext.deliveryMethod || ''],
    [],
    ['項次', '票券品項名稱', '規格說明', '採購數量', '單位', '總發行單券張數', '單位牌價 (NT$)', '牌價小計 (NT$)'],
    ...m.itemBreakdowns.filter(b => b.packQty > 0).map((b, i) => [
      i + 1,
      b.title,
      b.packSize > 1 ? `單張 ${b.unitFace} 元 × ${b.packSize} 張/套` : `單張面額 ${b.unitFace} 元`,
      b.packQty,
      b.packSize > 1 ? '套' : '張',
      b.singleTickets,
      b.packFace,
      b.listSubtotal,
    ]),
    [],
    ['採購牌價總計', m.listPrice],
    [`專案優惠折讓 (${m.discountPct}% OFF / ${formatTaiwanFold(m.discountPct)})`, -m.discountAmount],
    ['專案優惠價（未稅）', m.ticketRevenueUntaxed],
    [`營業稅 (${Math.round(m.taxRate * 100)}%)`, m.taxAmount],
    ['專案應付總計（含稅 NT$）', m.ticketRevenue],
    [],
    ['付款條件', ext.paymentTerms || ''],
    ['使用規範與條款', (ext.termsText || '').replace(/\n/g, ' ｜ ')],
  ];
  downloadCSV(`WeMo騎乘券報價單_${(s.projectName || '客戶報價').replace(/[\\/:*?"<>|]/g, '_')}.csv`, rows);
}
