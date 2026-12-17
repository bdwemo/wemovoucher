// =============================================================================
// js/calc.js — 騎乘券雙軌折價建議、內部成本 vs 委外廠商實支精算引擎、CSV 匯出
// =============================================================================

import { ctx } from './state.js';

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

export function calcExtraCostItemAmount(item, { totalSingleTickets, packQty, ticketRevenue }) {
  const val = Math.max(0, Number(item.unitValue) || 0);
  if (item.calcType === 'perTicket') return Math.round(val * totalSingleTickets);
  if (item.calcType === 'perPack') return Math.round(val * packQty);
  if (item.calcType === 'pctOfRevenue') return Math.round((val / 100) * ticketRevenue);
  return Math.round(val); // fixed
}

export function computeFinancialMetrics(discountPctOverride = null, stateOverride = null) {
  const state = stateOverride || ctx.state;
  const config = ctx.config;

  const discountPct = discountPctOverride !== null ? Number(discountPctOverride) : Number(state.actualDiscount || 0);
  const taxRate = (Number(config.taxRate) || 5) / 100;
  const costRatio = (Number(config.costRate) || 60) / 100;
  const standardMarginRatio = 1 - costRatio;
  const avgRide = Number(config.avgRideAmount) || 61;
  const noshowRatio = Math.max(0, Math.min(95, Number(state.noshowRate) || 0)) / 100;
  const redeemedRatio = 1 - noshowRatio;

  const unitFace = Math.max(1, Number(state.unitFace) || 1);
  const packSize = Math.max(1, Number(state.packSize) || 1);
  const packQty = Math.max(1, Number(state.packQty) || 1);

  const packFace = unitFace * packSize;
  const listPrice = packFace * packQty;
  const totalSingleTickets = packSize * packQty;
  const redeemedTickets = totalSingleTickets * redeemedRatio;

  // 1. 公司階梯建議最大折扣
  const nsTier = getNoshowTierByRate(Number(state.noshowRate) || 0);
  const amtTier = getAmountTier(listPrice);
  const tierMaxDiscount = amtTier ? (Number(nsTier.baseDiscount) + Number(amtTier.bonus)) : 0;

  // 2. 實際報價成交額（含稅為主、未稅換算）
  const discRatio = Math.max(0, Math.min(95, discountPct)) / 100;
  const discountAmount = Math.round(listPrice * discRatio);
  const ticketRevenue = listPrice - discountAmount;
  const ticketRevenueUntaxed = Math.round(ticketRevenue / (1 + taxRate));

  // 3. 額外成本明細拆解：區分「🏢 WeMo 內部成本」vs「💸 委外廠商實支（需付錢給外部廠商）」
  const extraCosts = Array.isArray(state.extraCosts) ? state.extraCosts : [];
  let extraInternalFixed = 0;
  let extraInternalPctRatio = 0;
  let extraExternalFixed = 0;
  let extraExternalPctRatio = 0;

  const extraCostBreakdown = extraCosts.map(item => {
    const amount = calcExtraCostItemAmount(item, { totalSingleTickets, packQty, ticketRevenue });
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

  // 5. 視角二：營運預估真實毛利（含 No-show 與 61 元客單效應）
  let extraSelfPayRevenue = 0;
  let redeemedVoucherInternalCost = 0;
  let underFaceSavedCost = 0;

  if (unitFace < avgRide) {
    const perTicketExtra = avgRide - unitFace;
    extraSelfPayRevenue = Math.round(redeemedTickets * perTicketExtra);
    const extraSelfPayCost = extraSelfPayRevenue * costRatio;
    const voucherUsedCost = redeemedTickets * unitFace * costRatio;
    redeemedVoucherInternalCost = Math.round(voucherUsedCost + extraSelfPayCost);
  } else {
    extraSelfPayRevenue = 0;
    const fullRedeemedVoucherCost = redeemedTickets * unitFace * costRatio;
    if (state.underRideMode === 'avg') {
      redeemedVoucherInternalCost = Math.round(redeemedTickets * avgRide * costRatio);
      underFaceSavedCost = Math.round(fullRedeemedVoucherCost - redeemedVoucherInternalCost);
    } else {
      redeemedVoucherInternalCost = Math.round(fullRedeemedVoucherCost);
      underFaceSavedCost = 0;
    }
  }

  const noshowSavedCost = Math.round((totalSingleTickets * noshowRatio) * unitFace * costRatio);

  // 彙總內部成本 vs 委外廠商實支成本
  const totalInternalCost = redeemedVoucherInternalCost + extraInternalCost;
  const totalInternalCostUntaxed = Math.round(totalInternalCost / (1 + taxRate));
  const totalCombinedCost = totalInternalCost + totalExternalCost;
  const totalCombinedCostUntaxed = Math.round(totalCombinedCost / (1 + taxRate));

  const totalRealRevenue = ticketRevenue + extraSelfPayRevenue;
  const totalRealRevenueUntaxed = Math.round(totalRealRevenue / (1 + taxRate));
  const realTotalProfit = totalRealRevenue - totalCombinedCost;
  const realMarginRate = totalRealRevenue > 0 ? (realTotalProfit / totalRealRevenue) * 100 : 0;

  // 現金留存視角：客戶實付扣除需額外匯款給外部廠商的實支現金
  const netCashRetention = ticketRevenue - totalExternalCost;
  const netCashRetentionUntaxed = Math.round(netCashRetention / (1 + taxRate));

  // 6. 反推：守住目標真實毛利率（預設 40%）的折數極限（完整計入內部成本 + 委外實支固定/百分比成本）
  const targetM = (Number(config.targetMarginRate) || 40) / 100;
  const pctCostRatio = extraInternalPctRatio + extraExternalPctRatio;
  const fixedAndRedeemedCosts = redeemedVoucherInternalCost + extraInternalFixed + extraExternalFixed;

  let marginLimitDiscount = 0;
  const denom = 1 - pctCostRatio - targetM;
  if (listPrice > 0 && denom > 0.0001) {
    const minAllowedTicketRev = (fixedAndRedeemedCosts - extraSelfPayRevenue * (1 - targetM)) / denom;
    const rawMaxDisc = ((listPrice - minAllowedTicketRev) / listPrice) * 100;
    marginLimitDiscount = Math.max(0, Math.min(90, rawMaxDisc));
  } else {
    marginLimitDiscount = 0;
  }

  return {
    taxRate,
    packFace,
    listPrice,
    totalSingleTickets,
    redeemedTickets,
    nsTier,
    amtTier,
    tierMaxDiscount,
    marginLimitDiscount,
    discountPct,
    discountAmount,
    ticketRevenue,
    ticketRevenueUntaxed,
    extraCostBreakdown,
    // 視角一（帳面保底）
    baseVoucherInternalCost,
    baseInternalTotalCost,
    baseTotalCost,
    baseProfit,
    baseMarginRate,
    // 視角二（營運真實）
    extraSelfPayRevenue,
    extraSelfPayProfit: Math.round(extraSelfPayRevenue * standardMarginRatio),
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
