# Screen Recorder

## 作者與使用說明

程式作者為李俊儀。歡迎用於教學。商業使用請先[聯絡李俊儀洽談](https://github.com/chunyifish)。

Windows 本機螢幕錄影程式，即時 MP4 版。

![SOIL Record v0.2.1 介面與操作說明](docs/SOIL-Record-v0.2.1-overview.png)

## Windows 安裝

到 [GitHub Releases](https://github.com/chunyifish/screen-recorder/releases) 下載 `SOIL-Screen-Recorder-Setup-*-x64.exe`，雙擊安裝後，從開始功能表開啟「SOIL 教學錄影」。此版本適用於 x64 Windows，安裝檔已包含 Electron 和 FFmpeg，可離線安裝至目前使用者帳戶。

### 免安裝版（Portable ZIP）

若不便執行安裝檔，可到 [GitHub Release v0.2.1](https://github.com/chunyifish/screen-recorder/releases/tag/v0.2.1) 下載 `SOIL-Screen-Recorder-Portable-0.2.1-x64.zip`（另有對應的 `.sha256` 校驗檔）。完整解壓縮至本機資料夾後，雙擊資料夾內的 `Screen Recorder.exe` 即可離線使用；請勿直接在壓縮檔內執行，也不可只複製單一 EXE。

## 使用

雙擊 `啟動錄影程式.cmd`，或執行本次更新的 `dist/v0.2.1/win-unpacked/Screen Recorder.exe`。視窗標題為「Screen Recorder · 即時 MP4 版」。新版使用獨立資料夾，避免舊版開啟時占用檔案。
把整個 `win-unpacked` 資料夾複製到其他 Windows 64 位元電腦即可使用，不可只複製 EXE。

1. 選擇全螢幕或指定視窗，再選擇來源。
2. 在錄影設定勾選電腦聲音、麥克風或攝影機頭像。展開「裝置與更新率」可選擇麥克風、攝影機及 FPS。
   勾選麥克風後，按「測試麥克風」並說幾句話。音量表會顯示使用中的裝置和收音狀況。測試不會回播聲音或儲存檔案。按「停止測試」、切換麥克風或開始錄影時會結束測試。
   攝影機頭像預設開啟，可取消勾選。
3. 按「預覽與調整」，在錄影前確認即時畫面。展開右側「頭像調整」可調整圓形大小、人像縮放、左右與上下構圖；放大後可向更多方向微調構圖。在預覽中直接拖曳圓形可移動整個頭像，也可聚焦圓形後使用方向鍵（Shift 加速）。頭像會限制在畫面內；「重設頭像」恢復右下角與預設大小。
   預覽不錄製檔案，也不會自動開啟麥克風或收錄電腦聲音。可按「關閉預覽」釋放攝影機；更換來源、攝影機或 FPS 會關閉預覽，需重新開啟。
   調整好後按「開始錄影」。預覽會切換成正式錄影，使用相同頭像設定並啟用勾選的聲音。錄影期間鎖定調整；全螢幕錄影時可手動最小化本程式。
4. 底部控制列會顯示錄影狀態、計時和「暫停／繼續錄影」。按「停止並儲存」後等待 MP4 收尾，再選擇儲存位置。同一磁碟上主要是移動已完成的檔案；另存到其他磁碟時仍需複製影片。
   最小化後，將游標移到 Windows 通知區的 SOIL 錄影圖示可查看狀態與計時。按右鍵可暫停、繼續或停止並儲存。若圖示收合，先按工作列的「顯示隱藏的圖示」。
   完成 MP4 收尾後，底部會出現「開啟檔案位置」與「上傳至 YouTube」按鈕；按「上傳至 YouTube」會同時開啟檔案總管並選取該 MP4、以及瀏覽器的 YouTube Studio 上傳頁面，將檔案拖曳進去即可上傳（本程式不含 OAuth 或背景自動上傳）。

程式開著時，可用 `Ctrl+Alt+F7` 依目前的來源設定開始錄影，或用 `Ctrl+Alt+F8` 停止並儲存。即使程式最小化或正在使用其他視窗，快捷鍵仍可操作。若 Windows 無法註冊某組按鍵，標題列會顯示提示。

程式會記住電腦聲音與麥克風開關、FPS、頭像大小與構圖位置，以及上次成功儲存 MP4 的資料夾。下次開啟程式後請重新確認錄製範圍和來源。如果儲存資料夾已移走或無法存取，會從預設的「影片 / Screen Recorder」開始選擇。

電腦聲音會錄製整台電腦的播放聲音，即使只錄某個視窗也是如此。預覽靜音以避免回授。
麥克風無權限時，可在 Windows 設定 → 隱私權與安全性 → 麥克風，允許桌面應用程式存取。
攝影機無法啟動時，請確認 Windows「隱私權與安全性 → 相機」允許桌面應用程式存取，並關閉其他占用攝影機的程式。停止錄影後會釋放攝影機。
最小化的目標視窗、受保護影音或某些遊戲可能無法正常擷取。

## 檔案與復原

錄影過程逐段寫入 Windows「影片 / Screen Recorder」的原始 WebM，並同時送入 FFmpeg 編碼成 H.264 / AAC MP4。停止後完成編碼器收尾及 MP4 索引整理，不再從頭重新編碼整段影片。
目前使用 CPU 即時編碼。中間擷取優先使用 VP8 以減少處理負擔。錄製過大的畫面或過高 FPS 時，編碼仍可能積壓；累積片段超過記憶體保護門檻時會停止錄影，避免無限累積。
成功另存 MP4 後才移除原始 WebM。取消另存時，已完成的 MP4 與原始 WebM 都保留；編碼失敗時保留原始 WebM，儲存失敗時保留已完成 MP4，介面會顯示可用檔案路徑。
程式異常退出時也請先查看該資料夾；原始檔可能不完整，未收尾的 MP4 不保證能播放。磁碟需容納原始檔和 MP4。影片與聲音不會上傳。

## 開發與驗證

需要 Node.js；`npm ci`、`npm start`。`npm run build` 產生 Windows 資料夾版。若舊版檔案被占用，可使用 `npm run build -- --config.directories.output=dist/preview-update`。
`npm run build:installer` 產生 Windows x64 離線安裝檔。Electron 與 Chromium 的授權文件位於安裝目錄，FFmpeg 的授權與建置說明位於 `resources/third-party`。
`npm test` 驗證實際 MP4 編碼、奇數尺寸畫面、音軌與錯誤處理。
`node_modules/.bin/electron.cmd test/desktop-smoke.cjs` 實際錄製螢幕／測試視窗、電腦聲音與麥克風，並檢查暫停長度與取消儲存復原；會播放短暫測試音，影片只寫入本機。
測試結果與介面截圖位於 `test-output/`。完整硬體與長時間錄影驗證仍需實際試用。
加上 `--camera-test` 會自動產生攝影機測試影像，檢查 MP4 右下角圓形裁切、最小化後的畫面更新及攝影機資源釋放。加上 `--real-camera` 則錄製本機實際攝影機的短片，結果留在本機。`--packaged-source` 可驗證打包內的程式與 FFmpeg。
`--camera-test --avatar-test` 另測錄影前預覽、實際滑鼠拖曳、大小、縮放、左右／上下構圖及輸出 MP4 對應，並確認關閉預覽會釋放資源。
`--packaged-preview` 驗證 `dist/preview-update` 中的新版。
`--packaged-realtime` 驗證 `dist/realtime-mp4` 中的即時 MP4 版。可用 `npm run build -- --config.directories.output=dist/realtime-mp4` 建置。
`--camera-test --duration-test` 錄製約 30 秒畫面、雙音源與測試頭像，檢查錄影時 MP4 已寫入資料，並量測停止到存好所需時間（自動化測試不含使用者操作儲存對話框的等待時間）。跨磁碟另存仍需要實際測試。

本程式未做程式碼簽署。首次開啟可能顯示 Windows 信任提示。
隨附的 FFmpeg 為 Gyan Windows x64 6.1.1 Essentials 版本。可查閱[原始碼](https://github.com/FFmpeg/FFmpeg/tree/e38092ef93)、[原始建置發行](https://github.com/GyanD/codexffmpeg/releases/tag/6.1.1)與 [ffmpeg-static 分發檔案](https://github.com/eugeneware/ffmpeg-static/releases/tag/b6.1.1)。
