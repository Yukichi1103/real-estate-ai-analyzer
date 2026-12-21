import type { ReportSheet, Value } from "./proposal-report";
import { monthKey, monthLabel, type compareRepayment } from "./repayment-strategy";

export type SalesCase = ReturnType<typeof compareRepayment>;
export function salesSheet(title:string, headers:string[], rows:Value[][]):ReportSheet {
  return { title,rows:[headers,...rows].map(row=>row.map(value=>({value}))) };
}
export function repaymentSheet(title:string, result:SalesCase, baseline:SalesCase, age:number|null):ReportSheet {
  const first=result.months[0].key;
  const rows:Value[][]=[];
  const payoff=Number.isFinite(result.lastPayoff) ? monthLabel(result.lastPayoff) : "借入なし";
  const shortened=Number.isFinite(baseline.lastPayoff) && Number.isFinite(result.lastPayoff) ? (baseline.lastPayoff-result.lastPayoff)/12 : null;
  const last=Math.max(first,result.lastPayoff);
  for(let i=0;i<=last-first;i+=12) {
    const months=result.months.slice(i, i+12);
    const interest=months.reduce((s,m)=>s+m.interestByProperty.reduce((a,b)=>a+b,0),0);
    const payment=months.reduce((s,m)=>s+m.payment,0);
    const opening=i===0 ? result.states.filter(p=>p.start===first).reduce((s,p)=>s+(p.purchase.loan ?? 0),0) : result.months[i-1].balance;
    const newFunding=result.states.filter(p=>p.start>=first+i+(i===0?1:0) && p.start<first+i+12).reduce((s,p)=>s+(p.purchase.loan ?? 0),0);
    rows.push([1+i/12, age==null?null:age+i/12,opening,newFunding,payment,payment-interest,interest,
      months.reduce((s,m)=>s+m.extra,0),months.at(-1)!.balance,payoff,shortened,baseline.interest-result.interest]);
  }
  return salesSheet(title,["経過年","年齢","期首残高（円）","新規借入（円）","通常返済（円）","元金（円）","利息（円）","繰り上げ（円）","期末残債（円）","完済予定年月","短縮年数","利息削減（円）"],rows);
}
export function repaymentComparison(cases:{label:string; result:SalesCase}[], baseline:SalesCase, age:number|null) {
  const sheet=salesSheet("返済比較",["戦略","完済年月","完済年齢","短縮年数","利息削減（円）"],cases.map(({label,result})=>{
    const paid=Number.isFinite(result.lastPayoff);
    return [label,paid?monthLabel(result.lastPayoff):"借入なし",
      paid&&age!=null?age+(result.lastPayoff-result.months[0].key)/12:null,
      paid&&Number.isFinite(baseline.lastPayoff)?(baseline.lastPayoff-result.lastPayoff)/12:null,
      baseline.interest-result.interest];
  }));
  const last=Math.max(...cases.map(({result})=>result.lastPayoff));
  if(Number.isFinite(last)) sheet.chart={label:"残債推移（円）",series:cases.map(({label,result})=>({
    label,values:result.months.filter((m,i)=>m.key<=last && (i%12===0 || m.key===last)).map((m)=>m.balance),
  }))};
  return sheet;
}
export function splitPrintSheets(sheets:ReportSheet[], orientation:"portrait"|"landscape") {
  if (orientation==="landscape") return sheets;
  return sheets.flatMap((sheet)=>{
    const width=sheet.rows[0].length;
    if(width<=6) return [sheet];
    return Array.from({length:Math.ceil((width-1)/5)},(_,index)=>({
      ...sheet,title:sheet.title+" "+(index+1), chart:index===0?sheet.chart:undefined,
      rows:sheet.rows.map(row=>[row[0],...row.slice(1+index*5,6+index*5)]),
    }));
  });
}
