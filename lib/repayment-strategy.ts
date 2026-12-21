import type { Purchase } from "./customer-investment";
import { monthlyRent } from "./rent-market";

export type ExtraPayment = { month: string; amount: number; repeat: "一回" | "毎月" | "毎年" };
export type RepaymentLoan = { loan: number | null; rate: number | null; years: number | null; extras?: ExtraPayment[]; extraFee?: number; reducePayment?: boolean };
export type RepaymentPurchase = Purchase & { extras?: ExtraPayment[]; extraFee?: number; reducePayment?: boolean; loans?: RepaymentLoan[] };
export type Strategy = "通常" | "任意" | "高金利優先" | "少額残債優先" | "指定順" | "完済物件連鎖";
export type TaxReserve = (monthKey: number) => number;

export const monthKey = (date: string) => {
  const [year, month] = date.split("-").map(Number);
  return year * 12 + month - 1;
};
export const monthLabel = (key: number) => `${Math.floor(key / 12)}-${String(key % 12 + 1).padStart(2, "0")}`;
const installment = (balance: number, rate: number, months: number) =>
  rate === 0 ? balance / months : balance * rate / -Math.expm1(-months * Math.log1p(rate));

export function compareRepayment(purchases: RepaymentPurchase[], strategy: Strategy, share: number, monthlyReserve: number, externalBudget = 0, taxReserve?: TaxReserve) {
  const states = purchases.map((purchase, index) => {
    const start = monthKey(purchase.startMonth);
    const loans = (purchase.loans ?? [purchase]).map((conditions) => {
      const balance = conditions.loan ?? 0;
      const rate = (conditions.rate ?? 0) / 1200;
      const term = (conditions.years ?? 1) * 12;
      return { conditions, start, index, balance, rate, term,
        payment: installment(balance, rate, term), interest: 0, fees: 0, paidOff: null as number | null };
    });
    return { purchase, start, loans, paidOff: null as number | null, interest: 0, fees: 0 };
  });
  const first = Math.min(...states.map((s) => s.start));
  const end = Math.max(...states.map((s) => s.start + 599));
  let cumulative = 0, injection = 0;
  const months = [];
  for (let key = first; key <= end; key++) {
    const active = states.filter((s) => key >= s.start && key < s.start + 600);
    const activeLoans = active.flatMap((state) => state.loans);
    const rentFor = (s: typeof states[number]) => monthlyRent(s.purchase.annualRent ?? 0, key - s.start, s.purchase.rentAssumption);
    const net = (s: typeof states[number]) => rentFor(s) - (s.purchase.annualExpenses ?? 0) / 12;
    const released = active.filter((s) => s.paidOff != null && s.paidOff < key).reduce((sum, s) => sum + Math.max(0, net(s)), 0);
    let payment = 0, extra = 0, fees = 0, manualPrincipal = 0;
    const interestByProperty = states.map(() => 0);
    const equity = active.filter((s) => key === s.start).reduce((sum, s) =>
      sum + (s.purchase.price ?? 0) + (s.purchase.costs ?? 0) - (s.purchase.loan ?? 0), 0);
    const paymentsByProperty = states.map(() => 0);
    for (const s of activeLoans) {
      if (s.balance <= 0) continue;
      const interest = s.balance * s.rate;
      interestByProperty[s.index] += interest;
      const principal = key - s.start + 1 >= s.term || s.balance <= Math.max(0, s.payment - interest) + 1e-7
        ? s.balance : Math.max(0, s.payment - interest);
      s.balance -= principal;
      s.interest += interest;
      payment += principal + interest;
      paymentsByProperty[s.index] += principal + interest;
      if (s.balance === 0) s.paidOff = key;
    }
    const apply = (s: typeof activeLoans[number], amount: number) => {
      const principal = Math.min(s.balance, amount);
      if (principal <= 0) return;
      s.balance -= principal;
      const fee = s.conditions.extraFee ?? 0;
      s.fees += fee;
      extra += principal;
      fees += fee;
      if (s.balance === 0) s.paidOff = key;
      else if (s.conditions.reducePayment) s.payment = installment(s.balance, s.rate, Math.max(1, s.start + s.term - key - 1));
    };
    const reserve = active.length ? monthlyReserve + Math.max(0, taxReserve?.(key) ?? 0) : 0;
    const available = active.reduce((sum, s) => sum + net(s), 0) - payment - reserve;
    if (strategy !== "通常") {
      for (const s of activeLoans) {
        const requested = (s.conditions.extras ?? []).reduce((sum, event) => {
          const elapsed = key - monthKey(event.month);
          const due = elapsed === 0 || (elapsed > 0 && (event.repeat === "毎月" || (event.repeat === "毎年" && elapsed % 12 === 0)));
          return sum + (due ? event.amount : 0);
        }, 0);
        const manualBudget = Math.max(0, available) + Math.max(0, externalBudget - injection) - extra - fees;
        apply(s, Math.min(requested, Math.max(0, manualBudget - (s.conditions.extraFee ?? 0))));
      }
      const manualCost = extra + fees;
      manualPrincipal = extra;
      injection += Math.max(0, manualCost - Math.max(0, available));
      if (strategy !== "任意") {
        let budget = Math.max(0, Math.min(available - manualCost, strategy === "完済物件連鎖" ? released : Infinity))
          * Math.max(0, Math.min(100, share)) / 100;
        const targets = activeLoans.filter((s) => s.balance > 0);
        if (strategy === "高金利優先") targets.sort((a, b) => b.rate - a.rate);
        if (strategy === "少額残債優先") targets.sort((a, b) => a.balance - b.balance);
        for (const s of targets) {
          const fee = s.conditions.extraFee ?? 0;
          const principal = Math.min(s.balance, Math.max(0, budget - fee));
          if (principal <= 0) continue;
          apply(s, principal);
          budget -= principal + fee;
        }
      }
    }
    const rent = active.reduce((sum, s) => sum + rentFor(s), 0);
    const expenses = active.reduce((sum, s) => sum + (s.purchase.annualExpenses ?? 0) / 12, 0);
    const netOperations = rent - expenses;
    const cashFlow = netOperations - reserve - payment - extra - fees;
    cumulative += cashFlow - equity;
    for (const state of active) {
      if (state.paidOff == null && state.loans.every((s) => s.balance === 0) && state.loans.some((s) => s.paidOff != null)) state.paidOff = key;
    }
    const balances = states.map((s) => key >= s.start ? s.loans.reduce((sum, loan) => sum + loan.balance, 0) : 0);
    months.push({ key, cashFlow, cumulative, payment, extra, fees, manualPrincipal, automaticPrincipal: extra - manualPrincipal, netOperations, rent, expenses, interestByProperty,
      paymentsByProperty,
      taxReserve: taxReserve?.(key) ?? 0, equity, balance: balances.reduce((sum, balance) => sum + balance, 0), balances });
  }
  for (const state of states) {
    state.interest = state.loans.reduce((sum, loan) => sum + loan.interest, 0);
    state.fees = state.loans.reduce((sum, loan) => sum + loan.fees, 0);
  }
  const lastPayoff = Math.max(...states.map((s) => s.paidOff ?? -Infinity));
  return { months, states, injection, cumulative, lastPayoff,
    interest: states.reduce((sum, s) => sum + s.interest, 0), fees: states.reduce((sum, s) => sum + s.fees, 0) };
}
