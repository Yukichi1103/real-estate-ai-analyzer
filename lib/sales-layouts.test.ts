import { expect, test } from "vitest";
import { candidateValueKey, salesSheetCandidates, type SheetKey } from "./sales-sheet";

const cases = [
 {text:"物件名：架空中央\n住戸番号：305\n売買価格（万円）｜2780\n所在地：東京都千代田区架空1\nアクセス：架空駅 駅歩5分\n壁芯面積：45.3㎡\n内法面積：41㎡\n竣工年月：平成20年6月\n築年数：18年\n固都税：60,000円\n固定資産税：50,000円\n管理委託先：架空管理\n現況賃料：月額87,000円",
 expected:{propertyName:"架空中央",room:"305",salePrice:"2780万円",address:"東京都千代田区架空1",nearestStation:"架空駅",walkMinutes:"5分",wallArea:"45.3㎡",insideArea:"41㎡",builtDate:"2008年6月",builtAge:"18年",propertyTaxCombined:"60000円",propertyTax:"50000円",managementCompany:"架空管理",currentRent:"87000円"}},
 {text:"物件名 | 架空北棟 | 号室 | 702\n価 格 | 1980万円 | 間取り | 1LDK\n建物構造｜RC造｜専有面積｜38.1m²\n募集家賃｜年額1,080,000円\n管理費｜年間36,000円\n修繕積立金（月額）｜8,500円\n土地・建物割合｜40：60",
 expected:{propertyName:"架空北棟",room:"702",salePrice:"1980万円",layout:"1LDK",structure:"RC造",exclusiveArea:"38.1m2",askingRent:"90000円",managementFee:"3000円",repairReserve:"8500円",landShare:"40%",buildingShare:"60%"}},
] as const;

test("異なるレイアウトで項目名・単位・税額種別を検証する",()=>{
 const counts={correct:0,missing:0,wrong:0};
 for(const fixture of cases){
  const candidates=salesSheetCandidates([{text:fixture.text,location:"1 ページ"}]);
  for(const [name,want] of Object.entries(fixture.expected)){
   const key=name as SheetKey;
   const values=candidates[key];
   if(!values?.length) counts.missing++;
   else if(new Set(values.map(v=>candidateValueKey(key,v.value))).size===1 &&
     candidateValueKey(key,values[0].value)===candidateValueKey(key,want)) counts.correct++;
   else counts.wrong++;
  }
 }
 expect(counts).toEqual({correct:25,missing:0,wrong:0});
});
