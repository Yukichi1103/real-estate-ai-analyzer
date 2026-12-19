export type PriceHistory=[number,number][];
export type ModelName="前年据え置き基準"|"線形トレンド（統計）"|"Ridge回帰（機械学習）";
export type ModelMetric={model:ModelName;mae:number;rmse:number;directionAccuracy:number;coverage80:number;folds:number};
export type ForecastPoint={months:6|12|36|60;neutral:number;bull:number;bear:number;lower80:number;upper80:number};
type Factor={label:string;value:string;impact:"up"|"down"|"neutral"|"missing";note:string};
export type ForecastResult=
 |{status:"validated";kind:"公示地価";selectedModel:ModelName;metrics:ModelMetric[];points:ForecastPoint[];riskScore:number;confidence:"低"|"中"|"高";factors:Factor[];limitations:string[];historyCount:number}
 |{status:"unavailable";reason:string;historyCount:number};

const mean=(values:number[])=>values.reduce((a,b)=>a+b,0)/values.length;
const predictLinear=(train:PriceHistory,year:number,ridge=0)=>{
 const xs=train.map(([x])=>x),ys=train.map(([,y])=>y),mx=mean(xs),my=mean(ys);
 const slope=xs.reduce((sum,x,i)=>sum+(x-mx)*(ys[i]-my),0)/(xs.reduce((sum,x)=>sum+(x-mx)**2,0)+ridge);
 return Math.max(0,my+slope*(year-mx));
};
const predict=(name:ModelName,train:PriceHistory,year:number)=>name==="前年据え置き基準"?train.at(-1)![1]:predictLinear(train,year,name==="Ridge回帰（機械学習）"?2:0);

export function backtest(history:PriceHistory):ModelMetric[]{
 const clean=history.filter(([,value])=>value>0).sort((a,b)=>a[0]-b[0]);
 const names:ModelName[]=["前年据え置き基準","線形トレンド（統計）","Ridge回帰（機械学習）"];
 return names.map(model=>{
  const results:{actual:number;pred:number;previous:number}[]=[];
  for(let i=5;i<clean.length;i++)results.push({actual:clean[i][1],pred:predict(model,clean.slice(0,i),clean[i][0]),previous:clean[i-1][1]});
  const errors=results.map(x=>x.pred-x.actual),rmse=Math.sqrt(mean(errors.map(x=>x*x))),mae=mean(errors.map(Math.abs));
  const direction=results.filter(x=>Math.sign(x.pred-x.previous)===Math.sign(x.actual-x.previous)).length/results.length*100;
  const covered=results.filter(x=>Math.abs(x.pred-x.actual)<=1.2816*rmse).length/results.length*100;
  return{model,mae:Math.round(mae),rmse:Math.round(rmse),directionAccuracy:Math.round(direction),coverage80:Math.round(covered),folds:results.length};
 });
}

export function validatedForecast(history:PriceHistory,options:{stationDistanceM?:number|null;buildingAge?:number|null;interestRate?:number|null;transactionCount?:number|null;populationChange?:number|null}={}):ForecastResult{
 const clean=history.filter(([,value])=>value>0).sort((a,b)=>a[0]-b[0]);
 if(clean.length<8)return{status:"unavailable",reason:"時系列バックテストに必要な実測値が8時点未満です",historyCount:clean.length};
 const metrics=backtest(clean);
 if(metrics.some(x=>!Number.isFinite(x.rmse)))return{status:"unavailable",reason:"検証可能な時系列分割を作成できません",historyCount:clean.length};
 const selected=[...metrics].sort((a,b)=>a.rmse-b.rmse)[0],last=clean.at(-1)!,rmse=selected.rmse;
 const points=([6,12,36,60]as const).map(months=>{
  const years=months/12,neutral=predict(selected.model,clean,last[0]+years),band=1.2816*rmse*Math.sqrt(Math.max(years,.5)),drift=neutral/last[1]-1;
  return{months,neutral:Math.round(neutral),bull:Math.round(neutral*(1+Math.max(.03,Math.abs(drift)*.5))),bear:Math.round(neutral*(1-Math.max(.05,Math.abs(drift)*.75))),lower80:Math.round(Math.max(0,neutral-band)),upper80:Math.round(neutral+band)};
 });
 const changes=clean.slice(1).map((x,i)=>x[1]/clean[i][1]-1),downside=changes.filter(x=>x<0).length/changes.length,recent=mean(changes.slice(-3));
 let score=25+downside*35+(recent<0?20:0)+Math.min(15,rmse/last[1]*100);
 if((options.interestRate??0)>=2)score+=5;if((options.populationChange??0)<0)score+=10;
 score=Math.max(0,Math.min(100,Math.round(score)));
 const confidence=selected.folds>=6&&rmse/last[1]<.08?"高":selected.folds>=4&&rmse/last[1]<.15?"中":"低";
 const factor=(label:string,value:string,impact:Factor["impact"],note:string):Factor=>({label,value,impact,note});
 const factors:Factor[]=[
  factor("直近3年地価",`${(recent*100).toFixed(1)}%/年`,recent>0?"up":recent<0?"down":"neutral","公示地価の実測変化"),
  options.stationDistanceM==null?factor("駅距離","未取得","missing","寄与計算から除外"):factor("駅距離",`${options.stationDistanceM}m`,options.stationDistanceM<=800?"up":"down","参考属性・モデル未学習"),
  options.buildingAge==null?factor("築年数","未取得","missing","土地指標には不使用"):factor("築年数",`${options.buildingAge}年`,options.buildingAge<=15?"up":"down","売却価格モデル未接続"),
  options.interestRate==null?factor("住宅ローン金利","未取得","missing","金利寄与は未計算"):factor("参照金利",`${options.interestRate}%`,options.interestRate>=2?"down":"neutral","無担保コール等とは別指標"),
  options.transactionCount==null?factor("地域取引件数","未取得","missing","取引価格API未取得"):factor("地域取引件数",`${options.transactionCount}件`,"neutral","流動性の参考"),
  options.populationChange==null?factor("人口・世帯数","未取得","missing","人口寄与は未計算"):factor("人口変化",`${options.populationChange}%`,options.populationChange<0?"down":"up","公的人口データ")
 ];
 return{status:"validated",kind:"公示地価",selectedModel:selected.model,metrics,points,riskScore:score,confidence,factors,limitations:["予測対象は標準地の公示地価で、個別物件の売却価格ではありません","年次データのため6か月予測は年次傾向の補間です","予測区間は時系列バックテスト残差から算出した参考80%区間です","未取得の取引価格・人口・住宅ローン金利はモデルへ入力していません"],historyCount:clean.length};
}

export type BaselineForecast={method:"直近5年CAGR基準";neutral:number;bull:number;bear:number;annualRate:number;validated:false};
export function baselineForecast(history:PriceHistory):BaselineForecast|null{
 const usable=history.filter(([,value])=>value>0).slice(-6);if(usable.length<3)return null;
 const[startYear,start]=usable[0],[endYear,end]=usable.at(-1)!,years=endYear-startYear;if(years<=0)return null;
 const raw=Math.pow(end/start,1/years)-1,rate=Math.max(-.1,Math.min(.1,raw));
 return{method:"直近5年CAGR基準",neutral:Math.round(end*(1+rate)),bull:Math.round(end*(1+Math.min(.15,rate+.03))),bear:Math.round(end*(1+Math.max(-.2,rate-.05))),annualRate:rate*100,validated:false};
}
