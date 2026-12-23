你是三AI團隊的 Codex，負責 v2 美術整合。使用者嫌 v1 SVG 角色跟梗圖差太多。
Muse 已用生圖模型做 16 張梗圖風重繪圖（經典構圖：女人罵貓、火場喝茶狗、熊貓頭驚嚇、嗎嘍側眼、
牛馬打工人、哭蛙、躺平熊、狂奔兔、金幣豬、熬夜貓頭鷹、得意狐、凍僵企鵝、問號鴨、倉鼠漢堡、慢龜、幽靈），
放在 assets/<scene>.webp（486x486，16 張，scene id 與 v1 相同）。工作目錄是你的 worktree，已有 assets/。

【交件：改 index.html 與 deploy.mjs，不要 commit】
1. scene(name) 改回傳 <img class="actor" src="assets/<name>.webp" alt="">，未知 scene 用 cat_table；
   原 SVG 場景函數改名保留作 onerror 備案（img 載入失敗時換成 SVG，不要破圖）。
2. CSS：.art img 寬 100%、高同原 svg（min(26dvh,233px)，hero 29dvh）、object-fit:cover、object-position:center 30%
   （臉多在上半，裁切不要切到臉）；答對 .win .actor 跳動動畫對 img 一樣生效；卡片加粗黑邊梗圖感。
3. 預載：頁面載入後 idle 時預載全部 16 張（new Image），避免出題時閃白；不要阻塞開始畫面。
4. deploy.mjs：讀 assets/*.webp 以 base64 內嵌 Worker，/assets/<name>.webp 路由回 image/webp
   + cache-control public,max-age=86400,immutable；未知路徑 404。index/phrases 路由不變。
5. 不改玩法/計分/題庫契約。完成後：JS 語法檢查、驗證 16 個 scene id 都有對應檔案、
   用 node 模擬 worker fetch（抽 deploy 產生的 workerCode 或等效邏輯）驗證 / 與 /assets/cat_table.webp 回 200 且 content-type 正確。
   回報檔案大小與檢查結果。
