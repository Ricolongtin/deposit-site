# 自動 Update Pipeline（聽日駁埋）

狀態 2026-12-28：本地 pipeline 已整好同 dry-run 驗證，未部署、無憑證。
LT 嗰邊 Netlify private 站已能用（手動 deploy zip）。

## Pipeline 點行
```
collector 每日 ~09:44 HKT 跑完 rates.csv
  -> python3 update.py --deploy git|netlify   （建議排 ~10:15 HKT，collector 之後）
       1. build_data.py 由 rates.csv 重建 data.json.new
          （最新 collector 日 + 手動核實行，去重、官方優先）
       2. validate：行數 250–600、銀行 ≥18、行數跌幅 ≤20%、
          dataDate 唔舊過 3 日、幣別/期數/資金類型/利率範圍、
          每個幣別×期數×新/現有資金覆蓋；到期行只警告，
          排名時 read-time 到期把關照舊排除
       3. PASS 先 replace data.json（留 data.json.bak）；FAIL 保留舊檔、唔 deploy、exit 1
       4. deploy（下面 A 或 B）
  -> Netlify private 站自動更新，LT 唔使再手動拖 zip
```
注意計法差異：重建版 326 行 vs Space 快照 354 行（去重計法唔同，
2026-12-28 實測頭三名排名一致、銀行同為 22 間）。第一次自動
update 後頁面行數會由 354 變做重建計法，屬預期，唔係跌數據。

## 聽日 LT 一步（揀 A 或 B）

### A. GitHub push → Netlify 自動 deploy（建議）
LT 做一次，約 5 分鐘，之後全自動、唔使任何 token 俾布甸：
1. GitHub 開一個 **public** repo（例如 `deposit-site`）。注意：Netlify
   免費版 private repo 只俾 verified account member push 嘅 commit build，
   布甸 push 會被 blocked（2026-12-29 實測）；repo public、網站照喺
   Netlify set private，code 同公開利率數據無秘密
2. Netlify 現有 private 站：Site settings > Build & deploy >
   Continuous deployment > Link repository，揀嗰個 repo，
   branch `main`，publish directory `.`（netlify.toml 已寫好）
3. 話俾布甸 repo 地址；布甸將呢個資料夾 push 上去做首次 commit，
   之後每日 `update.py --deploy git` 自動 commit data.json 觸發 deploy
   （push 權限點俾聽日再傾：LT 自己 push 一次，或者加 deploy key）

### B. Netlify API zip deploy（唔用 GitHub）
1. LT 喺 Netlify 開 personal access token（User settings > Applications）
2. Token **經 secure vault** 俾布甸，唔好貼喺 chat、唔好入檔案；
   同時俾 site ID（Site settings > General > Site ID，呢個唔係秘密）
3. 之後每日 `update.py --deploy netlify`，token 由環境變數注入，
   script 唔儲存、唔寫 log

## 排程（駁通 deploy 之後先開，要 LT 批准）
- 每日 ~10:15 HKT（collector 09:44 之後、Space refresh 11:23 之前）
- 成功靜默；validation FAIL / deploy FAIL 先通知 LT，舊數據保留喺站上
- 2027-01-02 重新核實到期推廣 + CNCBI label 之後，先至好擴大試用

## 本地測試（2026-12-28 已跑）
- `python3 update.py --dry-run`：BUILD 326 行/22 間、VALIDATE PASS、
  警告 18 行已到期（把關排除）、data.json 無被取代
- 失敗路徑：模擬行數跌至 50，validate 正確 FAIL（保留舊檔）
- `node test.js` 16/16 PASS（現有 data.json）
