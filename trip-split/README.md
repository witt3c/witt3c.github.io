# 同行帳｜Witt3C 好友出遊分帳

開啟 docs/index.html 即可單機試用，手機建議使用下方的網站方式。單機資料保存在目前瀏覽器，清除網站資料會移除帳本。多人模式會建立獨立帳本，請先完成設定再登記正式行程。

## GitHub Pages 與多人同步

1. 在你管理的 Supabase 專案開啟 SQL Editor，執行 schema.sql 全文。此檔建立獨立的 trip_private 資料結構與 public.trip_book 函式。確認專案的 Data API 已啟用且包含 public schema。
2. 在 docs/config.js 填入該專案的 Project URL 以及 Publishable key（sb_publishable_ 開頭；也支援舊版 anon 公開金鑰）。請勿填入 secret 或 service_role 金鑰。
3. 在 GitHub 建立 trip-split 儲存庫，把解壓縮後的 docs 目錄、schema.sql、README.md 放在 main 分支根目錄。確認儲存庫內的路徑為 docs/index.html。
4. 在 Settings → Pages → Build and deployment 選 Deploy from a branch，分支選 main，資料夾選 /docs，儲存。開啟 Pages 顯示的網址。
5. 確認右上角顯示「多人共用帳本」，建立旅程，按「複製邀請連結」貼到 LINE。朋友用該連結打開後，在「同行成員」輸入暱稱加入。持有邀請連結的人皆能查看與編輯這趟旅程，請只分享給同行者。
6. 先請同行者加入，或手動登記同行成員。每筆記錄可選一位代墊者與一至多位分攤者；之後加入的人不會自動分攤舊帳，可在「代墊明細」編輯該筆名單。已由別人代加的成員可以直接在記帳時選擇自己的名字。
7. 在「結算分帳」查看每人代墊、分攤、應收付及建議轉帳。這些是結算建議，實際轉帳請由成員自行完成。

每筆平均分攤至整數元。餘數依分攤名單順序分給代墊人以外的成員，每人最多多分 1 元。網頁開啟時約每五秒更新，寫入時檢查版本；同時新增不同筆費用會合併，同一筆的編輯衝突則提示重開。

GitHub Pages 設定：https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
Supabase 公開金鑰：https://supabase.com/docs/guides/api/api-keys

## 免資料庫的 LINE 連結合併模式

部署在網站且未設定 Supabase 時，建立旅程後按「複製帳本連結」。好友點開連結即可加入、記帳，再把自己的新連結貼回群組。每個人應依序點開所有人回傳的連結來合併，也可以由一人收齊後分享最新版。不同筆支出會合併，重複開啟相同連結不重複計費。同一筆被多人編輯時採用裝置時間較晚的版本。連結內含當時的暱稱及帳目，請僅貼到同行群組。此模式不會自動推送更新，較長行程建議啟用雲端模式。
