import {describe,expect,it} from "vitest";
import {strFromU8,unzipSync} from "fflate";
import {emptyProperty} from "./property-document";
import {createProposalXlsx,fillTemplateXlsx} from "./xlsx-export";

describe("xlsx export",()=>{
 it("creates an OOXML workbook with live loan formulas",()=>{const bytes=createProposalXlsx({...emptyProperty,propertyName:"匿名物件",salePrice:"50000000",askingRent:"200000"},[{name:"物件ローン",principal:30000000,annualRate:1.5,years:35,method:"annuity"}]);const files=unzipSync(bytes);expect(files["[Content_Types].xml"]).toBeTruthy();const sheet=strFromU8(files["xl/worksheets/sheet1.xml"]);expect(sheet).toContain("匿名物件");expect(sheet).toContain("PMT(C7/12,D7*12,B7)");expect(strFromU8(files["xl/workbook.xml"])).toContain('calcMode="auto"');});
 it("changes only mapped template cells",()=>{const source=createProposalXlsx({...emptyProperty,propertyName:"旧名称"},[]);const out=fillTemplateXlsx(new Uint8Array(source).buffer,{propertyName:"B3"},{propertyName:"新名称"});const sheet=strFromU8(unzipSync(out)["xl/worksheets/sheet1.xml"]);expect(sheet).toContain("新名称");expect(sheet).not.toContain("旧名称");expect(sheet).toContain('mergeCell ref="A1:F1"');});
});
