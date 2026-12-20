import DealCalculator from "@/components/DealCalculator";
import MarketIndicators from "@/components/MarketIndicators";
import RegionSearch from "@/components/RegionSearch";
import AcquisitionWorkbench from "@/components/AcquisitionWorkbench";
import KpiPanel from "@/components/KpiPanel";
import DocumentWorkspace from "@/components/DocumentWorkspace";
import AppShell from "@/components/AppShell";
import TransactionMarket from "@/components/TransactionMarket";
import PriceRiskAnalysis from "@/components/PriceRiskAnalysis";
import PortfolioWorkspace from "@/components/PortfolioWorkspace";
import InvestmentSimulator from "@/components/InvestmentSimulator";
import FocusPropertyFinance from "@/components/FocusPropertyFinance";

export default function Home(){return <AppShell><main>
 <div id="top" className="shell"><section id="dashboard" className="hero"><div><span className="eyebrow">ACQUISITION INTELLIGENCE</span><h1>仕入れ判断を、<br/><em>数字と根拠</em>で速くする。</h1><p>公的データと収益シミュレーションを一つの画面に。取得できない情報は推測せず、未取得と明示します。</p><div className="heroActions"><a className="primary" href="#workbench">仕入れ分析を開始</a><a className="secondary" href="#search">地域市場を調べる</a></div></div><aside className="heroCard"><span>MARKET DATA COVERAGE</span><strong>3 / 5</strong><small>主要データ機能が利用可能</small><ul><li><i/>地価公示 25,565地点 <b className="ready">実データ</b></li><li><i/>日銀金利・CPI <b className="ready">実データ</b></li><li><i className="wait"/>取引・成約価格 <b>API待ち</b></li><li><i/>収益計算エンジン <b className="ready">利用可能</b></li></ul></aside></section>
 <div id="market"><MarketIndicators/></div><div className="principles"><div><strong>47</strong><span>都道府県対応</span></div><div><strong>25,565</strong><span>公示地価地点</span></div><div><strong>0円</strong><span>月額基盤費</span></div><div><strong>明示</strong><span>出典・取得日・欠損</span></div></div>
 <AcquisitionWorkbench/><FocusPropertyFinance/><RegionSearch/><TransactionMarket/><PriceRiskAnalysis/><DealCalculator/><InvestmentSimulator/><PortfolioWorkspace/><DocumentWorkspace/><KpiPanel/>
 <section id="sources"><div className="sectionTitle"><div><span className="eyebrow">DATA GOVERNANCE</span><h2>データ出典と制約</h2></div></div><div className="sourceCards"><article><b>国土交通省 国土数値情報</b><p>2026年地価公示25,565地点。過去価格、用途地域、建ぺい率、容積率、最寄り駅を収録。</p><span>CC BY 4.0・加工表示</span></article><article><b>日本銀行・総務省統計局</b><p>無担保コール翌日物と消費者物価指数。取得日と実測値を静的JSONに記録。日銀統計の商用転載・複製は事前相談が必要です。</p><span>接続済み・条件明示</span></article><article><b>不動産情報ライブラリ</b><p>取引・成約価格、都市計画、防災等。APIクライアント実装済み。キー設定後にサーバー側取得。</p><span>APIキー待ち</span></article></div><div className="credit">地価公示は標準地の指標であり、個別物件の査定額・取引価格ではありません。出典：国土交通省「国土数値情報 地価公示データ」を加工して作成（CC BY 4.0）。日銀統計は出所を明記し、商用転載・複製には事前相談が必要です。</div></section>
 </div><footer><strong>Real Estate AI Analyzer</strong><span>参考情報であり、最終的な仕入れ判断・承認は担当者が行ってください。</span></footer>
 </main></AppShell>}
