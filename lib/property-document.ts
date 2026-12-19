export type PropertyRecord = {
  propertyName:string; address:string; nearestStation:string; walkMinutes:string;
  salePrice:string; landArea:string; exclusiveArea:string; buildingArea:string;
  builtDate:string; structure:string; layout:string; floors:string; totalUnits:string;
  managementCompany:string; managementFee:string; repairReserve:string;
  currentRent:string; askingRent:string; propertyTax:string; acquisitionTax:string;
  loanAmount:string; loanRate:string; loanYears:string; otherCosts:string;
};

export const emptyProperty:PropertyRecord={propertyName:"",address:"",nearestStation:"",walkMinutes:"",salePrice:"",landArea:"",exclusiveArea:"",buildingArea:"",builtDate:"",structure:"",layout:"",floors:"",totalUnits:"",managementCompany:"",managementFee:"",repairReserve:"",currentRent:"",askingRent:"",propertyTax:"",acquisitionTax:"",loanAmount:"",loanRate:"",loanYears:"",otherCosts:""};

export const propertyLabels:Record<keyof PropertyRecord,string>={propertyName:"物件名",address:"所在地",nearestStation:"最寄り駅",walkMinutes:"駅徒歩（分）",salePrice:"販売価格（円）",landArea:"土地面積（㎡）",exclusiveArea:"専有面積（㎡）",buildingArea:"建物面積（㎡）",builtDate:"築年月",structure:"構造",layout:"間取り",floors:"階数",totalUnits:"総戸数",managementCompany:"管理会社",managementFee:"管理費（月額・円）",repairReserve:"修繕積立金（月額・円）",currentRent:"現在賃料（月額・円）",askingRent:"募集賃料（月額・円）",propertyTax:"固定資産税（年額・円）",acquisitionTax:"不動産取得税（円）",loanAmount:"借入金額（円）",loanRate:"借入金利（%）",loanYears:"借入期間（年）",otherCosts:"その他諸費用（円）"};

const aliases:Record<keyof PropertyRecord,string[]>={
 propertyName:["物件名","名称"],address:["所在地","住所"],nearestStation:["最寄駅","最寄り駅","交通"],walkMinutes:["徒歩","駅徒歩"],salePrice:["販売価格","価格","売価"],landArea:["土地面積","敷地面積"],exclusiveArea:["専有面積"],buildingArea:["建物面積","延床面積"],builtDate:["築年月","築年","竣工"],structure:["構造"],layout:["間取り"],floors:["階数","所在階"],totalUnits:["総戸数"],managementCompany:["管理会社","管理形態"],managementFee:["管理費"],repairReserve:["修繕積立金"],currentRent:["現在賃料","現況賃料"],askingRent:["募集賃料","想定賃料"],propertyTax:["固定資産税"],acquisitionTax:["不動産取得税"],loanAmount:["借入金額","融資額"],loanRate:["借入金利","金利"],loanYears:["借入期間","返済期間"],otherCosts:["その他諸費用","諸費用"]
};

const escapeRegExp=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
export function extractProperty(text:string):PropertyRecord{
 const normalized=text.replace(/\r/g,"\n").replace(/[\t　]+/g," ");
 const result={...emptyProperty};
 (Object.keys(aliases) as (keyof PropertyRecord)[]).forEach(key=>{
   for(const label of aliases[key]){
     const match=normalized.match(new RegExp(`${escapeRegExp(label)}\\s*[：:]?\\s*([^\\n|｜]{1,80})`,"i"));
     if(match?.[1]){result[key]=match[1].trim().replace(/^[-–—]\s*/,"");break;}
   }
 });
 return result;
}

export const numberValue=(value:string)=>Number(value.replace(/[,，円㎡%年]/g,"").trim())||0;

export function monthlyPayment(principal:number,annualRate:number,years:number){
 if(principal<=0||years<=0)return 0;
 const n=years*12,r=annualRate/100/12;
 return r===0?principal/n:principal*r*Math.pow(1+r,n)/(Math.pow(1+r,n)-1);
}

export function equalPrincipalPayment(principal:number,annualRate:number,years:number,month=1){
 if(principal<=0||years<=0)return 0;const n=years*12;const principalPart=principal/n;const balance=Math.max(0,principal-principalPart*(month-1));return principalPart+balance*annualRate/100/12;
}

export function proposalMetrics(p:PropertyRecord){
 const price=numberValue(p.salePrice),rent=numberValue(p.askingRent||p.currentRent);
 const annualRent=rent*12;
 const annualCosts=(numberValue(p.managementFee)+numberValue(p.repairReserve))*12+numberValue(p.propertyTax)+numberValue(p.otherCosts);
 const payment=monthlyPayment(numberValue(p.loanAmount),numberValue(p.loanRate),numberValue(p.loanYears));
 return {annualRent,monthlyPayment:payment,monthlyCashFlow:rent-numberValue(p.managementFee)-numberValue(p.repairReserve)-payment,grossYield:price?annualRent/price*100:0,netYield:price?Math.max(0,annualRent-annualCosts)/price*100:0};
}

export function toSpreadsheetXml(p:PropertyRecord){
 const esc=(v:string)=>v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
 const rows=(Object.keys(propertyLabels) as (keyof PropertyRecord)[]).map(k=>`<Row><Cell><Data ss:Type="String">${esc(propertyLabels[k])}</Data></Cell><Cell><Data ss:Type="String">${esc(p[k]||"未確認")}</Data></Cell></Row>`).join("");
 return `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="物件情報"><Table>${rows}</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><PageSetup><Layout x:Orientation="Portrait"/></PageSetup></WorksheetOptions></Worksheet></Workbook>`;
}
