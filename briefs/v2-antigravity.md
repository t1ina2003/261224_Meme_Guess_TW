你是三AI團隊的 Antigravity，負責 v2 美術資產 QA。工作目錄是你的 worktree，已有 assets/（16 張 webp）。
背景：使用者嫌 v1 SVG 角色跟梗圖差太多，v2 換成生圖模型重繪的經典梗圖構圖（女人罵貓、火場喝茶狗、
熊貓頭、嗎嘍側眼、牛馬、哭蛙、躺平熊、狂奔兔、金幣豬、熬夜貓頭鷹、得意狐、凍僵企鵝、問號鴨、
倉鼠漢堡、慢龜、幽靈），scene id 不變。

【交件：直接寫檔案，不要 commit】
1. tools/qa-assets.mjs（Node 無外部套件）：檢查 16 個 scene id 都有 assets/<id>.webp、
   檔案是合法 WebP（RIFF/WEBP header）、尺寸（解析 VP8/VP8L/VP8X header 或用檔案大小+header 合理檢查，
   做不到精確尺寸就老實註明）、每張 <80KB、總量 <1MB、無多餘檔案；印出每張大小與總量，失敗 exit 1。
2. docs/v2-art.md（繁中）：16 張圖各自對應的經典梗圖構圖、辨識度評級（高/中）、
   與原圖的差異（重繪非原圖）、已知限制（生圖風格、裁切 object-position 建議）。
3. 實際執行 node tools/qa-assets.mjs 回報結果。
