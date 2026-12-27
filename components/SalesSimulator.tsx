"use client";

import { useEffect, useMemo, useState } from "react";
import LenderMasterSettings from "./LenderMasterSettings";
import { buildingAgeAt, emptyLenderMaster, lenderCondition, type LenderMaster } from "@/lib/lender-master";
import SalesLedger, { listingLabel, type ManagementCompany, type SavedListing } from "./SalesLedger";
import SalesRent from "./SalesRent";
import SalesLand from "./SalesLand";
import SalesPrint, { PrintChart } from "./SalesPrint";
import DesktopWorkspace from "./DesktopWorkspace";
import { isTauri, type StoredRent } from "@/lib/desktop";
import { areaFromAddress } from "@/lib/sales-market";
import { purchaseScenarioSheets, repaymentSheet, salesSheet } from "@/lib/sales-report";
import { evaluationBanks, type SaleTerms } from "@/lib/sale-terms";
import type { Value } from "@/lib/proposal-report";
import { salesFieldLabels } from "./SalesSheetImport";
import { sheetBuiltYear, sheetNumber, type SheetFields } from "@/lib/sales-sheet";
import { emptySalesLoan, financingPlans, firstYearPayments, loanReady, purchaseRepaymentScenarios, repaymentRatio, salesFunding, taxComparison, type SalesLoanInput } from "@/lib/sales-finance";
import { compareRepayment, monthKey, monthLabel, type RepaymentLoan } from "@/lib/repayment-strategy";
import { conservativeTaxReserve, customerTax, estimateEmployeeSocial, salaryIncome, type TaxCustomer, type TaxPurchase } from "@/lib/customer-tax";

type Num = number | null;
type Prepayment = { id: string; year: Num; amount: Num; loan: number };
type Slot = { fields: SheetFields; listingId: string; managerId: string; area: string; start: string; costs: Num;
  lat?:Num; lon?:Num; future?:Num;
  plan: number; terms: SaleTerms; main: SalesLoanInput; secondary: SalesLoanInput;
  life: Num; building: Num; necessary: Num; landInterest: Num; extras: Prepayment[] };
type Household = { salary: Num; age: Num; existingAnnual: Num; social: Num; socialMode: "employee" | "manual"; salaryIncomeOverride: Num; spouse: boolean; spouseIncome: Num; spouseSenior: boolean;
  dependents: TaxCustomer["dependents"]; otherIncome: Num; otherNational: Num; otherLocal: Num };
const emptySlot = (): Slot => ({ fields:{}, listingId:"", managerId:"", area:"", start:"", costs:null, plan:0, terms:{},
  main:emptySalesLoan, secondary:emptySalesLoan, life:null, building:null, necessary:null, landInterest:null, extras:[] });
const householdStart: Household = { salary:null, age:null, existingAnnual:null, social:null,socialMode:"employee",salaryIncomeOverride:null, spouse:false, spouseIncome:null, spouseSenior:false,
  dependents:[0,0,0,0], otherIncome:null, otherNational:null, otherLocal:null };
const sectionNames = ["顧客情報","物件情報・販売図面","金融機関・返済比率","購入後の収支","繰り上げ返済","家賃相場","節税"];
const yen = (n: Num | undefined) => n == null ? "算定不能" : Math.round(n).toLocaleString("ja-JP") + "円";
const percent = (n: Num) => n == null ? "算定不能" : n.toFixed(2) + "%";
const slotName = (slot: Slot, i:number) => [slot.fields.propertyName,slot.fields.room].filter(Boolean).join(" ") || "物件 " + (i+1);
function fromListing(saved:SavedListing):Slot {
  return { ...emptySlot(), fields:{...saved.fields},listingId:saved.id,managerId:saved.managerId,terms:saved.terms ?? {},
    area:areaFromAddress(saved.fields.address ?? "") };
}
const total = (values: Num[]) => values.every((n) => n != null) ? values.reduce<number>((sum,n) => sum+n!,0) : null;
const eligibleDate = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

function NumberInput({label, value, change, max,placeholder}: {label:string; value:Num; change:(n:Num)=>void; max?:number; placeholder?:string}) {
  return <label>{label}<input type="number" min="0" max={max} placeholder={placeholder} step="any" value={value ?? ""} onChange={(e) => {
    const n=e.currentTarget.valueAsNumber;
    change(Number.isFinite(n) && n >= 0 && (max == null || n <= max) ? n : null);
  }}/></label>;
}

function LoanInputs({ label, data, effective, condition, change }: { label: string; data: SalesLoanInput;
  effective:SalesLoanInput; condition:ReturnType<typeof lenderCondition>; change:(patch:Partial<SalesLoanInput>)=>void }) {
  return <fieldset><legend>{label}</legend><div className="salesGrid">
    <NumberInput label="実際の融資額（円）" value={data.amount} change={(amount) => change({amount})}/>
    <NumberInput label="融資上限（円・任意）" value={data.limit} change={(limit) => change({limit})}/>
    <NumberInput label="年利（%）" value={data.rate} placeholder={effective.rate?.toString()} change={(rate) => change({rate})} max={100}/>
    <NumberInput label="融資期間（年）" value={data.years} placeholder={effective.years?.toString()} change={(years) => change({years})} max={50}/>
  </div>
    {condition.terms && <p>{data.rate!=null ? "手入力" : "マスター"}金利 {percent(effective.rate)} ／ 適用期間 {effective.years ?? "未確認"}年 ／ 完済年齢上限 {condition.terms.payoffAge ?? "未確認"}歳</p>}
    <p>{condition.state}{condition.terms?.checked ? " ／ 条件確認・提供日 "+condition.terms.checked : ""}</p>
    {condition.years!=null && condition.years>0 && data.years!=null && data.years!==effective.years &&
      <p role="alert">手入力の期間はマスターから算出した上限まで適用しました。</p>}
  </fieldset>;
}

