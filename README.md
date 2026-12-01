# 喵喵小小窩

像素貓咪的小遊戲合輯。不用登入、打開就能玩，進度存在自己的手機（瀏覽器）裡。

網址：https://jeanlike-catanddog.github.io/meow/

遊戲來自「[喵喵小窩](https://meow-nest.github.io/)」的單人遊戲，搬出來做成獨立版。

作者：jeanlike-catanddog

## 檔案

| 檔案 | 用途 |
|---|---|
| `index.html` | 遊戲大廳 |
| `shell.js` | 遊戲外殼：存檔（localStorage）、音效、提示訊息、房間 |
| `net.js` | 兩支手機直接連線 |
| `pixel.js` | 像素貓和小圖示 |
| `gameart.js` | 大廳遊戲卡片的小插圖 |
| `ime.js`、`zhuyin.txt` | 喵喵鍵盤（注音輸入） |
| `zoom.js` | 電腦、平板大螢幕時整個畫面放大 |
| `games/` | 遊戲 |
| `style.css` | 樣式 |
| `sw.js`、`manifest.webmanifest` | 可以安裝到手機桌面 |

加遊戲：把遊戲檔案放進 `games/`，在 `index.html` 的「遊戲放這裡」下面加一行 `<script>`。

## 遊戲

- 貓貓的一生
- 喵喵別亂碰
- 幫我選
- 喵喵打字（練習、一分鐘挑戰、跟朋友比賽）
- 兩個人一起玩：五子棋、西洋棋、暗棋、海戰、賓果、你畫我猜、撞球

## 兩個人一起玩（net.js）

一個人開房間拿到 5 個字的房間碼，另一個人輸入就能連上。兩支手機直接連（WebRTC），不經過伺服器；只有配對時用 PeerJS 的免費公用牽線伺服器（0.peerjs.com）。雙人遊戲的存檔以開房間的人為準。本機測試：`node tools/sigserver.js`（假的牽線伺服器）＋ `python3 -m http.server 8765`。

## 訪客統計

用 GoatCounter 做匿名統計（不用 cookie），後台：https://meownest.goatcounter.com/ （要登入）。在 localhost 測試時不會計算。

## 授權與來源

- 字型「俐方體11號」（Cubic 11），SIL Open Font License 1.1，見 `fonts/Cubic_11-OFL.txt`。來源：https://github.com/ACh-K/Cubic-11
- `fonts/cubic_fix.woff`：「畫」這個字改用 Noto Sans CJK TC（SIL Open Font License 1.1）的字形。
- 注音輸入詞庫 `zhuyin.txt`：改編自酷音 [libchewing-data](https://github.com/chewing/libchewing-data)，LGPL-2.1-or-later（見 `zhuyin-LICENSE.txt`）。
- `sounds/meow.mp3`：Freesound「Cat_Meow」（上傳者 Countrygirls13），CC0，詳見 `sounds/README.md`。
- 其他像素圖都是原創。
