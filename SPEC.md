# 梗圖猜字王：這句我看過 — SPEC v1

## 概念
經典中文梗圖台詞挖字猜字。畫面是原創重繪的梗圖風場景（禁止使用/描摹任何現成梗圖、名人臉、動漫影視角色、外部圖片），
台詞只用通用網路用語與短梗句。玩家用字牌把挖掉的字拼回來。

## 玩法（手機一屏，390x844 不捲動）
- 開始畫面：一句話教學 + 開始 60 秒挑戰 + 今日挑戰（日期種子，同一天所有人同組題序）+ 最高分
- 60 秒一局：上方時間條/分數/連擊/答對數；中間梗圖卡（原創 SVG 場景 + 台詞，挖空處顯示空格磚）；
  下方字牌區（正確字 + 干擾字洗牌，點字牌填入空格，點空格退回）
- 填滿自動判定：答對 -> 整句完整彈出、場景反應動畫、彩帶/浮字、音效、連擊+1、下一題；
  答錯 -> 震動搖晃、扣 3 秒、連擊歸零、錯字退回（不直接公布答案）
- 提示鈕：每局 3 次，顯示 hint 文字並扣 2 秒；跳過鈕：扣 5 秒換題
- 難度隨答對數上升：前段 level1（短句挖1-2字），中段 level2，後段 level3（長句/冷門梗）
- 結算：分數、答對數、最高連擊、稱號（梗圖小白->...->梗圖之王）、再來一局、
  分享（navigator.share 備案複製，含分數/稱號/挑戰連結 #seed=... 同組題）
- URL hash #seed=數字 可重現同組題序；localStorage 最高分與靜音
- 音效 WebAudio 合成（點字、答對琶音、答錯下行、連擊升調、倒數、結算號角），無外部音檔
- 繁體中文 UI，不用 emoji 當圖示（場景用 SVG），按鈕觸控 >=48px，prefers-reduced-motion 尊重

## 計分
每題基礎 100 + 剩餘時間獎勵（該題用時越短越高，上限 +100）+ 連擊獎勵（連擊*10，上限 +100），
level 加成：level1 x1 / level2 x1.5 / level3 x2（四捨五入）。

## 題庫契約 phrases.js
window.PHRASES = [ { id, text, blanks:[字元索引...], scene, level:1|2|3, cat, hint, note } ]
- text：完整台詞（繁體為主，通用梗可含簡體梗字如栓Q，但優先繁體寫法）
- blanks：要挖掉的字元 index 陣列（以 [...text] 字元計），1-4 個，不挖標點/空格
- scene：白名單 16 種原創場景之一：
  cat_table（貓拍桌） dog_fire（狗喝茶旁邊小火苗，原創畫法） panda_shock（熊貓頭傻眼，原創）
  monkey_think（嗎嘍沉思） cow_worker（牛馬打工） frog_cry（青蛙哭） bear_lie（熊躺平）
  rabbit_run（兔子狂奔） pig_money（豬抱錢） owl_night（貓頭鷹熬夜） fox_smug（狐狸得意）
  penguin_cold（企鵝發抖） duck_confuse（鴨子問號） hamster_eat（倉鼠狂吃） turtle_slow（烏龜慢）
  ghost_float（幽靈飄）
- cat：work/life/love/money/game/food/emotion/social 之一
- hint：一句提示（情境，不直接給答案字）
- note：一句梗的用法說明，答對後顯示
- 至少 100 題，level 分佈約 40/40/20，scene 與 cat 分散，id 唯一英文小寫底線
- 禁止：現成梗圖原句整段歌詞/台詞長引用、名人姓名梗、政治人物、辱罵歧視、性暗示過頭

## 檔案分工
- Claude（Opus）：phrases.js 題庫（回傳內容，Muse 落檔）
- Codex（Astra）：index.html 引擎+16 原創 SVG 場景（自包含，載入 phrases.js，載入失敗用內建至少 12 題備案）
- Antigravity（Neon）：tools/qa.mjs 題庫契約檢查+計分模擬、docs/source-policy.md 來源與版權政策
- Muse：整合、git flow、Cloudflare 部署、驗證

## 部署
Cloudflare Worker `meme-guess`，node deploy.mjs（index.html + phrases.js）
GitHub repo t1ina2003/261224_Meme_Guess_TW，git flow：main / develop / feature/*
