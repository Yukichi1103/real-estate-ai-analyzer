import { expect, test } from "@playwright/test";

test("入力・印刷条件が変わると以前に生成した帳票を取り下げる",async({page})=>{
  await page.goto("./");
  const controls=page.locator(".salesPrintControls");
  const save=controls.getByText("生成したファイルを保存",{exact:true});
  await controls.getByRole("button",{name:"Excel出力",exact:true}).click();
  await expect(save).toBeVisible();
  await page.getByLabel("年収（円）",{exact:true}).fill("5000000");
  await expect(save).toHaveCount(0);
  await controls.getByRole("button",{name:"Excel出力",exact:true}).click();
  await expect(save).toBeVisible();
  await controls.getByLabel("用紙の向き").selectOption("landscape");
  await expect(save).toHaveCount(0);
});

test("壊れたPDFを明示し、その後も操作を続けられる",async({page})=>{
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("./");
  await page.getByText("販売図面から購入物件を追加",{exact:true}).click();
  await page.getByLabel("販売図面ファイル").setInputFiles({name:"broken.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.7\nbroken")});
  await expect(page.getByText(/読み取れませんでした。形式・容量/)).toBeVisible();
  await page.getByRole("button",{name:"この資料を除外"}).click();
  await page.getByLabel("年収（円）",{exact:true}).fill("0");
  await expect(page.getByText(/年間税負担 0円/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("地価取得失敗時も返済入力が使える",async({page})=>{
  await page.route("**/data/land-*.json",route=>route.abort("internetdisconnected"));
  await page.goto("./");
  await page.getByText("物件詳細・家賃の比較条件",{exact:true}).click();
  await page.getByLabel("所在地",{exact:true}).fill("東京都千代田区丸の内１丁目");
  await expect(page.getByText("地価公示を取得できませんでした。",{exact:true})).toBeVisible();
  await page.getByLabel("年収（円）",{exact:true}).fill("7000000");
  await expect(page.getByText(/給与所得控除 1,800,000円/)).toBeVisible();
});

test("年収6水準で所得控除・税額を独立した期待値と照合する",async({page})=>{
 await page.goto("./");
 await page.getByText("顧客の税務条件",{exact:true}).click();
 await page.getByLabel("年間社会保険料（円）",{exact:true}).fill("600000");
 const customer=page.locator("#step-1");
 const rows=[
   [3000000,980000,380000,19000,99000],
   [5000000,1440000,1920000,96000,253000],
   [7000000,1800000,3930000,358500,417000],
   [10000000,1950000,6830000,938500,702000],
   [15000000,1950000,11830000,2367900,1202000],
   [20000000,1950000,16830000,4017900,1702000],
 ];
 const money=(n:number)=>n.toLocaleString("ja-JP")+"円";
 for(const [salary,deduction,taxable,national,local] of rows){
   await customer.getByLabel("年収（円）",{exact:true}).fill(String(salary));
   await expect(customer.getByText("給与所得控除 "+money(deduction),{exact:false})).toBeVisible();
   await expect(customer.getByText("課税所得 "+money(taxable),{exact:false})).toBeVisible();
   await expect(customer.getByText("所得税 "+money(national),{exact:false})).toBeVisible();
   await expect(customer.getByText("住民税所得割 "+money(local),{exact:false})).toBeVisible();
 }
 await customer.getByLabel("控除対象扶養 19〜22歳",{exact:true}).fill("1");
 await expect(customer.getByText("扶養控除 630,000円",{exact:false})).toBeVisible();
 await customer.getByLabel("年間社会保険料（円）",{exact:true}).fill("");
 await customer.getByLabel("最初の購入時の年齢").fill("39");
 const noCare=await customer.getByText(/社会保険料 .*概算/).first().textContent();
 await customer.getByLabel("最初の購入時の年齢").fill("40");
 await expect(customer.getByText(/社会保険料 .*概算/).first()).not.toHaveText(noCare!);
});
