# 班級座位表

教室固定為 6 排、每排 6 個座位，初始名單是 30 位示範學生，每排右側預留一個空位。原有 6 排 × 5 欄的座位表會保留各學生的排與欄，下次編輯時會儲存為 6 排 × 6 欄。從名單新增、改名或移除學生。新增時會優先補入空位，座位滿時可從「未安排」篩選。拖曳學生到空位可換位，原座位會空出。拖到已有學生的座位可互換，也可先點選學生，再點選座位。手機可拖曳座位卡片右側的握把。

使用「復原上一步」可復原目前分頁最近一次成功的換位或名單變更。若其他裝置已更新座位表，舊操作會無法復原。學生資料儲存失敗時，表單會保留輸入或移除確認，可以直接重試。

## 本機試用

```sh
python3 -m http.server 54173 --bind 127.0.0.1 --directory public
```

開啟 <http://127.0.0.1:54173/?demo=1>。試用資料存在當前瀏覽器。

## Firebase

正式環境使用 `class-915` 專案中的 `class-915-seating` Hosting 網站，透過 Firebase Authentication 使用 Google 帳號登入，並從 Firebase Hosting 的 `/__/firebase/init.json` 取得 Web SDK 設定。座位表保存在 Firestore 的 `users/{uid}/charts/classroom`，同一 Google 帳號在不同裝置登入時會讀取同一份資料。

更新網站頁面可執行：

```sh
firebase deploy --only hosting --project class-915
```

`firestore.rules` 包含座位表的規則。更新規則時，先取得目前已發布的 Firestore 規則，將座位表的 `match /users/{uid}/charts/classroom` 區塊合併進現有規則，再發佈合併後的版本。`class-915` 也提供班級獎勵系統，該系統有自己的規則。Google 登入需要在 Authentication 的授權網域清單加入 `class-915-seating.web.app`。

- [Firebase Authentication 的 Google 登入設定](https://firebase.google.com/docs/auth/web/google-signin)
- [Firebase Hosting 部署說明](https://firebase.google.com/docs/hosting/quickstart)
