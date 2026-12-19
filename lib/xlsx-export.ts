import {strToU8,zipSync,unzipSync,strFromU8} from "fflate";
import type {PropertyRecord} from "./property-document";
import type {ManagedProperty,PortfolioAnalysis} from "./portfolio";

const esc=(v:string)=>v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const cell=(ref:string,value:string|number,formula?:string)=>`<c r="${ref}"${typeof value==="string"?' t="inlineStr"':""}>${formula?`<f>${esc(formula)}</f>`:""}${typeof value==="string"?`<is><t>${esc(value)}</t></is>`:`<v>${Number.isFinite(value)?value:0}</v>`}</c>`;

export type LoanExport={name:string;principal:number;annualRate:number;years:number;method:"annuity"|"equalPrincipal"};

export function createProposalXlsx(p:PropertyRecord,loans:LoanExport[]){
 const rows=[
  `<row r="1">${cell("A1","顧客向け物件提案書")}</row>`,
  `<row r="3">${cell("A3","物件名")}${cell("B3",p.propertyName||"未確認")}${cell("D3","所在地")}${cell("E3",p.address||"未確認")}</row>`,
  `<row r="4">${cell("A4","販売価格")}${cell("B4",Number(p.salePrice.replace(/\D/g,""))||0)}${cell("D4","募集賃料（月額）")}${cell("E4",Number(p.askingRent.replace(/\D/g,""))||0)}</row>`,
  `<row r="6">${cell("A6","ローン名")}${cell("B6","借入金額")}${cell("C6","年利")}${cell("D6","期間（年）")}${cell("E6","返済方式")}${cell("F6","初月返済額")}</row>`,
  ...loans.map((l,i)=>{const r=7+i;const formula=l.method==="annuity"?`-PMT(C${r}/12,D${r}*12,B${r})`:`B${r}/(D${r}*12)+B${r}*C${r}/12`;return `<row r="${r}">${cell(`A${r}`,l.name)}${cell(`B${r}`,l.principal)}${cell(`C${r}`,l.annualRate/100)}${cell(`D${r}`,l.years)}${cell(`E${r}`,l.method==="annuity"?"元利均等":"元金均等")}${cell(`F${r}`,0,formula)}</row>`}),
  `<row r="${8+loans.length}">${cell(`A${8+loans.length}`,"月々返済額合計")}${cell(`F${8+loans.length}`,0,`SUM(F7:F${6+loans.length})`)}</row>`,
  `<row r="${10+loans.length}">${cell(`A${10+loans.length}`,"月間収支")}${cell(`F${10+loans.length}`,0,`E4-SUM(F7:F${6+loans.length})`)}</row>`
 ].join("");
 const sheet=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="22" customWidth="1"/><col min="2" max="6" width="18" customWidth="1"/></cols><sheetData>${rows}</sheetData><mergeCells count="1"><mergeCell ref="A1:F1"/></mergeCells><pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0" footer="0"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="1"/></worksheet>`;
 const files:Record<string,Uint8Array>={
  "[Content_Types].xml":strToU8(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
  "_rels/.rels":strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
  "xl/workbook.xml":strToU8(`<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="物件提案書" sheetId="1" r:id="rId1"/></sheets><calcPr calcMode="auto" iterate="1" iterateCount="100" iterateDelta="0.001"/></workbook>`),
  "xl/_rels/workbook.xml.rels":strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
  "xl/styles.xml":strToU8(`<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="10"/><name val="Yu Gothic"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
  "xl/worksheets/sheet1.xml":strToU8(sheet)
 };
 return zipSync(files,{level:6});
}

export function fillTemplateXlsx(buffer:ArrayBuffer,mapping:Record<string,string>,values:Record<string,string>){
 const files=unzipSync(new Uint8Array(buffer));
 const key="xl/worksheets/sheet1.xml";
 if(!files[key])throw new Error("先頭ワークシートが見つかりません。");
 let xml=strFromU8(files[key]);
 for(const [field,refRaw] of Object.entries(mapping)){
  const ref=refRaw.trim().toUpperCase(); if(!/^[A-Z]{1,3}[1-9]\d*$/.test(ref))throw new Error(`${field}のセル番地が不正です。`);
  const value=values[field]||"未確認";
  const re=new RegExp(`<c\\b([^>]*\\br="${ref}"[^>]*)>[\\s\\S]*?<\\/c>`);
  if(!re.test(xml))throw new Error(`テンプレートの${ref}セルが見つかりません。`);
  xml=xml.replace(re,`<c r="${ref}" t="inlineStr"><is><t>${esc(value)}</t></is></c>`);
 }
 files[key]=strToU8(xml);
 return zipSync(files,{level:6});
}

export function createPortfolioXlsx(rows:{property:ManagedProperty;analysis:PortfolioAnalysis}[]){
 const headings=["物件名","所在地","検討状況","仕入価格","想定売却価格","仕入上限","想定利益","利益率","ストレス後利益","リスクスコア","判定"];
 const body=[`<row r="1">${headings.map((x,i)=>cell(`${String.fromCharCode(65+i)}1`,x)).join("")}</row>`,...rows.map(({property:p,analysis:a},i)=>{const r=i+2,values:(string|number)[]=[p.record.propertyName||"未確認",p.record.address||"未確認",p.status,p.purchasePrice,p.expectedSalePrice,a.maxPurchase??0,a.profit??0,a.margin??0,a.stressProfit??0,p.riskScore??0,a.available?a.reason:"査定不能"];return`<row r="${r}">${values.map((x,j)=>cell(`${String.fromCharCode(65+j)}${r}`,x)).join("")}</row>`})].join("");
 const sheet=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="11" width="18" customWidth="1"/></cols><sheetData>${body}</sheetData><autoFilter ref="A1:K${rows.length+1}"/><pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0" footer="0"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>`;
 const files:Record<string,Uint8Array>={"[Content_Types].xml":strToU8(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),"_rels/.rels":strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),"xl/workbook.xml":strToU8(`<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="仕入候補ランキング" sheetId="1" r:id="rId1"/></sheets><calcPr calcMode="auto"/></workbook>`),"xl/_rels/workbook.xml.rels":strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),"xl/styles.xml":strToU8(`<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="10"/><name val="Yu Gothic"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="1"><xf/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),"xl/worksheets/sheet1.xml":strToU8(sheet)};return zipSync(files,{level:6});
}
