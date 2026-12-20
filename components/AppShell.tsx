"use client";
import {ReactNode,useEffect,useState} from "react";
import BrandLogo from "./BrandLogo";

const items=[
 ["ダッシュボード","#dashboard",true],["不動産市場分析","#market",true],["区分・一棟検索／融資比較","#focus-finance",true],["地域・地価検索","#search",true],["不動産取引価格","#transactions",true],["地価マップ","#search",true],["地域比較","#search",true],["物件管理・一括査定","#portfolio",true],["仕入れワークベンチ","#workbench",true],["物件査定","#workbench",true],["収益シミュレーション","#calculator",true],["不動産投資シミュレーション","#investment-simulator",true],["価格下落予測","#forecast",true],["物件資料取り込み","#documents",true],["販売図面作成","#documents",true],["顧客向け提案書","#documents",true],["資金・ローン計画","#focus-finance",true],["複数物件比較","#portfolio",true],["帳票管理","#documents",true],["業務改善KPI","#kpi",true],["データ更新状況","#sources",true],["設定","",false]
] as const;

export default function AppShell({children}:{children:ReactNode}){
 const [collapsed,setCollapsed]=useState(false),[mobile,setMobile]=useState(false),[theme,setTheme]=useState<"light"|"dark">("light"),[query,setQuery]=useState("");
 useEffect(()=>{const saved=localStorage.getItem("rea-theme")==="dark"?"dark":"light";setTheme(saved);document.documentElement.dataset.theme=saved},[]);
 const changeTheme=()=>{const next=theme==="light"?"dark":"light";setTheme(next);localStorage.setItem("rea-theme",next);document.documentElement.dataset.theme=next};
 return <div className={`appShell ${collapsed?"isCollapsed":""}`}>
  <aside className={`sidebar ${mobile?"mobileOpen":""}`} aria-label="サイドバー"><div className="sideBrand"><BrandLogo compact={collapsed}/><button aria-label="サイドバーを折りたたむ" onClick={()=>setCollapsed(!collapsed)}>{collapsed?"›":"‹"}</button></div><nav aria-label="メインナビゲーション">{items.filter(x=>!query||x[0].includes(query)).map(([label,href,ready],i)=>ready?<a key={`${label}-${i}`} href={href} onClick={()=>setMobile(false)}><span className="navGlyph" aria-hidden="true">{String(i+1).padStart(2,"0")}</span><span>{label}</span></a>:<span className="navDisabled" key={label}><span className="navGlyph">{String(i+1).padStart(2,"0")}</span><span>{label}</span><small>開発中</small></span>)}</nav><div className="sideFoot"><span>PUBLIC DATA EDITION</span><small>公開情報のみ・月額基盤費 0円</small></div></aside>
  {mobile&&<button className="sidebarScrim" aria-label="メニューを閉じる" onClick={()=>setMobile(false)}/>}<div className="appFrame"><header className="topbar"><button className="mobileMenu" aria-label="メニューを開く" onClick={()=>setMobile(true)}>☰</button><div><strong>不動産市場分析・仕入れ業務支援システム</strong><small>Real Estate Intelligence &amp; Acquisition Platform</small></div><label className="globalSearch"><span>検索</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="メニューを検索"/></label><button className="themeToggle" onClick={changeTheme} aria-label={theme==="light"?"ダークモードに切り替え":"ライトモードに切り替え"}>{theme==="light"?"DARK":"LIGHT"}</button><span className="envBadge">公開デモ</span></header><main className="appContent"><p className="dataCredit">公開デモ専用。実在顧客・非公開物件・非公開融資条件の入力やアップロードは行わないでください。</p>{children}</main></div>
 </div>
}