function modelPurchase(slot: Slot, i: number, master:LenderMaster, age:Num) {
  const price=slot.terms.price ?? null;
  const plan=financingPlans[slot.plan];
  const funding=salesFunding(price,slot.costs,slot.terms.evaluations?.[plan[1]]?.amount ?? null,!!plan[2],slot.main,slot.secondary);
  const rent=sheetNumber("currentRent",slot.fields.currentRent), management=sheetNumber("managementFee",slot.fields.managementFee);
  const reserve=sheetNumber("repairReserve",slot.fields.repairReserve);
  const fixed=sheetNumber("propertyTaxCombined",slot.fields.propertyTaxCombined) ?? sheetNumber("propertyTax",slot.fields.propertyTax);
  const expenses=total([management == null ? null : management*12,reserve == null ? null : reserve*12,fixed]);
  const builtAge=buildingAgeAt(slot.fields.builtDate,slot.start);
  const conditions=[plan[1],...(plan[2] ? [plan[2]] : [])].map(id=>lenderCondition(master,id,age,builtAge,slot.start));
  const effective=conditions.map((condition,index)=>{
    const data=index===0 ? slot.main : slot.secondary;
    const years=condition.years==null ? data.years : condition.years===0 ? null : Math.min(data.years ?? condition.years,condition.years);
    return {...data,rate:data.rate ?? condition.terms?.rate ?? null,years};
  });
  const loans:RepaymentLoan[]=effective.map((loan,index)=>({
    loan:(index===0 ? funding?.mainLoan : funding?.secondaryLoan) ?? null,rate:loan.rate,years:loan.years,
  }));
  const purchase: TaxPurchase={name:slotName(slot,i),price,costs:slot.costs,annualRent:rent == null ? null : rent*12,
    annualExpenses:expenses,startMonth:slot.start,loan:funding?.total ?? null, rate:null, years:null, loans};
  if(slot.future!=null && rent!=null) purchase.rentAssumption={grossAnnual:rent*12,change:0,vacancy:0,year35Monthly:slot.future};
  const share=sheetNumber("buildingShare",slot.fields.buildingShare);
  const building=slot.building ?? (price!=null && share!=null && share<=100 ? price*share/100 : null);
  if (price != null && slot.life != null && Number.isInteger(slot.life) && slot.life > 0 && slot.life <= 60 &&
      building != null && building <= price && slot.necessary != null &&
      (slot.landInterest != null || funding?.total === 0)) {
    purchase.tax={building,life:slot.life,deductibleExpenses:slot.necessary,landInterestPercent:slot.landInterest ?? 0};
  }
  if (eligibleDate(slot.start)) for (const [index,loan] of loans.entries()) {
    loan.extras=slot.extras.flatMap((event) => event.loan === index && event.year != null && Number.isInteger(event.year) &&
      event.year >= 1 && event.year <= 50 && event.amount != null && event.amount > 0 ?
      [{month:monthLabel(monthKey(slot.start)+(event.year-1)*12),amount:event.amount,repeat:"一回" as const}] : []);
  }
  const missing = [
    (price == null || price <= 0) && "顧客への販売価格", !eligibleDate(slot.start) && "購入年月", slot.costs == null && "購入諸費用",
    rent == null && "月額賃料", management == null && "月額管理費", reserve == null && "月額修繕積立金", fixed == null && "年額固定資産税",
    price != null && !funding && "評価額または承認融資額", funding?.invalid && "融資額の合計", !loans.every(loanReady) && "借入額・金利・融資期間"
  ].filter(Boolean);
  const payments=funding && !funding.invalid ? firstYearPayments(purchase) : loans.map(() => null);
  return { slot, price, plan, funding, rent, management, reserve, fixed, expenses, purchase, payments, missing,conditions,effective,age };
}

function LoanBalance({ baseline, plan }: {baseline:ReturnType<typeof compareRepayment>;plan:ReturnType<typeof compareRepayment>}) {
  if (!baseline.months.length) return null;
  const months = Math.max(12, ...baseline.states.map((s) => s.paidOff == null ? 0 : s.paidOff-baseline.months[0].key+1));
  const max=Math.max(1, ...baseline.months.map((row) => row.balance), ...plan.months.map((row) => row.balance));
  const path=(data:typeof baseline) => data.months.slice(0,months).map((m,i) => (25+i/Math.max(1,months-1)*435)+","+(125-Math.min(1,m.balance/max)*106)).join(" ");
  return <><svg className="salesChart" viewBox="0 0 490 150" role="img" aria-label="通常と繰り上げ返済の残債推移">
    <line x1="25" x2="460" y1="125" y2="125" stroke="#aab2bc"/>
    <polyline points={path(baseline)} fill="none" stroke="#465b77" strokeWidth="2" strokeDasharray="5 4"/>
    <polyline points={path(plan)} fill="none" stroke="#9f732e" strokeWidth="2"/>
    <text x="25" y="144" fontSize="12">購入後</text><text x="460" y="144" fontSize="12" textAnchor="end">{Math.ceil(months/12)}年</text>
  </svg><p>破線 通常返済 ／ 実線 繰り上げ後</p></>;
}

