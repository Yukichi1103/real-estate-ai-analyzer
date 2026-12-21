import { median, type RentalObservation, type RentalTarget } from "./rent-market";
import { normalizeLocation } from "./location";
import { prefectures } from "./prefectures";
import type { LandPoint } from "@/components/RegionSearch";

export type Coordinates = { lat: number; lon: number };
export type NearbyTarget = RentalTarget & { coordinates?: Coordinates };
export type LandDataset = { dataset:string; asOf:string; fetchedAt:string; attributionUrl:string; license?:string; points:LandPoint[] };
export type RentFilters = { radius:number; walk:number; sqm:number; age:number; sameStation:boolean; sameLayout:boolean; sameStructure:boolean; relax:boolean };

const simple = (s:string) => s.normalize("NFKC").replace(/\s+/g,"").toLowerCase();
export function areaFromAddress(address: string) {
  const s = simple(address).replace(/^〒?\d{3}-\d{4}/,"");
  const pref = prefectures.find((name) => s.startsWith(name)) ?? "";
  const part = s.slice(pref.length).match(/^([^\d-]*?市[^\d-]*?区|[^\d-]*?[市区町村])/u)?.[0];
  return part ?? "";
}
export function distanceKm(a:Coordinates, b:Coordinates) {
  const r=Math.PI/180, dy=(b.lat-a.lat)*r, dx=(b.lon-a.lon)*r;
  const h=Math.sin(dy/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dx/2)**2;
  return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)));
}
const plan = (s:string) => simple(s).match(/^([1-9])(?:s)?(r|k|dk|ldk)$/)?.[1];
export function searchNearbyRents(records:RentalObservation[], t:NearbyTarget, f:RentFilters, start:string,end:string, older=false) {
  const normalizedArea=normalizeLocation(t.area);
  const years=t.age+(older?35:0);
  const pool=records.filter((r)=>r.month>=start && r.month<=end);
  if ((!normalizedArea && !t.coordinates) || !(t.sqm>0) || t.walk<0 || t.age<0 ||
      (f.sameLayout && !t.layout) || (f.sameStation && !t.station) || (f.sameStructure && !t.structure))
    return {rows:[], level:0, radius:f.radius, walk:f.walk, sqm:f.sqm, age:f.age, sameStation:f.sameStation,sameLayout:f.sameLayout,sameStructure:f.sameStructure};
  for (const level of f.relax ? [0,1,2] : [0]) {
    const radius=f.radius+[0,1,2][level], walk=f.walk+[0,2,4][level], sqm=f.sqm+[0,10,20][level], age=f.age+[0,3,5][level];
    const sameStation=f.sameStation && level<2, sameLayout=f.sameLayout, sameStructure=f.sameStructure && level<1;
    const rows=pool.filter((r)=>{
      const nearby=normalizedArea && normalizedArea===normalizeLocation(r.area) ||
        (t.coordinates && r.lat!=null && r.lon!=null && distanceKm(t.coordinates,{lat:r.lat,lon:r.lon})<=radius);
      const layout= simple(t.layout)===simple(r.layout) || (plan(t.layout) && plan(t.layout)===plan(r.layout));
      return nearby && Math.abs(r.walk-t.walk)<=walk && Math.abs(r.sqm-t.sqm)<=t.sqm*sqm/100 && Math.abs(r.age-years)<=age &&
        (!sameLayout || layout) && (!sameStation || simple(r.station)===simple(t.station)) &&
        (!sameStructure || simple(r.structure)===simple(t.structure));
    });
    if (rows.length>=3 || !f.relax || level===2) {
      const rank=(r:RentalObservation)=>Number(simple(r.structure)===simple(t.structure))+Number(simple(r.station)===simple(t.station));
      rows.sort((a,b)=>rank(b)-rank(a) || b.month.localeCompare(a.month));
      return {rows,level,radius,walk,sqm,age,sameStation,sameLayout,sameStructure};
    }
  }
  throw new Error("比較条件を確定できません。");
}
export function summarizeRent(rows:RentalObservation[]) {
  if (!rows.length) return null;
  const rents=rows.map(r=>r.rent);
  return { average:rents.reduce((s,n)=>s+n,0)/rents.length, median:median(rents)!,
    min:Math.min(...rents),max:Math.max(...rents),perSqm:rows.reduce((s,r)=>s+r.rent/r.sqm,0)/rows.length,
    from:rows.map(r=>r.month).sort()[0],to:rows.map(r=>r.month).sort().at(-1)!, sources:[...new Set(rows.map(r=>r.source))].join("、") };
}
export function nearbyLand(data:LandDataset, address:string, radius:number, coordinates?:Coordinates) {
  const query = normalizeLocation(address).replace(/^〒?\d{3}-\d{4}/,"");
  const pref=prefectures.find((p)=>simple(address).includes(simple(p)));
  const area=areaFromAddress(address);
  if (coordinates) return data.points.flatMap((p)=>{
    const km=distanceKm(coordinates,p);
    return Number.isFinite(km) && km<=radius ? [{point:p,km}] : [];
  }).sort((a,b)=>a.km-b.km);
  if (!query) return [];
  const municipality=data.points.filter((p)=>(!pref || p.prefecture===pref) &&
    (!area || normalizeLocation(areaFromAddress(p.address) || p.city)===normalizeLocation(area)));
  const exact=municipality.filter((p)=>{
    const landmark=normalizeLocation(p.address.replace(p.prefecture,"")).split(/\d/)[0];
    return landmark.length>=3 && query.includes(landmark);
  });
  const matched=exact.length ? exact : area ? municipality : [];
  if (!pref && new Set(matched.map(p=>p.prefecture)).size > 1) return [];
  return matched
    .map(point=>({point,km:null}));
}
export function landChange(history:readonly (readonly [number,number])[], years:number) {
  const last=history.at(-1);
  const old=last && history.find(([year])=>year===last[0]-years);
  return last && old && old[1]>0 ? (last[1]/old[1]-1)*100 : null;
}
