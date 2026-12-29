# 定期存款 Prototype（Netlify private）

本地靜態 prototype，未部署、未公開、無帳號、無收費。定性：興趣項目。

## 本地預覽
```bash
cd ~/workspace/projects/deposit-site
python3 build_data.py   # 由 collector rates.csv 重建 data.json
python3 -m http.server 8000
# 開 http://localhost:8000（無邀請碼，存取控制由 Netlify private 設定）
node test.js            # maker-checker 已知案例
```
注意：直接開 index.html（file://）fetch data.json 會被瀏覽器擋，要用上面 server。

## 內容
- HKD/USD、3/6/12 個月、新/現有資金、金額過濾；只排名已核實資金類型，unspecified 只作參考唔入排名
- UI/UX 對齊 Space：無標題、奶油底深藍 hero、左篩選右結果、segmented controls、頭 5 名可展開、未核實參考摺疊、覆蓋/來源一覽、四段免責
- 到期把關：香港日期排除已到期推廣 + 警告
- 資料來源同免責寫入頁面
- 無邀請碼 gate；LT 喺 Netlify set private 控制存取（2026-12-28）

## 數據
2026-12-28：data.json 同 Space 快照對齊，354 行、22 間銀行（官方 238 行 + 聚合 116 行，去重 29 行）。
排名同 Space 一致：每間銀行只顯示一行最高適用級別。例如信銀國際 HKD 現有 3 個月有 3.43%（起存 HK$100,000，電話／分行）同 3.40%（起存 HK$10,000）兩個 tier，HK$100,000 只顯示 3.43%，HK$50,000 只顯示 3.40%，唔會同時出現；詳情會註明同行其他級別已收起。
每日更新：collector 跑完行 `python3 build_data.py` 再重新部署 data.json。

## 部署步驟（Cloudflare Pages + Access，免費，LT 批准先做）
1. LT 開 Cloudflare 帳號（免費，唔使信用卡）
2. Workers & Pages > Create > Pages > Upload assets，上傳呢個資料夾（index.html/app.js/styles.css/data.json）
3. 得到 `*.pages.dev` 子域名，唔使買域名
4. Zero Trust > Access > Applications > Add self-hosted，綁 pages.dev 域名
5. Policy：allow 指定 email 名單（試用者逐個加），登入用 one-time PIN
6. 驗證：未授權 email 開唔到、授權 email 入到、數據日期正確
7. 更新數據：重跑 build_data.py，重新 upload data.json（或之後接 Git 自動部署）

## 公開/擴大前待確認
- 銀行 side-work/利益衝突政策（興趣定性都要確認）
- 聚合來源條款是否容許轉載/擴大試用
- 2027-01-02 到期推廣重新核實 + CNCBI label 衝突
- 2026-12-28 修復：dark mode 排名行銀行名/利率深藍字壓深藍底睇唔到（.rankrow 顏色未被 dark 覆寫），已改淺色；grid 加 minmax(0,1fr) 防橫向溢出；條件原文改摺疊「條件原文」+ escape + wrap。