export default function SalesSimulator() {
  const [customer,setCustomer]=useState(householdStart);
  const [master,setMaster]=useState<LenderMaster>(emptyLenderMaster);
  const [lockedMaster,setLockedMaster]=useState<LenderMaster|null>(null);
  const activeMaster=lockedMaster ?? master;
  const [slots,setSlots]=useState(() => [emptySlot(),emptySlot(),emptySlot()]);
  const [count,setCount]=useState(1);
  const [entries,setEntries]=useState<SavedListing[]>([]);
  const [managers,setManagers]=useState<ManagementCompany[]>([]);
  const [storedRent,setStoredRent]=useState<StoredRent|null>(null);
  const [desktop,setDesktop]=useState(false);
  useEffect(()=>setDesktop(isTauri()),[]);
  const [chain,setChain]=useState(false);
  const [share,setShare]=useState<Num>(100);
  const [budget,setBudget]=useState<Num>(0);
  const [taxYear,setTaxYear]=useState<Num>(null);
  const [marketProperty,setMarketProperty]=useState(0);
  const [rentReport,setRentReport]=useState<Value[][]>([]);
  const [landReport,setLandReport]=useState<Value[][]>([]);
  const update=(i:number, patch:Partial<Slot>)=>setSlots((old)=>old.map((slot,index)=>index===i ? {...slot,...patch} : slot));
  const updateFields=(i:number, patch:SheetFields)=>setSlots((old)=>old.map((slot,index)=>index===i ?
    {...slot,fields:{...slot.fields,...patch},future:Object.keys(patch).some(key=>["address","nearestStation","walkMinutes","layout","exclusiveArea","wallArea","builtDate","builtAge","structure","currentRent"].includes(key)) ? null : slot.future} : slot));
  const shown=useMemo(() => {
    const selected=slots.slice(0,count);
    const first=Math.min(...selected.filter(s=>eligibleDate(s.start)).map(s=>monthKey(s.start)));
    return selected.map((slot,i)=>modelPurchase(slot,i,activeMaster,customer.age!=null && eligibleDate(slot.start)
      ? customer.age+(monthKey(slot.start)-first)/12 : null));
  },[slots,count,activeMaster,customer.age]);
  const estimatedSocial=customer.salary!=null && customer.socialMode==="employee" ? estimateEmployeeSocial(customer.salary,customer.age) : null;
  const social=customer.social ?? estimatedSocial;
  const validSalaryOverride=customer.salaryIncomeOverride==null || (customer.salary!=null && customer.salaryIncomeOverride<=customer.salary);
  const taxCustomer = useMemo<TaxCustomer | null>(() => customer.salary != null && social != null && validSalaryOverride &&
    (!customer.spouse || customer.spouseIncome != null) && customer.dependents.every(Number.isInteger)
    ? {salary:customer.salary,social,salaryIncomeOverride:customer.salaryIncomeOverride ?? undefined,spouseIncome:customer.spouse ? customer.spouseIncome : null,spouseSenior:customer.spouseSenior,
      dependents:customer.dependents,otherIncome:customer.otherIncome ?? 0, otherNational:customer.otherNational ?? 0,otherLocal:customer.otherLocal ?? 0}
    : null,[customer,social,validSalaryOverride]);
  const beforeTax=taxCustomer ? customerTax(taxCustomer,2026) : null;
  const cases=useMemo(() => shown.map((_,i) => {
    const subset=shown.slice(0,i+1);
    if (subset.some(({missing})=>missing.length)) return null;
    const purchases=subset.map(({purchase})=>purchase);
    const baseline=compareRepayment(purchases,"通常",0,0);
    const reserve=taxCustomer && purchases.every((p)=>p.tax) ? conservativeTaxReserve(taxCustomer,purchases) : undefined;
    const manual=compareRepayment(purchases,"任意",0,0,budget ?? 0,reserve);
    const linked=i>0 ? compareRepayment(purchases,"完済物件連鎖",share ?? 0,0,budget ?? 0,reserve) : null;
    const plan=chain && linked ? linked : manual;
    return {baseline,plan,manual,linked,
      tax:taxCustomer ? taxComparison(taxCustomer,purchases,plan) : []};
  }),[shown,taxCustomer,chain,share,budget]);
  const current=cases[count-1];
  const year=current?.tax.some((item)=>item.year===taxYear) ? taxYear : current?.tax[0]?.year ?? cases.find((item)=>item?.tax.length)?.tax[0]?.year ?? null;
  const sumAnnual=(limit:number)=>limit<=shown.length ? total(shown.slice(0,limit).map((p)=>total(p.payments))) : null;
  const propertyField=(i:number,key:keyof SheetFields)=>{
    const slot=slots[i];
    return <label key={key}>{salesFieldLabels[key]}<input value={slot.fields[key] ?? ""} onChange={(e)=>updateFields(i,{[key]:e.currentTarget.value})}/></label>;
  };
  const startYear= new Date().getFullYear();
  const rentTargets=useMemo(()=>shown.map(({slot,rent},i)=>{
    const built=sheetBuiltYear(slot.fields.builtDate, startYear);
    const coordinates=slot.lat!=null&&slot.lon!=null ? {lat:slot.lat,lon:slot.lon} : undefined;
    return {label:slotName(slot,i),rent,future:slot.future,target:{area:slot.area || areaFromAddress(slot.fields.address ?? ""),coordinates,station:slot.fields.nearestStation ?? "",
      walk:sheetNumber("walkMinutes",slot.fields.walkMinutes) ?? -1, layout:slot.fields.layout ?? "", sqm:sheetNumber("exclusiveArea",slot.fields.exclusiveArea) ?? sheetNumber("wallArea",slot.fields.wallArea) ?? 0,
      age:built == null ? sheetNumber("builtAge",slot.fields.builtAge) ?? -1 : startYear-built, structure:slot.fields.structure ?? ""}};
  }),[shown,startYear]);
  const marketIndex=shown[marketProperty] ? marketProperty : 0;
  const activeMarket=shown[marketIndex].slot;
  const scenarios=useMemo(()=>current ? purchaseRepaymentScenarios(shown.map(r=>r.purchase),taxCustomer,budget ?? 0) : null,[current,shown,taxCustomer,budget]);
  const repaymentReport=scenarios ? purchaseScenarioSheets(scenarios,customer.age) : null;
  const internalSheet=salesSheet("金融機関評価（社内用）",["物件","金融機関","評価額（円）","確認日","備考"],
    shown.flatMap(r=>evaluationBanks.map(bank=>[r.purchase.name,bank,r.slot.terms.evaluations?.[bank]?.amount ?? null,
      r.slot.terms.evaluations?.[bank]?.checked || null,r.slot.terms.notes || null])));
  const beforeTaxRows:Value[][]=[
    ["給与所得控除",beforeTax?.salaryDeduction ?? null],["給与所得",beforeTax?.salary ?? null],["社会保険料",social],
    ["基礎控除（所得税）",beforeTax?.nationalBasic ?? null],["扶養控除（所得税）",beforeTax?.nationalDependent ?? null],
    ["課税所得（所得税）",beforeTax?.nationalTaxable ?? null],["所得税",beforeTax?.national ?? null],
    ["復興特別所得税",beforeTax?.reconstruction ?? null],["住民税所得割",beforeTax?.local ?? null],["年間税負担",beforeTax?.total ?? null],
  ];
  const printSheets=[
    salesSheet("物件情報",["物件","所在地","管理会社","図面記載価格（円）","顧客への売値（円）"],shown.map(r=>[
      r.purchase.name,r.slot.fields.address ?? null,managers.find(m=>m.id===r.slot.managerId)?.name ?? r.slot.fields.managementCompany ?? null,
      sheetNumber("salePrice",r.slot.fields.salePrice),r.price])),
    salesSheet("購入前の税務概算",["令和8年分所得税・令和9年度住民税所得割","円"],beforeTaxRows),
    salesSheet("計算前提・出典",["項目","内容"],[
      ["税制","国税庁 令和8年度の基礎控除等改正。住民税は所得割のみ。将来も同条件で試算。"],
      ["社会保険",customer.social!=null ? "源泉徴収票等の手入力額" : "協会けんぽ東京・厚生年金の令和8年度料率。賞与・雇用保険・等級差は対象外。"],
      ["比較期間","初回購入から35年。税負担差を各暦年の運用月に配賦。"],
      ["マスター判定条件",(activeMaster.ageRule==="elapsed" ? "顧客年齢は経過月を含む" : "顧客年齢は満年齢")+ "、"+(activeMaster.buildingRule==="elapsed" ? "築年数は経過月を含む" : "築年数は満年数")+"、"+(activeMaster.exclusivePayoffAge ? "完済年齢上限未満" : "完済年齢上限を含む")+"。最小期間を年単位で切り捨て。"],
      ["返済比較","元利均等返済。主融資・補完融資に各々の適用期間を使用。資金収支は購入時の自己資金と繰り上げ支出を控除。"],
    ]),
    salesSheet("購入後収支",["物件","価格（円）","自己資金（円）","月額賃料","年経費","年返済","月収支","年収支"],
      [...shown.map(r=>{
        const p=total(r.payments);
        const cf=r.rent!=null && r.expenses!=null && p!=null ? r.rent*12-r.expenses-p : null;
        return [r.purchase.name,r.price,r.funding?.equity ?? null,r.rent,r.expenses,p,cf==null?null:cf/12,cf];
      }),...current?.plan.months.filter((_,i)=>i===0 || i===419 || i===420).map(m=>["将来試算 "+monthLabel(m.key),null,null,m.rent,m.expenses,m.payment,m.netOperations-m.payment]) ?? []]),
    salesSheet("適用融資条件",["物件・金融機関","適用金利（%）","適用期間（年）","完済上限（歳）","条件確認・提供日","適用開始日","判定","金利の根拠"],
      shown.flatMap(r=>r.conditions.map((c,i)=>[
        r.purchase.name+" "+r.plan[i+1],r.effective[i].rate,r.effective[i].years,c.terms?.payoffAge ?? null,
        c.terms?.checked || null,c.terms?.effective || null,c.state,(i===0?r.slot.main:r.slot.secondary).rate!=null ? "手入力" : c.terms?.rate!=null ? "業務用提供条件・非公式" : "未確認",
      ]))),
    salesSheet("融資と返済比率",["対象","主融資額","補完融資額","初年度返済","返済比率（%）"],[
      ...shown.map(r=>[r.purchase.name+" "+r.plan[0],r.funding?.mainLoan ?? null,r.funding?.secondaryLoan ?? null,total(r.payments)]),
      ...[0,1,2,3].map(n=>{const payment=n===0 ? 0 : sumAnnual(n);return [n ? n+"戸購入後" : "購入前",null,null,payment,payment==null?null:repaymentRatio(customer.salary,customer.existingAnnual,payment)];})]),
    salesSheet("節税比較",["条件","購入前","購入後","負担増減","累積増減","償却終了後税額","税引後収支"],
      [["購入前",beforeTax?.total ?? null,beforeTax?.total ?? null,0,0,null,null],...[1,2,3].map(n=>{const ys=cases[n-1]?.tax ?? [];const row=ys.find(v=>v.year===year);const last=ys.findLastIndex(v=>v.depreciation>0);
        return [n+"戸・"+(year ?? "暦年未確定"),row?.before.total ?? null,row?.after.total ?? null,row?.delta ?? null,row?.cumulative ?? null,
          last>=0 ? ys[last+1]?.after.total ?? null : null,row?.cashAfterTax ?? null];})]),
    salesSheet("家賃相場",["区分・物件","現況・賃料","平均・面積","中央値・場所","最低・駅","最高・間取り","㎡単価・築年","件数・構造","期間・出典","出典"],rentReport),
    salesSheet("周辺地価",["地点・出典","㎡単価","坪単価","前年比","5年前比","10年前比","20年前比","30年前比"],landReport),
    ...(repaymentReport ? [repaymentReport.comparison,...repaymentReport.tables,...repaymentReport.charts] : []),
    ...(current ? [
      repaymentSheet("通常返済",current.baseline,current.baseline,customer.age),
      repaymentSheet("繰り上げ返済",current.manual,current.baseline,customer.age),
      current.linked ? repaymentSheet("連鎖繰り上げ返済",current.linked,current.baseline,customer.age) :
        salesSheet("連鎖繰り上げ返済",["状態","適用条件"],[["対象外","2物件以上の融資条件が必要"]]),
    ] : []),
  ];
  return <main className="salesShell">
    <header className="salesHeader"><p>Real Estate AI Analyzer</p><h1>顧客別投資シミュレーター</h1>
      <p>{desktop ? "Windows版デモ専用" : "公開デモ専用"}。架空の顧客情報・販売図面のみ入力してください。</p>
      <nav aria-label="試算項目">{sectionNames.map((name,i)=><a key={name} href={"#step-"+(i+1)}>{name}</a>)}</nav>
    </header>
    <section id="step-1"><h2>顧客情報</h2>
      <div className="salesGrid">
        <NumberInput label="年収（円）" value={customer.salary} change={(salary)=>setCustomer({...customer,salary})}/>
        <NumberInput label="最初の購入時の年齢" value={customer.age} max={120} change={(age)=>setCustomer({...customer,age})}/>
        <NumberInput label="既存借入の年間返済額（円）" value={customer.existingAnnual} change={(existingAnnual)=>setCustomer({...customer,existingAnnual})}/>
      </div>
      <p>既存借入がない場合は年間返済額に0円を入力してください。</p>
      {!validSalaryOverride && <p role="alert">手入力した給与所得が年収を超えています。税務条件で修正または解除してください。</p>}
      {customer.salary!=null && <div className="salesGrid">
        <p>給与所得控除 {yen(validSalaryOverride ? customer.salary-(customer.salaryIncomeOverride ?? salaryIncome(customer.salary)) : null)} ／ 給与所得 {yen(validSalaryOverride ? customer.salaryIncomeOverride ?? salaryIncome(customer.salary) : null)}</p>
        <p>社会保険料 {yen(social)} {customer.social!=null ? "（手動）" : customer.age==null ? "（年齢未入力・介護保険料なしの概算）" : "（概算）"}</p>
        <p>基礎控除 {yen(beforeTax?.nationalBasic)} ／ 扶養控除 {yen(beforeTax?.nationalDependent)} ／ 課税所得 {yen(beforeTax?.nationalTaxable)}</p>
        <p>所得税 {yen(beforeTax?.national)} ／ 復興特別所得税 {yen(beforeTax?.reconstruction)} ／ 住民税所得割 {yen(beforeTax?.local)} ／ 年間税負担 {yen(beforeTax?.total)}</p>
      </div>}
      <details id="customer-tax-inputs"><summary>顧客の税務条件</summary><div className="salesGrid">
        <label>社会保険の計算条件<select value={customer.socialMode} onChange={e=>setCustomer({...customer,socialMode:e.currentTarget.value as Household["socialMode"]})}>
          <option value="employee">会社員・協会けんぽ東京で概算</option><option value="manual">別制度・加入状況不明（手入力）</option>
        </select></label>
        <NumberInput label="給与所得（円・源泉徴収票による上書き）" value={customer.salaryIncomeOverride} change={salaryIncomeOverride=>setCustomer({...customer,salaryIncomeOverride})}/>
        <NumberInput label="年間社会保険料（円）" value={customer.social} change={(social)=>setCustomer({...customer,social})}/>
        <label><input type="checkbox" checked={customer.spouse} onChange={(e)=>setCustomer({...customer,spouse:e.currentTarget.checked})}/>配偶者あり</label>
        {customer.spouse && <><NumberInput label="配偶者の合計所得（円）" value={customer.spouseIncome} change={(spouseIncome)=>setCustomer({...customer,spouseIncome})}/>
          <label><input type="checkbox" checked={customer.spouseSenior} onChange={(e)=>setCustomer({...customer,spouseSenior:e.currentTarget.checked})}/>配偶者が70歳以上</label></>}
        {["16〜18歳・23〜69歳","19〜22歳","70歳以上・同居老親等以外","70歳以上・同居老親等"].map((label,i)=>
          <NumberInput key={label} label={"控除対象扶養 "+label} value={customer.dependents[i]} change={(n)=>setCustomer({...customer,dependents:customer.dependents.map((x,j)=>j===i ? n ?? 0 : x) as TaxCustomer["dependents"]})}/>)}
        {([["otherIncome","その他所得（円）"],["otherNational","所得税のその他所得控除（円）"],["otherLocal","住民税のその他所得控除（円）"]] as const).map(([key,label])=>
          <NumberInput key={key} label={label} value={customer[key]} change={(n)=>setCustomer({...customer,[key]:n})}/>)}
      </div><p>社会保険の概算は18〜69歳の厚生年金・協会けんぽ東京加入、賞与なし、令和8年度料率の通年適用を仮定します。40〜64歳は介護保険を含み、雇用保険と標準報酬の等級差は対象外です。源泉徴収票等の金額を優先し、手入力欄を空欄に戻すと自動計算へ切り替わります。</p>
      <p><a href="https://www.nta.go.jp/users/gensen/2026kiso/index.htm" target="_blank" rel="noreferrer">国税庁・令和8年度改正</a> ／ <a href="https://www.city.urasoe.lg.jp/doc/2026102300129/" target="_blank" rel="noreferrer">浦添市・令和9年度住民税改正</a> ／ <a href="https://www.kyoukaikenpo.or.jp/assets/R8_13tokyo.pdf" target="_blank" rel="noreferrer">協会けんぽ東京・令和8年度保険料額表</a></p><p>扶養は控除適用を確認した人数だけを入力し、その他所得・控除の空欄は0円として扱います。</p></details>
    </section>
    <section id="step-2"><h2>物件情報・販売図面</h2>
      <DesktopWorkspace listings={entries} managers={managers} rent={storedRent} onRestore={(listings,companies,rents)=>{
        setEntries(listings);setManagers(companies);setStoredRent(rents);setSlots([emptySlot(),emptySlot(),emptySlot()]);setCount(1);
      }}/>
      <SalesLedger desktop={desktop} entries={entries} setEntries={setEntries} onRemoved={id=>setSlots(old=>old.map(slot=>slot.listingId===id ? emptySlot() : slot))} onUpdated={saved=>setSlots(old=>old.map(slot=>slot.listingId===saved.id ? {
        ...slot,...fromListing(saved), plan:slot.plan, main:slot.main, secondary:slot.secondary, start:slot.start, costs:slot.costs,
        life:slot.life, building:slot.building, necessary:slot.necessary, landInterest:slot.landInterest, extras:slot.extras,
      } : slot))} managers={managers} setManagers={setManagers} onRegistered={added=>{
        const free=slots.flatMap((slot,i)=>!slot.listingId && !Object.values(slot.fields).some(Boolean) && !slot.start && slot.costs==null &&
          slot.terms.price==null && !Object.keys(slot.terms.evaluations ?? {}).length && slot.main.amount==null && slot.main.rate==null && slot.main.years==null &&
          slot.secondary.amount==null && slot.secondary.rate==null && slot.secondary.years==null ? [i] : []);
        const accepted=free.slice(0,added.length);
        setSlots(old=>old.map((slot,i)=>accepted.includes(i)?fromListing(added[accepted.indexOf(i)]):slot));
        if(accepted.length) setCount(Math.max(count,accepted.at(-1)!+1));
      }}/>
      <label>購入戸数<select value={count} onChange={(e)=>setCount(Number(e.currentTarget.value))}>
        {[1,2,3].map((n)=><option key={n} value={n}>{n}戸</option>)}</select></label>
      {shown.map(({slot},i)=><fieldset key={i}><legend>{slotName(slot,i)}</legend>
        <div className="salesGrid"><label>台帳から選択<select value={entries.some((entry)=>entry.id===slot.listingId) ? slot.listingId : ""} onChange={(e)=>{
          const saved=entries.find((entry)=>entry.id===e.currentTarget.value);
          if (saved) update(i,fromListing(saved));
          else if (slots[i].listingId) update(i,emptySlot());
        }}><option value="">手入力</option>{entries.filter((entry)=>!shown.some((other,j)=>j!==i && other.slot.listingId===entry.id))
          .map((entry)=><option key={entry.id} value={entry.id}>{listingLabel(entry)}</option>)}</select></label>
          {(["propertyName","room","salePrice","currentRent","managementFee","repairReserve","propertyTax","propertyTaxCombined"] as const).map((key)=>propertyField(i,key))}
          <NumberInput label="顧客への販売価格（円）" value={slot.terms.price ?? null} change={price=>update(i,{terms:{...slot.terms,price:price ?? undefined}})}/>
          <label>購入年月<input type="month" value={slot.start} onChange={(e)=>update(i,{start:e.currentTarget.value})}/></label>
          <NumberInput label="購入諸費用（円）" value={slot.costs} change={(costs)=>update(i,{costs})}/>
        </div>
        <details><summary>物件詳細・家賃の比較条件</summary><div className="salesGrid">
          {(["address","nearestStation","walkMinutes","layout","exclusiveArea","wallArea","insideArea","builtDate","builtAge","structure","askingRent","managementCompany","landShare","buildingShare","annualTaxUnspecified"] as const).map((key)=>propertyField(i,key))}
          <label>比較エリア（市区町村）<input value={slot.area} onChange={(e)=>update(i,{area:e.currentTarget.value,future:null})}/></label>
          <label>確認済みの緯度（任意）<input type="number" step="any" min="-90" max="90" value={slot.lat ?? ""} onChange={e=>{const n=e.currentTarget.valueAsNumber;update(i,{lat:Number.isFinite(n)&&Math.abs(n)<=90?n:null});}}/></label>
          <label>確認済みの経度（任意）<input type="number" step="any" min="-180" max="180" value={slot.lon ?? ""} onChange={e=>{const n=e.currentTarget.valueAsNumber;update(i,{lon:Number.isFinite(n)&&Math.abs(n)<=180?n:null});}}/></label>
          <label>管理会社<select value={managers.some((manager)=>manager.id===slot.managerId) ? slot.managerId : ""} onChange={(e)=>update(i,{managerId:e.currentTarget.value})}>
            <option value="">未選択</option>{managers.map((manager)=><option key={manager.id} value={manager.id}>{manager.name}</option>)}</select></label>
        </div>{slot.fields.managementCompany && <p>販売図面の管理会社候補 {slot.fields.managementCompany}</p>}</details>
      </fieldset>)}
    </section>
    <section id="step-3"><h2>金融機関・返済比率</h2>
      <LenderMasterSettings master={master} change={setMaster} locked={lockedMaster}
        toggleFrozen={()=>setLockedMaster(lockedMaster ? null : master)}/>
      <p>評価額から融資案を計算します。実際の融資額を入力するとその金額を使います。融資上限は評価額からの試算に適用します。金利・期間の入力欄を空欄にすると適用可能なマスター条件を使用します。</p>
      {shown.map(({slot,plan,funding,payments,effective,conditions,age},i)=><fieldset key={i}><legend>{slotName(slot,i)}</legend>
        <div className="salesGrid"><label>金融機関<select aria-label="金融機関" value={slot.plan} onChange={(e)=>update(i,{plan:Number(e.currentTarget.value),main:emptySalesLoan,secondary:emptySalesLoan,extras:[]})}>
          {financingPlans.map(([label],index)=><option key={label} value={index}>{label}</option>)}</select></label>
          <NumberInput label={plan[1]+"評価額（円）"} value={slot.terms.evaluations?.[plan[1]]?.amount ?? null} change={amount=>update(i,{
            terms:{...slot.terms,evaluations:{...slot.terms.evaluations,[plan[1]]:{...slot.terms.evaluations?.[plan[1]],amount:amount ?? undefined}}}
          })}/>
        </div>
        <LoanInputs label={plan[1]+"の主融資"} data={slot.main} effective={effective[0]} condition={conditions[0]} change={(patch)=>update(i,{main:{...slot.main,...patch}})}/>
        {plan[2] && <LoanInputs label={plan[2]+"の補完融資"} data={slot.secondary} effective={effective[1]} condition={conditions[1]} change={(patch)=>update(i,{secondary:{...slot.secondary,...patch}})}/>}
        {(slot.terms.evaluations?.[plan[1]]?.checked || slot.terms.notes) && <details><summary>台帳の評価確認日・備考</summary>
          <p>確認日 {slot.terms.evaluations?.[plan[1]]?.checked || "未確認"} ／ {slot.terms.notes || "備考なし"}</p>
        </details>}
        {funding && <p>主融資 {yen(funding.mainLoan)} ／ 補完融資の必要額 {yen(funding.secondaryExpected)}・適用額 {yen(funding.secondaryLoan)}
          ／ 物件価格分の自己資金 {yen(funding.purchaseEquity)} ／ 諸費用込みの必要自己資金 <strong>{yen(funding.equity)}</strong> ／ 上限による追加不足 {yen(funding.capShortfall)}</p>}
        {funding?.approvalAboveLimit && <p role="alert">承認入力額が設定した試算上限を超えています。収支計算には承認額を使用します。融資条件を確認してください。</p>}
        {funding?.invalid && <p role="alert">融資額合計を物件価格以下にしてください。諸費用は別計算です。</p>}
        {current && <p>通常返済の総支払利息 {yen(current.baseline.states[i].interest)} ／ 完済時年齢 {
          age!=null && current.baseline.states[i].paidOff!=null
          ? (age+(current.baseline.states[i].paidOff!-monthKey(slot.start))/12).toFixed(1)+"歳" : "算定対象外"}</p>}
        <p>初年度返済 主融資 {yen(payments[0])} ／ 補完融資 {yen(payments.length>1 ? payments[1] : 0)}</p>
      </fieldset>)}
      <div className="salesGrid">{[0,1,2,3].map((n)=>{
        const amount=n ? sumAnnual(n) : 0;
        return <p key={n}>{n ? n+"戸購入後" : "購入前"} <strong>{percent(amount == null ? null : repaymentRatio(customer.salary, customer.existingAnnual, amount))}</strong></p>;
      })}</div>
      <p>年収に対する既存返済と各融資の初年度返済の合計です。金融機関独自の算定・審査条件は各社へ確認してください。</p>
    </section>
    <section id="step-4"><h2>購入後の収支</h2>
      <p>各物件の取得後12か月の通常返済ベース。月間は年額の12分の1で、税引後は最初の比較暦年の概算です。</p>
      {shown.filter((row)=>row.missing.length).map((row,i)=><p key={i}>{row.purchase.name} の未入力・要確認 {row.missing.join("、")}</p>)}
      <div className="salesTable"><table><thead><tr><th>項目</th>{shown.map((p,i)=><th key={i}>{p.purchase.name}</th>)}<th>合計</th></tr></thead>
        <tbody>{(["月額賃料","月額管理費","月額修繕積立金","年額固定資産税（固都税合計がある場合は合計）","主融資月返済","補完融資月返済","月間収支","年間収支","税引後収支（比較暦年）"] as const).map((label,index)=>{
          const values=shown.map((row,i)=>{
            const payment=total(row.payments);
            const tax=cases[i]?.tax.find((item)=>item.year===year)?.cashAfterTax ?? null;
            const previous=i===0 ? 0 : cases[i-1]?.tax.find((item)=>item.year===year)?.cashAfterTax ?? null;
            const net=row.rent != null && row.expenses != null && payment != null ? row.rent*12-row.expenses-payment : null;
            return [row.rent,row.management,row.reserve,row.fixed,row.payments[0]==null ? null : row.payments[0]/12,
              row.payments.length < 2 ? 0 : row.payments[1]==null ? null : row.payments[1]/12,net==null ? null : net/12,net,
              tax != null && previous != null ? tax-previous : null][index];
          });
          return <tr key={label}><th>{label}</th>{values.map((v,i)=><td key={i}>{yen(v)}</td>)}<td>{yen(total(values))}</td></tr>;
        })}</tbody></table></div>
      <p>物件別の税引後収支は、購入順に1戸追加したときの世帯合算試算の増減です。</p>
      {current?.plan.months[420] && <p>購入開始から35年経過後の月間試算　賃料 {yen(current.plan.months[420].rent)} ／ 税引前の通常返済控除後 {yen(current.plan.months[420].netOperations-current.plan.months[420].payment)}。</p>}
    </section>
    <section id="step-5"><h2>繰り上げ返済</h2>
      <label><input type="checkbox" disabled={count<2} checked={chain && count>1} onChange={(e)=>setChain(e.currentTarget.checked)}/>完済物件の余剰CFを残りの物件に充当</label>
      <div className="salesGrid">{count>1 && chain && <NumberInput label="充当割合（%）" value={share} max={100} change={setShare}/>}
        <NumberInput label="追加自己資金の上限（円）" value={budget} change={setBudget}/></div>
      {shown.map(({slot,plan},i)=><details key={i}><summary>{slotName(slot,i)}の繰り上げ返済予定</summary>
        <p>各年の購入応当月に期間短縮型で返済します。</p>
        {slot.extras.map((entry,index)=><fieldset key={entry.id}><legend>予定 {index+1}</legend><div className="salesGrid">
          <NumberInput label="何年目" value={entry.year} max={50} change={(year)=>update(i,{extras:slot.extras.map((e)=>e.id===entry.id ? {...e,year} : e)})}/>
          <NumberInput label="繰り上げ返済額（円）" value={entry.amount} change={(amount)=>update(i,{extras:slot.extras.map((e)=>e.id===entry.id ? {...e,amount} : e)})}/>
          <label>返済する融資<select value={entry.loan} onChange={(e)=>update(i,{extras:slot.extras.map((item)=>item.id===entry.id ? {...item,loan:Number(e.currentTarget.value)} : item)})}>
            <option value={0}>主融資</option>{plan[2] && <option value={1}>{plan[2]}</option>}</select></label>
          <button type="button" onClick={()=>update(i,{extras:slot.extras.filter((e)=>e.id!==entry.id)})}>予定を削除</button>
        </div></fieldset>)}
        <button type="button" onClick={()=>update(i,{extras:[...slot.extras,{id:crypto.randomUUID(),year:null,amount:null,loan:0}]})}>返済予定を追加</button>
      </details>)}
      {current ? <><div className="salesTable"><table><thead><tr>{["物件","通常の完済年月","繰り上げ後の完済年月","完済時年齢","短縮期間","削減利息"].map((v)=><th key={v}>{v}</th>)}</tr></thead>
        <tbody>{current.plan.states.map((p,i)=>{
          const original=current.baseline.states[i].paidOff, finish=p.paidOff;
          return <tr key={i}><th>{p.purchase.name}</th><td>{original==null ? "借入なし" : monthLabel(original)}</td><td>{finish==null ? "借入なし" : monthLabel(finish)}</td>
            <td>{finish==null || customer.age==null ? "—" : (customer.age+(finish-current.plan.months[0].key)/12).toFixed(1)+"歳"}</td>
            <td>{original==null || finish==null ? "—" : (original-finish)+"か月"}</td><td>{yen(current.baseline.states[i].interest-p.interest)}</td></tr>;
        })}</tbody></table></div>
        <LoanBalance baseline={current.baseline} plan={current.plan}/>
        {repaymentReport && <>
          <h3>全額自己資金・融資返済の比較</h3>
          <p>主融資と補完融資には個別に算定した適用期間を使用します。返済方式は元利均等です。月額返済は各物件の初年度返済額の月平均合計です。初回購入から35年間を比較し、資金収支では購入時の自己資金と繰り上げ返済を控除します。税額は実際の納税月によらず暦年の運用月に配賦します。</p>
          <div className="salesTable"><table><thead><tr>{repaymentReport.comparison.rows[0].map((cell,i)=><th key={i}>{cell.value}</th>)}</tr></thead><tbody>
            {repaymentReport.comparison.rows.slice(1).map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell.value==null?"算定不能":
              typeof cell.value==="number"?cell.value.toLocaleString("ja-JP",{maximumFractionDigits:2}):cell.value}</td>)}</tr>)}
          </tbody></table></div>
          <div className="salesGrid">{repaymentReport.charts.map(sheet=><figure key={sheet.title}>
            {sheet.chart ? <PrintChart chart={sheet.chart}/> : <figcaption>{sheet.title} 算定不能</figcaption>}
          </figure>)}</div>
        </>}
        <p>{current.tax.length ? "概算の税確保額を控除して充当します。" : "税務条件が未確定のため、税引前の余剰CFで試算しています。"} 返済予定額は当月の余剰と追加自己資金の範囲で適用します。</p>
      </> : <p>物件・融資条件を確認すると返済比較を表示します。</p>}
    </section>
    <section id="step-6"><h2>家賃相場</h2>
      <SalesRent targets={rentTargets} selected={marketIndex} setSelected={setMarketProperty} onFuture={future=>update(marketIndex,{future})} onReport={setRentReport}
        storedRent={storedRent} onStoredRent={setStoredRent}/>
      <SalesLand address={activeMarket.fields.address ?? ""} coordinates={rentTargets[marketIndex].target.coordinates} onReport={setLandReport}/>
    </section>
    <section id="step-7"><h2>節税</h2>
      <p>令和8年分所得税・令和9年度住民税所得割の条件を使った概算です。将来の税制、自治体の非課税判定、均等割、個別の税額控除、納税時期は反映していません。</p>
      <p><a href="#customer-tax-inputs">顧客情報で税務条件を編集</a></p>
      {shown.map(({slot},i)=><details key={i}><summary>{slotName(slot,i)}の税務条件</summary><div className="salesGrid">
        {([["building","建物取得価額（円）"],["life","確認した耐用年数"],["necessary","年間必要経費（利息・償却を除く）"],["landInterest","土地取得借入利息の割合（%）"]] as const).map(([key,label])=>
          <NumberInput key={key} label={label} value={slot[key]} max={key==="landInterest"?100:undefined} change={(n)=>update(i,{[key]:n})}/>)}
      </div></details>)}
      {current?.tax.length ? <label>比較暦年<select value={year ?? ""} onChange={(e)=>setTaxYear(Number(e.currentTarget.value))}>
        {current.tax.map(({year})=><option key={year} value={year}>{year}年</option>)}</select></label> : <p>年収・社会保険料と、各物件の税務条件を入力すると算定します。</p>}
      <div className="salesTable"><table><thead><tr>{["戸数","購入前税額","購入後税額","年間税負担増減","累積税負担増減","減価償却終了後の税額","税引後収支"].map((v)=><th key={v}>{v}</th>)}</tr></thead>
        <tbody><tr><th>購入前</th>{[beforeTax?.total,beforeTax?.total,0,0,null,null].map((v,i)=><td key={i}>{yen(v)}</td>)}</tr>{[1,2,3].map((n)=>{
          const years=cases[n-1]?.tax ?? [];
          const row=years.find((item)=>item.year===year);
          const lastDep=years.findLastIndex((item)=>item.depreciation>0);
          const after=lastDep>=0 ? years[lastDep+1] : null;
          return <tr key={n}><th>{n}戸</th>{[row?.before.total,row?.after.total,row?.delta,row?.cumulative,after?.after.total,row?.cashAfterTax]
            .map((v,i)=><td key={i}>{yen(v)}</td>)}</tr>;
        })}</tbody></table></div>
      <p>年間・累積の負担増減はマイナスが税負担減です。税額表には繰り上げ後の利息を反映します。</p>
      <SalesPrint sheets={printSheets} internalSheet={internalSheet}/>
    </section>
  </main>;
}
