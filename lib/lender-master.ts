import { monthKey } from "./repayment-strategy";
import { sheetBuiltYear } from "./sales-sheet";

export const lenderIds = ["SBJ", "滋賀", "滋賀無担保", "UI", "楽天", "アプラス"] as const;
export type LenderId = typeof lenderIds[number];
export type LenderTerms = {
  rate: number | null; maxYears: number | null; payoffAge: number | null; buildingLimit: number | null;
  checked: string; effective: string; notes: string;
};
export type LenderMaster = {
  lenders: Partial<Record<LenderId,LenderTerms>>;
  ageRule: "elapsed" | "full";
  buildingRule: "elapsed" | "full";
  exclusivePayoffAge: boolean;
};
export const emptyLenderTerms: LenderTerms = {rate:null,maxYears:null,payoffAge:null,buildingLimit:null,checked:"",effective:"",notes:""};
export const emptyLenderMaster: LenderMaster = {lenders:{},ageRule:"elapsed",buildingRule:"elapsed",exclusivePayoffAge:false};
export const validMonth = (date: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(date);
const validDate = (date: unknown): date is string => typeof date==="string" && (date==="" ||
  (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0,10)===date));

export function readLenderMaster(raw:string):LenderMaster {
  if (raw.length>32_000) throw Error("設定ファイルの容量が大きすぎます。");
  const parsed=JSON.parse(raw);
  if (!parsed || parsed.version!==1 || !parsed.lenders || typeof parsed.lenders!=="object" || Array.isArray(parsed.lenders) ||
      !["elapsed","full"].includes(parsed.ageRule) || !["elapsed","full"].includes(parsed.buildingRule) ||
      typeof parsed.exclusivePayoffAge!=="boolean") throw Error("融資条件ファイルの形式を確認してください。");
  const result:LenderMaster={...emptyLenderMaster,lenders:{},ageRule:parsed.ageRule,buildingRule:parsed.buildingRule,exclusivePayoffAge:parsed.exclusivePayoffAge};
  for (const [id,terms] of Object.entries(parsed.lenders)) {
    const t=terms as LenderTerms;
    if (!lenderIds.includes(id as LenderId) || !t || !validDate(t.checked) || !validDate(t.effective) ||
        typeof t.notes!=="string" || t.notes.length>500 ||
        (t.rate!==null && (!Number.isFinite(t.rate) || t.rate<0 || t.rate>100)) ||
        !validLimit(t.maxYears,50) || !validLimit(t.payoffAge,120) || !validLimit(t.buildingLimit,200))
      throw Error("金融機関の金利・年数・日付を確認してください。");
    const {rate,maxYears,payoffAge,buildingLimit,checked,effective,notes}=t;
    result.lenders[id as LenderId]={rate,maxYears,payoffAge,buildingLimit,checked,effective,notes};
  }
  return result;
}
function validLimit(value:number|null,max:number) {
  return value===null || (Number.isInteger(value) && value>=1 && value<=max);
}

export function buildingAgeAt(raw:string|undefined,purchaseMonth:string) {
  if (!raw || !validMonth(purchaseMonth)) return null;
  const year=sheetBuiltYear(raw,Number(purchaseMonth.slice(0,4)));
  const month=Number(raw.normalize("NFKC").trim().match(/(?:年|[./-])\s*(\d{1,2})(?:月)?$/)?.[1]);
  if(year==null || !Number.isInteger(month) || month<1 || month>12) return null;
  const age=(monthKey(purchaseMonth)-(year*12+month-1))/12;
  return age>=0 ? age : null;
}

export function lenderCondition(master:LenderMaster,id:LenderId,age:number|null,builtAge:number|null,purchaseMonth:string) {
  const configured=master.lenders[id];
  const effective=configured?.effective;
  const notEffective=!!effective && (!validMonth(purchaseMonth) || purchaseMonth<effective.slice(0,7));
  const terms=notEffective ? undefined : configured;
  if (!terms) return {terms,years:null,state:notEffective ? "適用開始前または購入年月未確認" : "マスター未設定"};
  const customerAge=age==null ? null : master.ageRule==="full" ? Math.floor(age+1e-8) : age;
  const buildingAge=builtAge==null ? null : master.buildingRule==="full" ? Math.floor(builtAge+1e-8) : builtAge;
  if (customerAge==null || terms.maxYears==null || terms.payoffAge==null ||
      (terms.buildingLimit==null ? id!=="アプラス" : buildingAge==null)) return {terms,years:null,state:"期間算定に必要な条件が未確認"};
  const ageRemaining=terms.payoffAge-customerAge;
  const ageYears=master.exclusivePayoffAge ? Math.ceil(ageRemaining-1e-8)-1 : Math.floor(ageRemaining+1e-8);
  const years=Math.floor(Math.min(terms.maxYears,ageYears,terms.buildingLimit==null ? Infinity : terms.buildingLimit-buildingAge!)+1e-8);
  return {terms,years:Math.max(0,years),state:years<=0 ? "期間条件外" : terms.buildingLimit==null ? "暫定：築年数基準未指定" : "業務用条件で算定"};
}
