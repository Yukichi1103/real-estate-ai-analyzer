import { invoke, isTauri } from "@tauri-apps/api/core";
import type { SavedListing, ManagementCompany } from "@/components/SalesLedger";
import type { RentalObservation } from "./rent-market";
import type { LandDataset } from "./sales-market";

export { isTauri };
export type StoredRent = { loaded:string; records:RentalObservation[] };
type PackedListing = Omit<SavedListing,"file"> & {fileName:string;fileType:string;fileBytes:string};
type DemoWorkspace = {version:1;scope:"synthetic-demo";listings:PackedListing[];managers:ManagementCompany[];rent:StoredRent|null};

function encode(bytes:Uint8Array) {
  let buffer="";
  for(let offset=0;offset<bytes.length;offset+=16384) buffer+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
  return btoa(buffer);
}

export async function packDemo(listings:SavedListing[],managers:ManagementCompany[],rent:StoredRent|null) {
  const packed=await Promise.all(listings.map(async ({file,...listing})=>({...listing,
    fileName:file.name,fileType:file.type,fileBytes:encode(new Uint8Array(await file.arrayBuffer())),
  })));
  const value:DemoWorkspace={version:1,scope:"synthetic-demo",listings:packed,managers,rent};
  return JSON.stringify(value);
}

export function unpackDemo(raw:string) {
  const workspace=JSON.parse(raw) as DemoWorkspace;
  const listings:SavedListing[]=workspace.listings.map(({fileName,fileType,fileBytes,...listing})=>({
    ...listing,file:new File([Uint8Array.from(atob(fileBytes),(ch)=>ch.charCodeAt(0))],fileName,{type:fileType}),
  }));
  return { listings, managers:workspace.managers, rent:workspace.rent };
}

export const loadDemo=()=>invoke<string|null>("load_demo_workspace");
export const saveDemo=(raw:string)=>invoke<void>("save_demo_workspace",{raw});
export const restoreDemo=(raw:string)=>invoke<string>("restore_demo_workspace",{raw});
export const deleteDemo=()=>invoke<void>("delete_demo_workspace");
export const saveDesktopFile=(kind:"backup"|"pdf"|"xlsx",bytes:Uint8Array)=>invoke<boolean>("save_desktop_file",{kind,encoded:encode(bytes)});
export const printDesktopPage=()=>invoke<void>("print_desktop_page");
export async function readDesktopLand(kind:string,refresh=false) {
  const raw=await invoke<string|null>(refresh?"refresh_cached_land":"read_cached_land",{kind});
  return raw ? JSON.parse(raw) as LandDataset : null;
}
