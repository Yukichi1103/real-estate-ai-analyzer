import { expect, test } from "vitest";
import { areaFromAddress, landChange, searchNearbyRents, summarizeRent, type NearbyTarget, type RentFilters } from "./sales-market";
import { monthlyRent, type RentalObservation } from "./rent-market";
import { splitPrintSheets, salesSheet } from "./sales-report";

test("同一エリアと半径を区別し、少数事例の場合は徒歩条件を広げる",()=>{
  const target:NearbyTarget={area:"千代田区",station:"東京",walk:5,layout:"1LDK",sqm:50,age:10,structure:"RC",coordinates:{lat:35.68,lon:139.77}};
  const common:RentalObservation={area:"千代田区",station:"東京",walk:6,layout:"1DK",sqm:55,age:11,structure:"RC",month:"2026-01",rent:100000,kind:"成約",source:"合成"};
  const rows=[common,{...common,walk:9,rent:110000},{...common,area:"中央区",lat:35.681,lon:139.774,rent:120000},{...common,area:"中央区",rent:200000}];
  const f:RentFilters={radius:1,walk:3,sqm:20,age:5,relax:true,sameLayout:true,sameStation:false,sameStructure:false};
  const matches=searchNearbyRents(rows,target,f,"2025-01","2026-12");
  expect(matches.level).toBe(1);
  expect(matches.rows).toHaveLength(3);
  expect(summarizeRent(matches.rows)?.median).toBe(110000);
  expect(searchNearbyRents([{...common,age:46}],target,f,"2025-01","2026-12",true).rows).toHaveLength(1);
  expect(areaFromAddress("神奈川県横浜市港北区試験町")).toBe("横浜市港北区");
});
test("年次の欠測は算定不能とし、35年経過時から将来参考額を反映する",()=>{
  expect(landChange([[1996,300],[2025,500],[2026,600]],30)).toBe(100);
  expect(landChange([[1996,300],[2025,500],[2026,600]],20)).toBeNull();
  const rent={grossAnnual:1_200_000,change:0,vacancy:0,year35Monthly:75000};
  expect(monthlyRent(1_200_000,419,rent)).toBe(100000);
  expect(monthlyRent(1_200_000,420,rent)).toBe(75000);
});
test("縦は行の先頭項目を再掲して表を分割し、同じ全セルを出力する",()=>{
  const headings=Array.from({length:12},(_,i)=>"列"+i);
  const source=salesSheet("返済",headings,[headings.map((_,i)=>i)]);
  const parts=splitPrintSheets([source],"portrait");
  expect(parts.map(s=>s.rows[0].length)).toEqual([6,6,2]);
  expect(parts.flatMap((s,i)=>s.rows[1].slice(i===0?0:1).map(c=>c.value))).toEqual(headings.map((_,i)=>i));
});
