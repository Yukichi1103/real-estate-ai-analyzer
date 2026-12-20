"use client";
import { useEffect, useMemo, useState } from "react";
import { prefectures } from "@/lib/prefectures";
import FinancePlans from "./FinancePlans";
import CustomerInvestment from "./CustomerInvestment";
import PropertyOperationsEditor from "./PropertyOperationsEditor";
import { csvCell } from "@/lib/csv-export";
import {
  compareLoans,
  emptyFocusProperty,
  emptyLoanProduct,
  evaluateProperty,
  filterProperties,
  loanProductQuality,
  type CustomerProfile,
  type FocusProperty,
  type FocusType,
  type LoanProduct,
} from "@/lib/property-finance";
const yen = (v: number | null) =>
    v == null
      ? "未取得"
      : new Intl.NumberFormat("ja-JP", {
          style: "currency",
          currency: "JPY",
          maximumFractionDigits: 0,
        }).format(v),
  pct = (v: number | null) => (v == null ? "未取得" : `${v.toFixed(2)}%`),
  num = (v: string) => (v === "" ? null : Number(v));
const demo = (type: FocusType): FocusProperty =>
  type === "区分マンション"
    ? {
        ...emptyFocusProperty(type),
        id: `demo-${Date.now()}`,
        name: "匿名デモレジデンス（架空）",
        prefecture: "東京都",
        city: "サンプル区",
        station: "サンプル駅",
        walkMinutes: 7,
        askingPrice: 32000000,
        builtYear: 2016,
        area: 52,
        structure: "RC",
        monthlyRent: 145000,
        managementFee: 12000,
        repairReserve: 9000,
        occupancy: "賃貸中",
        ownerChange: true,
        source: "公開版・匿名架空デモ",
      }
    : {
        ...emptyFocusProperty(type),
        id: `demo-${Date.now()}`,
        name: "匿名デモアパート（架空）",
        prefecture: "神奈川県",
        city: "サンプル市",
        station: "サンプル駅",
        walkMinutes: 12,
        askingPrice: 68000000,
        builtYear: 2012,
        area: 240,
        landArea: 180,
        structure: "木造",
        units: 8,
        occupiedUnits: 7,
        annualCurrentRent: 5460000,
        annualOperatingCost: 1250000,
        landValue: 36000000,
        buildingValue: 18000000,
        source: "公開版・匿名架空デモ",
      };
