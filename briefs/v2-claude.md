你是三AI團隊的 Claude，負責 v2 題目與新梗圖的對位審查。先讀 phrases.js（129 題）。
v2 場景圖已換成經典梗圖構圖重繪，16 種 scene 的畫面是：
cat_table=女人指著白貓大罵、白貓在餐桌前一臉無辜不屑（女人罵貓梗）
dog_fire=柴犬戴帽在火場中淡定喝咖啡（this is fine）
panda_shock=熊貓頭大特寫、雙手捧臉驚嚇尖叫（熊貓頭表情包）
monkey_think=嗎嘍側臉斜眼、心虛尷尬（嗎嘍梗）
cow_worker=長牛角戴鼻環的打工人、黑眼圈趴在文件堆前（牛馬）
frog_cry=綠蛙大特寫流淚、委屈哭臉（悲傷蛙）
bear_lie=胖熊四腳朝天躺平在地板、眼神放空（躺平/鹹魚）
rabbit_run=白兔驚恐狂奔、速度線（快跑/逃命）
pig_money=粉豬趴在金幣紅包堆、眼睛變金幣（發財）
owl_night=貓頭鷹血絲眼深夜滑手機、旁邊咖啡（熬夜）
fox_smug=狐狸奸笑比手指、一臉計畫通（得意/狡猾）
penguin_cold=企鵝凍僵發抖、頭頂冰雪（冷死）
duck_confuse=黃鴨抱頭、蚊香眼、頭上問號（傻眼/困惑）
hamster_eat=倉鼠臉頰塞滿、抱大漢堡（吃貨）
turtle_slow=老龜拄拐杖、被蝸牛超車（慢）
ghost_float=白幽靈翻白眼飄過（路過/無言）

【交件：回傳內容，不要寫檔案】
逐題檢查現有 scene 是否貼合新圖的情緒/情境，只列「明顯應該換」的題目（上限 40 題），
回傳一個 ```json 區塊：[{"id":"...","from":"舊scene","to":"新scene","why":"一句話"}]
原則：換完後每種 scene 至少 4 題、不要把某種灌爆；情緒對了就不要為了換而換；
cat_table 適合被罵/無辜/不屑，dog_fire 適合假裝沒事/硬撐，panda_shock 適合震驚，
monkey_think 適合心虛/尷尬/裝傻，frog_cry 適合委屈難過，fox_smug 適合得意/計畫通。
區塊外最多三行，說明換了幾題、換完分佈概況。
