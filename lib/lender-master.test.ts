import { describe, expect, it } from "vitest";
import { financingPlans } from "./sales-finance";
import { buildingAgeAt, emptyLenderMaster, emptyLenderTerms, lenderCondition, lenderIds, readLenderMaster } from "./lender-master";

const fake = {...emptyLenderMaster,lenders:Object.fromEntries(lenderIds.map(id=>[id,{
  ...emptyLenderTerms, rate:1.1, maxYears:id==="滋賀無担保"?15:33, payoffAge:77, buildingLimit:id==="アプラス"?null:58,
  effective:"2026-03-15",
}]))};
describe("業務用融資マスター",()=>{
  it.each(financingPlans)("%sは主融資と補完を個別に判定",(_name,main,secondary)=>{
    const evaluate=(bank:typeof main|NonNullable<typeof secondary>)=>lenderCondition(fake,bank,51,37,"2026-04");
    expect(evaluate(main).years).toBe(21);
    if(secondary)expect(evaluate(secondary).years).toBe(secondary==="アプラス"?26:15);
  });
  it("月を起点に建物の経過年と最新の期間上限を算出する",()=>{
    expect(buildingAgeAt("平成20年5月","2026-04")).toBeCloseTo(17+11/12);
    expect(buildingAgeAt("2008","2026-04")).toBeNull();
    expect(buildingAgeAt("2026-05","2026-04")).toBeNull();
    expect(lenderCondition(fake,"SBJ",51.5,37.25,"2026-04").years).toBe(20);
    expect(lenderCondition({...fake,buildingRule:"full"},"SBJ",51.5,37.25,"2026-04").years).toBe(21);
    expect(lenderCondition({...fake,exclusivePayoffAge:true},"SBJ",60,5,"2026-04").years).toBe(16);
  });
  it("条件外と不足、適用開始前、アプラスの暫定条件を区別する",()=>{
    expect(lenderCondition(fake,"UI",77,30,"2026-04")).toMatchObject({years:0,state:"期間条件外"});
    expect(lenderCondition(fake,"UI",55,58,"2026-04")).toMatchObject({years:0,state:"期間条件外"});
    expect(lenderCondition(fake,"UI",55,null,"2026-04").years).toBeNull();
    expect(lenderCondition(fake,"UI",55,30,"2026-02").terms).toBeUndefined();
    expect(lenderCondition(fake,"アプラス",55,null,"2026-04").years).toBe(22);
    expect(lenderCondition(emptyLenderMaster,"UI",55,30,"2026-04").years).toBeNull();
  });
  it("条件だけをファイルから復元し、不正な日付を拒否する",()=>{
    const imported=readLenderMaster(JSON.stringify({version:1,...fake,customer:"dummy"}));
    expect(imported).toEqual(fake);
    expect(()=>readLenderMaster(JSON.stringify({version:1,...fake,lenders:{SBJ:{...fake.lenders.SBJ,checked:"2026-02-30"}}}))).toThrow();
  });
});