export default function FocusPropertyFinance() {
  const [customerWorkspaceOpened, setCustomerWorkspaceOpened] = useState(false);
  const [type, setType] = useState<FocusType>("区分マンション"),
    [items, setItems] = useState<FocusProperty[]>([]),
    [products, setProducts] = useState<LoanProduct[]>([]),
    [selected, setSelected] = useState(""),
    [prefecture, setPrefecture] = useState(""),
    [keyword, setKeyword] = useState(""),
    [station, setStation] = useState(""),
    [maxPrice, setMaxPrice] = useState<number | null>(null),
    [minYield, setMinYield] = useState<number | null>(null),
    [years, setYears] = useState(35),
    [ltv, setLtv] = useState(80),
    [sort, setSort] = useState("月間収支"),
    [customer, setCustomer] = useState<CustomerProfile>({
      age: null,
      income: null,
      employmentYears: null,
      equity: null,
      existingDebt: null,
      annualDebtPayment: null,
    });
  const [incoming, setIncoming] = useState<FocusProperty | null>(null);
  useEffect(() => {
    const receive = (event: Event) => setIncoming((event as CustomEvent<FocusProperty>).detail);
    window.addEventListener("rea-focus-import", receive);
    return () => window.removeEventListener("rea-focus-import", receive);
  }, []);
  const duplicate = incoming?.address && incoming.name
    ? items.find((item) => item.type === incoming.type &&
        item.address.normalize("NFKC").trim() === incoming.address.normalize("NFKC").trim() &&
        item.name.normalize("NFKC").trim() === incoming.name.normalize("NFKC").trim())
    : undefined;
  const registerIncoming = () => {
    if (!incoming) return;
    setItems((old) => [...old, incoming]);
    setType(incoming.type);
    setPrefecture("");
    setKeyword("");
    setStation("");
    setMaxPrice(null);
    setMinYield(null);
    setSelected(incoming.id);
    setIncoming(null);
  };
  const visible = useMemo(
      () =>
        filterProperties(items, {
          type,
          prefecture,
          keyword,
          station,
          maxPrice,
          minYield,
        }),
      [items, type, prefecture, keyword, station, maxPrice, minYield],
    ),
    property = items.find((x) => x.id === selected && x.type === type) ?? visible[0];
  const comparisons = useMemo(
    () =>
      property
        ? compareLoans(property, products, customer, years, ltv).sort((a, b) =>
            sort === "自己資金"
              ? a.downPayment - b.downPayment
              : sort === "総返済額"
                ? a.totalPayment - b.totalPayment
                : (b.monthlyCashFlow ?? -Infinity) -
                  (a.monthlyCashFlow ?? -Infinity),
          )
        : [],
    [property, products, customer, years, ltv, sort],
  );
  const add = (sample = false) => {
      const p = sample ? demo(type) : emptyFocusProperty(type);
      setItems((x) => [...x, p]);
      setSelected(p.id);
    },
    update = (patch: Partial<FocusProperty>) =>
      property &&
      setItems((x) =>
        x.map((p) => (p.id === property.id ? { ...p, ...patch } : p)),
      ),
    updateLoan = (id: string, patch: Partial<LoanProduct>) =>
      setProducts((x) => x.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const save = () =>
      sessionStorage.setItem(
        "rea-focus-workspace",
        JSON.stringify({ items, products }),
      ),
    load = () => {
      try {
        const x = JSON.parse(
          sessionStorage.getItem("rea-focus-workspace") || "{}",
        );
        setItems(x.items || []);
        setProducts(x.products || []);
      } catch {}
    };
  const csv = () => {
    const rows = [
        "物件,金融機関,商品,判定,借入額,頭金,金利,月返済,総返済,総利息,月間収支,DSCR,5年残高,10年残高,20年残高",
        ...comparisons.map((x) =>
          [
            property?.name,
            x.product.institution,
            x.product.productName,
            x.eligibility,
            x.borrowAmount,
            x.downPayment,
            x.product.appliedRate ?? "未取得",
            x.monthlyPayment,
            x.totalPayment,
            x.totalInterest,
            x.monthlyCashFlow ?? "未取得",
            x.dscr ?? "未取得",
            x.balance5,
            x.balance10,
            x.balance20,
          ].map(csvCell).join(","),
        ),
      ],
      url = URL.createObjectURL(
        new Blob(["\uFEFF" + rows.join("\n")], {
          type: "text/csv;charset=utf-8",
        }),
      ),
      a = document.createElement("a");
    a.href = url;
    a.download = "融資比較.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  };
  return (
    <section id="focus-finance">
      <div className="sectionTitle">
        <div>
          <span className="eyebrow">CONDOMINIUM &amp; APARTMENT DESK</span>
          <h2>区分マンション・一棟アパート検索／融資比較</h2>
          <p>
            許諾済み・手入力データだけを端末内で検索します。売出・成約・査定・推定価格を混同しません。
          </p>
        </div>
        <span className="tag">重点開発</span>
      </div>
      <div className="focusPanel">
        <details onToggle={(event) => { if (event.currentTarget.open) setCustomerWorkspaceOpened(true); }}><summary>顧客別総合投資シミュレーター</summary>
          {customerWorkspaceOpened && <CustomerInvestment properties={items} products={products} />}
        </details>
        {property && <>
          <PropertyOperationsEditor key={`operations-${property.id}`} property={property} update={update} />
          <FinancePlans key={`financing-${property.id}`} property={property} products={products} />
        </>}
        {incoming && <div className="focusEmpty" role="status">
          <p>{incoming.name || incoming.address} · {incoming.type}</p>
          {duplicate && <p>同名・同住所の登録候補があります。別の住戸か確認してください。</p>}
          <button onClick={registerIncoming}>{duplicate ? "別物件として登録" : "検索一覧へ登録"}</button>
          <button onClick={() => setIncoming(null)}>キャンセル</button>
        </div>}
        <div className="focusTabs">
          <button
            className={type === "区分マンション" ? "active" : ""}
            onClick={() => setType("区分マンション")}
          >
            区分マンション
          </button>
          <button
            className={type === "一棟アパート" ? "active" : ""}
            onClick={() => setType("一棟アパート")}
          >
            一棟アパート
          </button>
          <button onClick={() => add()}>手動登録</button>
          <button onClick={() => add(true)}>匿名架空デモ</button>
          <button onClick={save}>一時保存</button>
          <button onClick={load}>読込</button>
        </div>
        <div className="focusFilters">
          <select
            aria-label="都道府県"
            value={prefecture}
            onChange={(e) => setPrefecture(e.target.value)}
          >
            <option value="">全国47都道府県</option>
            {prefectures.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <input
            aria-label="市区町村・住所・物件名"
            placeholder="市区町村・住所・物件名"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          <input
            aria-label="路線・駅名"
            placeholder="路線・駅名"
            value={station}
            onChange={(e) => setStation(e.target.value)}
          />
          <input
            aria-label="販売価格上限"
            type="number"
            placeholder="販売価格上限"
            value={maxPrice ?? ""}
            onChange={(e) => setMaxPrice(num(e.target.value))}
          />
          <input
            aria-label="表面利回り下限"
            type="number"
            placeholder="表面利回り下限%"
            value={minYield ?? ""}
            onChange={(e) => setMinYield(num(e.target.value))}
          />
        </div>
        <p className="focusCount">
          {visible.length}件表示／{items.filter((x) => x.type === type).length}
          件登録　周辺成約価格・賃料相場・下落リスク：未接続時は未取得
        </p>
        <div className="focusGrid">
          <div className="focusList">
            {visible.length ? (
              visible.map((p) => {
                const a = evaluateProperty(p);
                return (
                  <button
                    key={p.id}
                    className={property?.id === p.id ? "selected" : ""}
                    onClick={() => setSelected(p.id)}
                  >
                    <b>{p.name || "物件名未確認"}</b>
                    <span>
                      {p.prefecture}
                      {p.city}・{p.station || "駅未確認"}
                    </span>
                    <strong>{yen(p.askingPrice)}</strong>
                    <small>
                      表面 {pct(a.grossYield)}／実質 {pct(a.netYield)}／㎡{" "}
                      {yen(a.pricePerSqm)}
                    </small>
                    <em>{p.source}</em>
                  </button>
                );
              })
            ) : (
              <div className="focusEmpty">
                登録物件がありません。公開版では実在物件を入力しないでください。
              </div>
            )}
          </div>
          {property && (
            <div className="propertyEditor">
              <h3>{type}専用評価</h3>
              <div className="focusForm">
                <label>
                  物件名
                  <input
                    value={property.name}
                    onChange={(e) => update({ name: e.target.value })}
                  />
                </label>
                <label>
                  都道府県
                  <select
                    value={property.prefecture}
                    onChange={(e) => update({ prefecture: e.target.value })}
                  >
                    <option value="">未確認</option>
                    {prefectures.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  市区町村
                  <input
                    value={property.city}
                    onChange={(e) => update({ city: e.target.value })}
                  />
                </label>
                <label>
                  駅名
                  <input
                    value={property.station}
                    onChange={(e) => update({ station: e.target.value })}
                  />
                </label>
                <label>
                  駅徒歩
                  <input
                    type="number"
                    value={property.walkMinutes ?? ""}
                    onChange={(e) =>
                      update({ walkMinutes: num(e.target.value) })
                    }
                  />
                </label>
                <label>
                  売出価格
                  <input
                    type="number"
                    value={property.askingPrice ?? ""}
                    onChange={(e) =>
                      update({ askingPrice: num(e.target.value) })
                    }
                  />
                </label>
                <label>
                  成約価格
                  <input
                    type="number"
                    placeholder="未取得"
                    value={property.contractPrice ?? ""}
                    onChange={(e) =>
                      update({ contractPrice: num(e.target.value) })
                    }
                  />
                </label>
                <label>
                  面積㎡
                  <input
                    type="number"
                    value={property.area ?? ""}
                    onChange={(e) => update({ area: num(e.target.value) })}
                  />
                </label>
                {type === "区分マンション" ? (
                  <>
                    <label>
                      現況月額賃料
                      <input
                        type="number"
                        value={property.monthlyRent ?? ""}
                        onChange={(e) =>
                          update({ monthlyRent: num(e.target.value) })
                        }
                      />
                    </label>
                    <label>
                      管理費
                      <input
                        type="number"
                        value={property.managementFee ?? ""}
                        onChange={(e) =>
                          update({ managementFee: num(e.target.value) })
                        }
                      />
                    </label>
                    <label>
                      修繕積立金
                      <input
                        type="number"
                        value={property.repairReserve ?? ""}
                        onChange={(e) =>
                          update({ repairReserve: num(e.target.value) })
                        }
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <label>
                      総戸数
                      <input
                        type="number"
                        value={property.units ?? ""}
                        onChange={(e) => update({ units: num(e.target.value) })}
                      />
                    </label>
                    <label>
                      入居戸数
                      <input
                        type="number"
                        value={property.occupiedUnits ?? ""}
                        onChange={(e) =>
                          update({ occupiedUnits: num(e.target.value) })
                        }
                      />
                    </label>
                    <label>
                      現況年間賃料
                      <input
                        type="number"
                        value={property.annualCurrentRent ?? ""}
                        onChange={(e) =>
                          update({ annualCurrentRent: num(e.target.value) })
                        }
                      />
                    </label>
                    <label>
                      年間運営経費
                      <input
                        type="number"
                        value={property.annualOperatingCost ?? ""}
                        onChange={(e) =>
                          update({ annualOperatingCost: num(e.target.value) })
                        }
                      />
                    </label>
                    <label>
                      土地積算評価
                      <input
                        type="number"
                        value={property.landValue ?? ""}
                        onChange={(e) =>
                          update({ landValue: num(e.target.value) })
                        }
                      />
                    </label>
                    <label>
                      建物積算評価
                      <input
                        type="number"
                        value={property.buildingValue ?? ""}
                        onChange={(e) =>
                          update({ buildingValue: num(e.target.value) })
                        }
                      />
                    </label>
                  </>
                )}
              </div>
              {(() => {
                const a = evaluateProperty(property);
                return (
                  <div className="focusMetrics">
                    <div>
                      <span>表面利回り</span>
                      <b>{pct(a.grossYield)}</b>
                    </div>
                    <div>
                      <span>実質利回り</span>
                      <b>{pct(a.netYield)}</b>
                    </div>
                    <div>
                      <span>NOI</span>
                      <b>{yen(a.noi)}</b>
                    </div>
                    <div>
                      <span>入居率</span>
                      <b>{pct(a.occupancyRate)}</b>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
        <div className="loanDesk">
          <div className="loanDeskHead">
            <div>
              <h3>金融機関・ローン商品マスター</h3>
              <p>
                公式確認値または権限ある担当者の登録値のみ使用。空欄は未取得として計算しません。
              </p>
            </div>
            <button
              onClick={() => setProducts((x) => [...x, emptyLoanProduct()])}
            >
              ローン商品を追加
            </button>
          </div>
          {!products.length ? (
            <div className="focusEmpty">
              融資条件は未登録です。金融機関名・適用金利・出典・条件確認日を登録してください。
            </div>
          ) : (
            <div className="loanMaster">
              {products.map((p, i) => (
                <article key={p.id}>
                  <b>商品 {i + 1}</b>
                  <input
                    aria-label={`金融機関名 ${i + 1}`}
                    placeholder="金融機関名"
                    value={p.institution}
                    onChange={(e) =>
                      updateLoan(p.id, { institution: e.target.value })
                    }
                  />
                  <input
                    aria-label={`ローン商品名 ${i + 1}`}
                    placeholder="ローン商品名"
                    value={p.productName}
                    onChange={(e) =>
                      updateLoan(p.id, { productName: e.target.value })
                    }
                  />
                  <select
                    value={p.category}
                    onChange={(e) =>
                      updateLoan(p.id, {
                        category: e.target.value as LoanProduct["category"],
                      })
                    }
                  >
                    {[
                      "メガバンク",
                      "地方銀行",
                      "信用金庫",
                      "ネット銀行",
                      "ノンバンク",
                      "その他",
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <input
                    aria-label={`適用金利 ${i + 1}`}
                    type="number"
                    step="0.01"
                    placeholder="適用金利%"
                    value={p.appliedRate ?? ""}
                    onChange={(e) =>
                      updateLoan(p.id, { appliedRate: num(e.target.value) })
                    }
                  />
                  <input
                    aria-label={`融資比率 ${i + 1}`}
                    type="number"
                    placeholder="融資比率%"
                    value={p.ltv ?? ""}
                    onChange={(e) =>
                      updateLoan(p.id, { ltv: num(e.target.value) })
                    }
                  />
                  <input
                    type="number"
                    placeholder="最長年数"
                    value={p.maxYears ?? ""}
                    onChange={(e) =>
                      updateLoan(p.id, { maxYears: num(e.target.value) })
                    }
                  />
                  <input
                    placeholder="情報出典"
                    value={p.source}
                    onChange={(e) =>
                      updateLoan(p.id, { source: e.target.value })
                    }
                  />
                  <input
                    type="date"
                    aria-label={`条件確認日 ${i + 1}`}
                    value={p.confirmedAt ?? ""}
                    onChange={(e) =>
                      updateLoan(p.id, { confirmedAt: e.target.value || null })
                    }
                  />
                  <label>再確認期限<input type="date" value={p.reviewBy ?? ""}
                    onChange={(e) => updateLoan(p.id, { reviewBy: e.target.value || null })} /></label>
                  <label>借入時の下限年齢<input type="number" min="1" value={p.minAge ?? ""}
                    onChange={(e) => updateLoan(p.id, { minAge: num(e.target.value) })} /></label>
                  <label>完済時の上限年齢<input type="number" min="1" value={p.maxAgeAtMaturity ?? ""}
                    onChange={(e) => updateLoan(p.id, { maxAgeAtMaturity: num(e.target.value) })} /></label>
                  <fieldset><legend>対象物件種別</legend>{(["区分マンション", "一棟アパート"] as const).map((kind) =>
                    <label key={kind}><input type="checkbox" checked={p.propertyTypes.includes(kind)} onChange={(e) =>
                      updateLoan(p.id, { propertyTypes: e.target.checked ? [...p.propertyTypes, kind] : p.propertyTypes.filter((item) => item !== kind) })
                    } />{kind}</label>)}</fieldset>
                  <p role="status">{loanProductQuality(p) ?? "必須項目・期限を確認済み"}。商品条件の登録状態であり、融資審査結果は金融機関へ確認してください。</p>
                  <button
                    onClick={() =>
                      setProducts((x) => x.filter((y) => y.id !== p.id))
                    }
                  >
                    削除
                  </button>
                </article>
              ))}
            </div>
          )}
          <div className="customerMatch">
            <h3>顧客属性照合・比較条件</h3>
            <div>
              <label>
                年齢
                <input
                  type="number"
                  value={customer.age ?? ""}
                  onChange={(e) =>
                    setCustomer({ ...customer, age: num(e.target.value) })
                  }
                />
              </label>
              <label>
                年収
                <input
                  type="number"
                  value={customer.income ?? ""}
                  onChange={(e) =>
                    setCustomer({ ...customer, income: num(e.target.value) })
                  }
                />
              </label>
              <label>
                勤続年数
                <input
                  type="number"
                  value={customer.employmentYears ?? ""}
                  onChange={(e) =>
                    setCustomer({
                      ...customer,
                      employmentYears: num(e.target.value),
                    })
                  }
                />
              </label>
              <label>
                融資期間
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={years}
                  onChange={(e) =>
                    setYears(Math.min(50, Math.max(1, Number(e.target.value))))
                  }
                />
              </label>
              <label>
                既定融資比率
                <input
                  type="number"
                  value={ltv}
                  onChange={(e) => setLtv(Number(e.target.value))}
                />
              </label>
              <label>
                並び替え
                <select value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option>月間収支</option>
                  <option>自己資金</option>
                  <option>総返済額</option>
                </select>
              </label>
            </div>
          </div>
          {!!comparisons.length && (
            <>
              <div className="comparisonActions">
                <button onClick={csv}>CSV出力</button>
                <button onClick={() => window.print()}>印刷・PDF保存</button>
                <span>融資審査・承認確率を保証するものではありません。</span>
              </div>
              <div className="loanCompare">
                <header>
                  <span>金融機関／商品</span>
                  <span>照合</span>
                  <span>借入／自己資金</span>
                  <span>月返済／総利息</span>
                  <span>月間収支／DSCR</span>
                  <span>金利+1%／+2%</span>
                  <span>5年／10年／20年残高</span>
                </header>
                {comparisons.map((x) => (
                  <article key={x.product.id}>
                    <b>
                      {x.product.institution || "未確認"}
                      <small>{x.product.productName || "商品名未確認"}</small>
                    </b>
                    <span
                      className={
                        x.eligibility.includes("不一致")
                          ? "bad"
                          : x.eligibility === "登録条件に合致"
                            ? "good"
                            : "wait"
                      }
                    >
                      {x.eligibility}
                      <small>
                        {x.reasons.join("・") || "登録条件上の不一致なし"}
                      </small>
                    </span>
                    <span>
                      {yen(x.borrowAmount)}
                      <small>自己資金 {yen(x.downPayment)}</small>
                    </span>
                    <span>
                      {yen(x.monthlyPayment)}
                      <small>総利息 {yen(x.totalInterest)}</small>
                    </span>
                    <span>
                      {yen(x.monthlyCashFlow)}
                      <small>DSCR {x.dscr?.toFixed(2) ?? "未取得"}</small>
                    </span>
                    <span>
                      {yen(x.stress10)}
                      <small>+2% {yen(x.stress20)}</small>
                    </span>
                    <span>
                      {yen(x.balance5)}
                      <small>
                        {yen(x.balance10)}／{yen(x.balance20)}
                      </small>
                    </span>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <p className="dataCredit">
        同一マンション事例は名称・住所等で同一性を確認できる場合のみ優先対象とします。外部サイト・REINSの無断取得は行いません。公開版の入力とマスターはこのタブ内だけに保存され、外部送信されません。
      </p>
    </section>
  );
}
