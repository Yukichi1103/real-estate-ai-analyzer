import {describe,expect,it} from "vitest";
import {emptyProperty,equalPrincipalPayment,extractProperty,monthlyPayment,proposalMetrics,toSpreadsheetXml} from "./property-document";
describe("property document",()=>{
 it("extracts labelled Japanese fields and leaves missing values empty",()=>{const p=extractProperty("物件名：テストレジデンス\n所在地 東京都千代田区\n販売価格: 50,000,000円\n管理費 12,000円");expect(p.propertyName).toBe("テストレジデンス");expect(p.address).toBe("東京都千代田区");expect(p.salePrice).toBe("50,000,000円");expect(p.askingRent).toBe("");});
 it("calculates a standard annuity accurately",()=>expect(monthlyPayment(30_000_000,1.5,35)).toBeCloseTo(91855,0));
 it("calculates equal-principal first and final payments",()=>{expect(equalPrincipalPayment(12_000_000,1.2,10,1)).toBeCloseTo(112000,0);expect(equalPrincipalPayment(12_000_000,1.2,10,120)).toBeCloseTo(100100,0);});
 it("combines rent, costs and loan without inventing values",()=>{const m=proposalMetrics({...emptyProperty,salePrice:"50000000",askingRent:"200000",managementFee:"10000",repairReserve:"10000",loanAmount:"30000000",loanRate:"1.5",loanYears:"35"});expect(m.grossYield).toBeCloseTo(4.8);expect(m.monthlyCashFlow).toBeGreaterThan(0);});
 it("escapes spreadsheet content",()=>expect(toSpreadsheetXml({...emptyProperty,propertyName:"A&B<"})).toContain("A&amp;B&lt;"));
});
