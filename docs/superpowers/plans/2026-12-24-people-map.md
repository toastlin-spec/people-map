# 人脈地圖 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 做出一個以「我」為中心的人脈地圖 PWA，能用語音快速記錄和同事的往來與交辦，並每天用 Google 雲端硬碟同步手機和電腦。

**Architecture:** 純前端 PWA，沒有後端。所有資料先寫入 IndexedDB；語音整理、地圖排列、合併規則都是不碰畫面的純函式，可以單獨測試。同步時每台裝置只寫自己的一份 JSON，再逐項合併。

**Tech Stack:** TypeScript 7.1.2、React 19.3.1、Vite 8.4.6、vite-plugin-pwa 2.0.0、Dexie 4.4.7、dexie-react-hooks 4.4.0、pinyin-pro 3.29.5、Vitest 5.1.2、fake-indexeddb 6.2.9、Playwright 1.63.0

**Spec:** `docs/superpowers/specs/2026-12-24-people-map-design.md`
**畫面依據:** https://claude.ai/artifact/XTqrw46bWjLCybMxG55PNZ （版面、顏色、文案以示意圖為準）

---

## 給你看的摘要

| 階段 | 任務 | 完成後你能做什麼 | 需要你 |
|---|---|---|---|
| 1 驗證 | 1 | 在手機打開檢查頁，測試安裝、拍照、語音、Google 授權 | 建立 GitHub 儲存庫、取得用戶端 ID、用手機測試 |
| 2 記錄 | 2–9 | 單機使用：語音記錄、人物卡、待辦、搜尋 | 試用並回饋 |
| 3 地圖 | 10–12 | 放射狀地圖、關係、合併人物 | 試用並回饋 |
| 4 同步 | 13–16 | 手機和電腦同步 | 用兩台裝置測試 |
| 5 收尾 | 17 | 安裝提示、更新、500 人順暢度、使用說明 | 最後確認 |

**每個階段結束都會停下來讓你確認。** 階段 1 若發現 Google 授權在 iPhone 上兩種方式都不能用，會先回來和你討論，不會往下做。

---

## Global Constraints

- 套件版本照 Tech Stack 精確鎖定；`@playwright/test` 必須是 1.63.0，才能對上預先安裝的瀏覽器。
- 介面文字只有繁體中文，稱呼使用「你」。
- 顏色：墨 `#16181d`、灰字 `#555d6b`、線 `#dfe3e8`、黃 `#ffd43b`、紅 `#c92a2a`。深色模式底 `#16181d`、字 `#ffffff`、灰字 `#c3c9d2`、線 `#3a3f48`。跟隨系統設定，不做切換鈕。
- 部門色依部門首次出現順序循環使用。淺色 `#f08c00 #1864d6 #c2255c #0b7285 #6741d9 #2b8a3e #a0522d #495057`；深色 `#ffa94d #74a9ff #f783ac #3bc9db #b197fc #69db7c #d9a066 #ced4da`。沒有部門用 `#7a8290`。
- 觸控目標至少 44px，輸入欄字級至少 16px，一般文字不小於 13px。
- 日期一律用裝置當地日期（`YYYY-MM-DD` 字串），不得使用 `toISOString()` 取日期。
- 任何寫入都經過 `src/data/repo.ts` 或 `src/sync/`；畫面不得直接寫資料庫。
- 刪除只設 `deletedAt`，不移除資料列。
- Google 權限只有 `https://www.googleapis.com/auth/drive.file`；權杖只放記憶體。
- 人脈資料、權杖、錄音都不得寫進程式碼、紀錄檔或測試資料。測試人物使用虛構名字。
- Vite `base: './'`，路由用網址的 `#`，讓任何儲存庫名稱都能運作。
- 規模目標：500 人、5,000 筆記錄、1,000 張相片。

## Review Focus

1. **兩個人讀音或名字相同**：必須列出來讓人選，不能默默選一個。（任務 4、7）
2. **跨年與半夜**：12 月說「1 月 5 號」要算到明年；台灣早上 8 點前，「今天」不能變成昨天。（任務 3、4）
3. **儲存途中失敗**：空間不足時，已說的話和相片要留在畫面上，不能清空。（任務 7）
4. **重複觸發同步**：連按兩下或開兩個分頁時，只能有一個在執行。（任務 15）
5. **記錄到一半遇到 App 更新**：不能自動重新整理而弄丟內容。（任務 17）

---

## 檔案結構

```
src/
  main.tsx  App.tsx  styles.css  config.ts
  domain/   types.ts names.ts relations.ts dates.ts tasks.ts search.ts layout.ts colors.ts
            parse/phonetic.ts  parse/dates.ts  parse/parse.ts
  data/     db.ts  repo.ts  photos.ts  draft.ts
  voice/    speech.ts
  sync/     merge.ts  drive.ts  auth.ts  sync.ts  purge.ts
  ui/       MapScreen PersonScreen PersonForm RecordScreen TasksScreen SearchScreen SettingsScreen
            CheckScreen（各一個 .tsx）
            parts/ NavBar Avatar Icon PersonPicker Dialog SyncBanner
e2e/        *.spec.ts  fakes/speech.ts  fakes/drive.ts
docs/       設定說明.md  使用說明.md
```

`domain/` 不得匯入 `data/`、`sync/`、`ui/`。單元測試放在原始檔旁邊，檔名 `*.test.ts`，環境用 `node`。

---

## 階段 1：驗證

### Task 1: PWA 外殼、裝置檢查頁、部署

**Files:**
- Create: `package.json`、`vite.config.ts`、`tsconfig.json`、`playwright.config.ts`、`index.html`、`public/icons/`（192、512、maskable 512、apple-touch 180）、`src/main.tsx`、`src/App.tsx`、`src/config.ts`、`src/ui/CheckScreen.tsx`、`src/voice/speech.ts`、`src/sync/auth.ts`、`.github/workflows/deploy.yml`、`.gitignore`、`docs/設定說明.md`
- Test: `e2e/shell.spec.ts`、`src/voice/speech.test.ts`

**Interfaces:**
- Produces:
```ts
// config.ts
export const GOOGLE_CLIENT_ID: string;            // 空字串代表尚未設定
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
// voice/speech.ts
export type SpeechFail = 'unsupported' | 'denied' | 'no-start' | 'error';
export interface SpeechSession { stop(): void; cancel(): void }
export function startSpeech(cb: { onText(text: string, final: boolean): void; onEnd(): void; onFail(why: SpeechFail): void }): SpeechSession;
// sync/auth.ts
export function preloadAuth(): Promise<void>;     // 載入 https://accounts.google.com/gsi/client
export function tokenByPopup(): Promise<string>;  // 必須直接由點擊呼叫
export function startRedirect(returnHash: string): void;
export function takeRedirectToken(): string | null; // 核對 state 後取出，並清掉網址上的權杖
```

- [ ] **Step 1: 初始化** — `git init`，建立 `package.json`，scripts：`dev`、`build`（`tsc --noEmit && vite build`）、`preview`、`test`（`vitest run`）、`e2e`（`playwright test --trace off`）。manifest：`name`/`short_name` 為「人脈地圖」，`lang: zh-Hant`，`display: standalone`，`start_url: ./`，`theme_color`/`background_color: #ffffff`。圖示是黃底墨色中央車站加五條路線。
- [ ] **Step 2: 寫失敗的測試**

```ts
// speech.test.ts（以假的建構子注入 globalThis.webkitSpeechRecognition，搭配 vi.useFakeTimers）
it('沒有語音辨識時回報 unsupported');
it('4000ms 內沒有 start 事件時回報 no-start，之後的事件一律忽略');
it('not-allowed 錯誤回報 denied');
it('onFail 最多只呼叫一次');
// shell.spec.ts（對 vite preview 執行）
test('離線重新整理仍可開啟', async ({ page, context }) => {
  await page.goto('/'); await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true); await page.reload();
  await expect(page.getByRole('heading', { name: '裝置檢查' })).toBeVisible();
});
```

- [ ] **Step 3: 執行，確認失敗** — `npm test`、`npm run e2e`；預期因模組不存在而 FAIL。
- [ ] **Step 4: 實作 `speech.ts`、`auth.ts`、`CheckScreen.tsx`** — 語音設定 `lang='zh-TW'`、`interimResults=true`、`continuous=true`。檢查頁列出六項，各有「測試」按鈕與結果：是否從主畫面開啟、拍照、語音辨識（顯示聽到的字）、Google 授權（彈出視窗）、Google 授權（整頁跳轉）、雲端硬碟寫入再讀回一個測試檔並刪除。頁尾有「複製結果」，內容只含項目、通過與否、錯誤代碼、瀏覽器版本，不含權杖或 Email。
- [ ] **Step 5: 執行，確認通過** — 同 Step 3 指令，預期全部 PASS；`npm run build` 無錯誤。
- [ ] **Step 6: 部署流程與說明** — `deploy.yml`：推送到 `main` 時執行 test、build，並發佈到 GitHub Pages。`docs/設定說明.md` 逐步說明：啟用 Pages、建立 Google Cloud 專案、啟用 Drive API、OAuth 同意畫面加入自己為測試使用者、建立「網頁應用程式」用戶端 ID、填入「已授權的 JavaScript 來源」與「重新導向 URI」（須與網址完全相同，含結尾斜線）。
- [ ] **Step 7: Commit** — `git commit -m "PWA 外殼與裝置檢查頁"`

**🔴 檢查點 1（需要你）：** 用手機主畫面的 App 跑完六項，回傳結果。
- 彈出視窗可用 → 任務 14 用 `tokenByPopup`。
- 只有整頁跳轉可用 → 任務 14 用 `startRedirect`。
- 兩者都不行 → **停止**，回來討論。

---

## 階段 2：記錄

### Task 2: 資料結構與寫入

**Files:**
- Create: `src/domain/types.ts`、`src/data/db.ts`、`src/data/repo.ts`
- Test: `src/data/repo.test.ts`

**Interfaces:**
- Produces:
```ts
// types.ts
export type Id = string;
export interface Base { id: Id; createdAt: number; updatedAt: number; deviceId: Id; deletedAt: number | null }
export interface Person extends Base { name: string; alias: string; title: string; department: string; clue: string; tags: string[]; extension: string; mobile: string; email: string; avatarPhotoId: Id | null; isMe: boolean; mergedInto: Id | null }
export type RelationType = 'boss' | 'colleague' | 'client' | 'friend' | 'family' | 'custom';
export interface Relation extends Base { fromId: Id; toId: Id; type: RelationType; customLabel: string }
export interface RecordEntity extends Base { occurredAt: number; personIds: Id[]; content: string; photoIds: Id[] }
export type Direction = 'byMe' | 'toMe';
export interface Task extends Base { recordId: Id | null; personId: Id; direction: Direction; content: string; dueDate: string | null; doneAt: number | null }
export interface Photo extends Base { width: number; height: number; ownerId: Id }
export interface ConflictCopy extends Base { entityType: EntityType; entityId: Id; snapshot: unknown; replacedAt: number }
export interface EntityMap { person: Person; relation: Relation; record: RecordEntity; task: Task; photo: Photo; conflictCopy: ConflictCopy }
export type EntityType = keyof EntityMap;
export interface PhotoBlobs { full: Blob; thumb: Blob; width: number; height: number }
export const ME = 'me';
// db.ts：資料表 person relation record task photo conflictCopy，另有
//   blobs {id, full, thumb}、base {key: `${type}:${id}`, updatedAt, deviceId}、meta {key, value}
export const db: PeopleMapDb;
// repo.ts
export function init(): Promise<void>;            // 建立 deviceId 與 me，呼叫 navigator.storage?.persist?.()
export function create<T extends EntityType>(type: T, fields: Omit<EntityMap[T], keyof Base>): Promise<EntityMap[T]>;
export function update<T extends EntityType>(type: T, id: Id, patch: Partial<Omit<EntityMap[T], keyof Base>>): Promise<EntityMap[T]>;
export function remove(type: EntityType, id: Id): Promise<void>;
export function restore(type: EntityType, id: Id): Promise<void>;
export interface RecordInput { id?: Id; occurredAt: number; personIds: Id[]; content: string;
  tasks: { id?: Id; personId: Id; direction: Direction; content: string; dueDate: string | null }[];
  photos: { id?: Id; blobs?: PhotoBlobs }[] }
export function saveRecord(input: RecordInput): Promise<RecordEntity>;
```

- [ ] **Step 1: 寫失敗的測試**（`fake-indexeddb/auto`，每個測試使用新的資料庫）

```ts
it('init 重複執行只有一個 me，且 updatedAt 為 0');
it('update 的 updatedAt 至少比舊值大 1，即使時鐘倒退', async () => {
  vi.setSystemTime(5000); const p = await create('person', person({ alias: '阿明' }));
  vi.setSystemTime(1000); expect((await update('person', p.id, { title: '專員' })).updatedAt).toBe(5001);
});
it('remove 只設 deletedAt，資料列仍在');
it('刪除記錄會以相同 deletedAt 一併刪除它的交辦和相片，還原時一起回來');
it('刪除記錄前就已單獨刪除的交辦，還原記錄時不會回來');
it('刪除人物不影響他的記錄和交辦');
it('saveRecord 沒有人，或內容、交辦、相片全空時拋出 RangeError');
it('saveRecord 編輯時，少掉的交辦和相片標記為刪除');
it('saveRecord 中途失敗時，什麼都沒有寫入');   // 讓 blobs.add 拋出 QuotaExceededError
```

- [ ] **Step 2: 執行，確認失敗** — `npx vitest run src/data/repo.test.ts`
- [ ] **Step 3: 實作** — `saveRecord` 全部寫在同一個 Dexie `rw` 交易。`updatedAt = max(Date.now(), 舊值 + 1)`。
- [ ] **Step 4: 執行，確認通過**，然後 Commit `資料結構與寫入`

### Task 3: 名稱、關係、日期、待辦規則

**Files:**
- Create: `src/domain/names.ts`、`relations.ts`、`dates.ts`、`tasks.ts`、`colors.ts`（各附 `.test.ts`）

**Interfaces:**
- Consumes: `types.ts`
- Produces:
```ts
export function resolveId(id: Id, people: Map<Id, Person>): Id;         // 沿 mergedInto 走到底，遇到循環即停
export function displayName(id: Id, people: Map<Id, Person>): string;
export interface RelationView { relationId: Id; otherId: Id; label: string }
export function relationsOf(id: Id, relations: Relation[], people: Map<Id, Person>): RelationView[];
export function today(now?: Date): string;
export function addDays(day: string, n: number): string;
export function formatDay(day: string, todayStr: string): string;
export function sortTasks(tasks: Task[], todayStr: string): Task[];
export function overdueDays(task: Task, todayStr: string): number;      // 0 代表未逾期
export function openCount(personId: Id, tasks: Task[], people: Map<Id, Person>): number;
export function calendarUrl(task: Task, personName: string): string;
export function departmentColors(people: Person[]): Map<string, { light: string; dark: string }>;
```

- [ ] **Step 1: 寫失敗的測試**

```ts
expect(displayName(...)).toBe('阿明');               // 有簡稱用簡稱，否則姓名，否則「？三樓戴眼鏡」
expect(displayName(已刪除且未合併)).toBe('已刪除的人');
expect(displayName(已合併到阿明的 id)).toBe('阿明');
it('A 合併到 B、B 合併到 A 時不會無限迴圈');
// boss：from 是 to 的上司；client：from 是 to 的客戶
expect(relationsOf('阿明id', [boss(王, 明)], ppl)[0].label).toBe('上司');
expect(relationsOf('王id', [boss(王, 明)], ppl)[0].label).toBe('下屬');
expect(relationsOf('張id', [client(張, 李)], ppl)[0].label).toBe('廠商');
it('合併後兩端相同的關係不顯示，重複的只顯示一條');
expect(today(new Date(2026, 11, 24, 0, 30))).toBe('2026-12-24');       // TZ=Asia/Taipei 執行
expect(formatDay('2026-12-30', '2026-12-24')).toBe('12/30（三）');
expect(formatDay('2027-01-05', '2026-12-24')).toBe('2027/1/5（二）');   // 不同年才顯示年份
expect(sortTasks([無期限, 明天, 逾期], t).map(x => x.id)).toEqual(['逾期', '明天', '無期限']);
expect(calendarUrl(task('報價單', '2026-12-30', 'byMe'), '阿明')).toContain('dates=20261230/20261231');
```

- [ ] **Step 2: 執行，確認失敗** — `TZ=Asia/Taipei npx vitest run src/domain`（把 `TZ` 寫進 `test` script）
- [ ] **Step 3: 實作** — 日曆網址為 `https://calendar.google.com/calendar/render?action=TEMPLATE`，參數 `text`=內容、`details`=「我交辦給阿明」或「阿明交辦給我」、`dates`=全天，所有值都要編碼（`dates` 的斜線保留）。
- [ ] **Step 4: 執行，確認通過**，然後 Commit `名稱、關係、日期與待辦規則`

### Task 4: 語音整理

**Files:**
- Create: `src/domain/parse/phonetic.ts`、`dates.ts`、`parse.ts`（各附 `.test.ts`）

**Interfaces:**
- Consumes: `today`、`addDays`
- Produces:
```ts
export function toTokens(text: string): string[];                       // 每個漢字一個讀音，其他字元轉小寫
export interface DateHit { start: number; end: number; day: string }
export function findDates(text: string, todayStr: string): DateHit[];
export interface PersonRef { id: Id; names: string[] }                  // 姓名與簡稱，不含空字串
export interface NameHit { start: number; end: number; candidates: Id[] }
export interface Parsed { names: NameHit[]; dates: DateHit[];
  task: { direction: Direction; candidates: Id[]; content: string; dueDate: string | null } | null }
export function parseUtterance(text: string, people: PersonRef[], todayStr: string): Parsed;
```

讀音規則：`pinyin(字, { toneType: 'none' })` 逐字取音，再把 `zh ch sh` 改成 `z c s`，`ing eng` 結尾改成 `in en`。

- [ ] **Step 1: 寫失敗的測試**（今天固定為 `2026-12-24`，週四）

```ts
expect(toTokens('阿名')).toEqual(toTokens('阿明'));
// 日期
it.each([['今天','2026-12-24'],['明天','2026-12-25'],['後天','2026-12-26'],['週五','2026-12-25'],['星期四','2026-12-24'],
  ['禮拜三','2026-12-30'],['下週三','2026-12-30'],['下周一','2026-12-28'],['這週五','2026-12-25'],['30號','2026-12-30'],
  ['5號','2027-01-05'],['1月5號','2027-01-05'],['十二月三十號','2026-12-30'],['12/30','2026-12-30'],['月底','2026-12-31']])(...);
it('不存在的日期（2月30號）不算期限');
// 整句
const r = parseUtterance('跟阿明說，下週三前給我新機台的報價單，王副總也在。', ppl, T);
expect(r.names.flatMap(n => n.candidates)).toEqual(['ming', 'wang']);
expect(r.task).toEqual({ direction: 'byMe', candidates: ['ming'], content: '新機台的報價單', dueDate: '2026-12-30' });
expect(parseUtterance('跟阿名說，下週三前給我報價單', ppl, T).task).toEqual({ direction: 'byMe', candidates: ['ming'], content: '報價單', dueDate: '2026-12-30' });
expect(parseUtterance('請小陳明天交測試報告', ppl, T).task).toMatchObject({ direction: 'byMe', candidates: ['chen'], content: '交測試報告', dueDate: '2026-12-25' });
expect(parseUtterance('王副總要我下週五做年度預算簡報', ppl, T).task).toMatchObject({ direction: 'toMe', candidates: ['wang'], content: '做年度預算簡報', dueDate: '2027-01-01' });
expect(parseUtterance('今天跟小美在茶水間聊到她的貓', ppl, T).task).toBeNull();
it('兩個人讀音相同且沒有字形完全相符時，candidates 列出兩人');
it('字形完全相符者優先，只列他');
it('「王副總」優先於「王」；單字名稱只接受字形完全相符');
it('英文名須是完整單字：Al 不會比對到 also');
it('沒有認出任何人時 names 為空、task 為 null，不拋出錯誤');
it('空字串與 2,000 字的內容都能處理，且 500 人時少於 50ms');
```

- [ ] **Step 2: 執行，確認失敗** — `npx vitest run src/domain/parse`
- [ ] **Step 3: 實作**，依序：
  1. 找人名：長的優先，不重疊。
  2. 在非人名的文字裡找日期。月日或幾號已過就往後推到下一次；「週X」取今天起最近一次；「這週X」「下週X」以週一為一週開始。
  3. 判斷方向：人名前面緊接「請／叫／要／麻煩」，或「跟／和」加人名後緊接「說／講／交代」→ `byMe`。人名後面緊接「要我／叫我／請我／交代我」→ `toMe`。取最先出現的一個。
  4. 交辦內容：觸發詞之後，以 `，。；！？,;!?\n` 切開，取第一段非空的；移除日期及其後的「之前／以前／前」；再移除開頭的「給我／幫我／要／請／把」。結果為空則 `task` 為 `null`。
- [ ] **Step 4: 執行，確認通過**，然後 Commit `語音整理規則`

### Task 5: 相片處理

**Files:**
- Create: `src/data/photos.ts`、`e2e/photos.spec.ts`

**Interfaces:**
- Produces:
```ts
export class PhotoUnreadable extends Error {}
export function fitWithin(w: number, h: number, max: number): { width: number; height: number }; // 不放大
export function compress(file: Blob): Promise<PhotoBlobs>;     // 長邊 1600、JPEG 0.8；縮圖 256
export function usePhotoUrl(id: Id | null, size: 'full' | 'thumb'): string | null; // 卸載時釋放網址
```

- [ ] **Step 1: 寫失敗的測試** — 單元：`fitWithin(4000, 3000, 1600)` 為 1600×1200；`fitWithin(800, 600, 1600)` 不變。瀏覽器：含 GPS EXIF 的直式 JPEG 壓縮後，方向正確且位元組中找不到 `Exif`；非圖片檔拋出 `PhotoUnreadable`。
- [ ] **Step 2: 執行，確認失敗**
- [ ] **Step 3: 實作** — `createImageBitmap(file, { imageOrientation: 'from-image' })` 加 canvas；一次只處理一張，避免手機記憶體不足。
- [ ] **Step 4: 執行，確認通過**，然後 Commit `相片壓縮`

### Task 6: App 外殼、人物表單、人物卡

**Files:**
- Create: `src/styles.css`、`src/ui/parts/{NavBar,Avatar,Icon,PersonPicker,Dialog}.tsx`、`src/ui/PersonForm.tsx`、`src/ui/PersonScreen.tsx`
- Modify: `src/App.tsx`
- Test: `e2e/person.spec.ts`

**Interfaces:**
- Consumes: 任務 2、3、5 的介面
- Produces:
  - 路由：`#map`、`#search`、`#record`、`#record-<id>`、`#new-person`、`#tasks`、`#settings`、`#check`、`#person-<id>`、`#edit-<id>`；無法辨識時回到 `#map`
  - `<PersonPicker onPick(id: Id) exclude: Id[] suggest?: Id[] allowCreate: boolean />`，依最近往來排序，可用姓名、簡稱、線索篩選
  - `<PersonForm id?: Id onSaved(id: Id) />`

- [ ] **Step 1: 寫失敗的測試**（390×844 與 1280×800 兩種尺寸都跑）

```ts
test('只填線索也能建立人物，名稱顯示為「？三樓戴眼鏡」');
test('全部空白時，儲存鈕停用，並說明「姓名、簡稱、線索、照片至少填一項」');
test('透過阿明認識，且是他的上司 → 阿明的卡片顯示「上司 王副總」，王副總的卡片顯示「下屬 阿明」');
test('人物卡順序：姓名、線索、上次往來、還沒完成、關係、聯絡方式、聊過的事、相片');
test('刪除人物需要確認；刪除後記錄仍在，名稱為「已刪除的人」');
test('可以新增、修改、刪除一條關係');
```

- [ ] **Step 2: 執行，確認失敗**
- [ ] **Step 3: 實作** — 版面照示意圖「人物卡」。1000px 以上改為左側選單，人物卡在右欄。新增人物預設「直接認識」並建立 `colleague` 關係；選「透過某人」時選人和關係種類，不建立和「我」的關係。
- [ ] **Step 4: 執行，確認通過**，然後 Commit `App 外殼與人物卡`

### Task 7: 語音快速記錄

**Files:**
- Create: `src/ui/RecordScreen.tsx`、`src/data/draft.ts`、`e2e/fakes/speech.ts`、`e2e/record.spec.ts`

**Interfaces:**
- Consumes: `startSpeech`、`parseUtterance`、`compress`、`saveRecord`、`PersonPicker`
- Produces:
```ts
export interface Draft { step: 'listen' | 'type' | 'review'; text: string; input: RecordInput; savedAt: number }
export function loadDraft(): Promise<Draft | null>;
export function saveDraft(d: Draft): Promise<void>;   // 存在 meta，含相片
export function clearDraft(): Promise<void>;
export function hasDraft(): boolean;                  // 任務 17 使用
```

- [ ] **Step 1: 寫失敗的測試**（`fakes/speech.ts` 以 `addInitScript` 注入，可逐字送出結果；時鐘固定在 2026-12-24 14:32）

```ts
test('按麥克風、說示例句、說完了、儲存 → 阿明的卡片出現記錄，待辦出現「新機台的報價單 12/30（三）」');
test('聽的時候，人名和期限會標示出來');
test('兩個讀音相同的人 → 顯示「你說的是哪一位？」，選了才能儲存');
test('沒認出人 → 和誰留空，儲存鈕停用並顯示「請選擇和誰」，文字保留');
test('語音 4 秒內沒有開始 → 出現鍵盤備援；下次直接進入備援');
test('備援輸入後按「幫我整理」，結果與語音相同');
test('聽到一半改用鍵盤，已聽到的文字會帶過去');
test('重新整理頁面後，草稿仍在，包括相片');
test('儲存失敗（QuotaExceededError）→ 顯示「裝置空間不足，內容還沒儲存」，畫面內容不變');
test('無法讀取的相片 → 顯示「這張相片無法讀取」，其他內容照常儲存');
test('可以加多張相片、多項交辦，並修改時間');
test('編輯既有記錄會更新原本那筆，不會新增');
test('離線時可以新增記錄和相片，重新開啟後仍在');
```

- [ ] **Step 2: 執行，確認失敗**
- [ ] **Step 3: 實作** — 三個畫面照示意圖「1 說話」「2 確認儲存」「備援：鍵盤」。語音備援結果記在 `meta` 的 `speechFallback`。畫面上方有「新增人物」入口。`pinyin-pro` 只在這個畫面動態載入。儲存成功後清除草稿，並前往第一個人的人物卡。
- [ ] **Step 4: 執行，確認通過**，然後 Commit `語音快速記錄`

### Task 8: 待辦

**Files:** Create: `src/ui/TasksScreen.tsx`；Test: `e2e/tasks.spec.ts`

**Interfaces:** Consumes: `sortTasks`、`overdueDays`、`calendarUrl`、`update`、`remove`

- [ ] **Step 1: 寫失敗的測試** — 兩個分頁的數量只算未完成；逾期的排第一並顯示「逾期 2 天」；打勾後移到收合的「已完成」，可取消；可修改內容、期限、對象，可刪除；有期限才顯示「加到日曆」，連結以新分頁開啟。
- [ ] **Step 2: 執行，確認失敗** → **Step 3: 照示意圖「待辦」實作** → **Step 4: 執行，確認通過**，Commit `待辦`

### Task 9: 搜尋

**Files:** Create: `src/domain/search.ts`、`src/domain/search.test.ts`、`src/ui/SearchScreen.tsx`；Test: `e2e/search.spec.ts`

**Interfaces:**
- Produces: `export function search(query: string, d: { people: Person[]; records: RecordEntity[]; tasks: Task[] }): { people: Id[]; records: Id[] }`

- [ ] **Step 1: 寫失敗的測試**

```ts
expect(search('採購 眼鏡', d).people).toEqual(['ming']);      // 可分散在不同欄位，但要全部符合
expect(search('ＬＩＳＡ', d).people).toEqual(['lisa']);        // 全形、大小寫視為相同（NFKC）
expect(search('報價單', d).records).toEqual(['r1']);          // 內容或所屬交辦符合
expect(search('   ', d)).toEqual({ people: [], records: [] });
it('不含已刪除的資料；已合併的人以合併後的人出現一次');
it('500 人、5,000 筆記錄時少於 100ms');
```

- [ ] **Step 2: 執行，確認失敗** → **Step 3: 實作**（記錄由新到舊；沒輸入時顯示最近往來的 10 人）→ **Step 4: 執行，確認通過**，Commit `搜尋`

**🟡 檢查點 2（需要你）：** 單機版可以開始試用。確認語音整理的準確度和操作是否順手。

---

## 階段 3：地圖

### Task 10: 地圖排列

**Files:** Create: `src/domain/layout.ts`、`src/domain/layout.test.ts`

**Interfaces:**
- Consumes: `resolveId`
- Produces:
```ts
export interface MapNode { id: string; kind: 'me' | 'person' | 'group'; x: number; y: number; ring: number; parentId: string | null; department: string; count: number }
export interface MapEdge { from: string; to: string; department: string }
export interface MapLayout { nodes: MapNode[]; edges: MapEdge[]; unlinked: Id[]; ringRadii: number[] }
export const NODE_GAP = 84;
export function layoutMap(a: { people: Person[]; relations: Relation[]; expanded: ReadonlySet<string>; stretchY: number; collapseAbove?: number /* 預設 30 */ }): MapLayout;
```

- [ ] **Step 1: 寫失敗的測試**

```ts
it('只有我時，只有一個節點在 (0,0)');
it('阿明在第 1 圈，他的上司王副總在第 2 圈且掛在阿明下');
it('有兩個上層候選時，掛在最早建立的關係下');
it('距離超過 4 步的人放在第 4 圈');
it('同部門的第 1 圈人物角度相鄰');
it('任兩個節點距離 ≥ NODE_GAP', () => { /* 30、100、500 人的隨機關係，固定亂數種子，collapseAbove: Infinity */ });
it('相同輸入得到相同位置；資料順序不同也一樣');
it('31 人時收成部門泡泡，count 含外圈的人；展開的部門顯示個別人物');
it('沒有部門的人收進「未分部門」');
it('沒有路徑到我的人進入 unlinked，不出現在 nodes');
it('已刪除的人不出現；只透過他認識的人進入 unlinked');
it('500 人的排列少於 50ms');
```

- [ ] **Step 2: 執行，確認失敗** — `npx vitest run src/domain/layout.test.ts`
- [ ] **Step 3: 實作** — 廣度優先建樹；每個節點的權重是 `max(1, 子節點權重總和)`，角度依權重分配，第一個部門從正上方開始。半徑 `r1 = max(118, 需求值)`、`r(k) = max(r(k-1) + 110, 需求值)`，需求值是該圈最小相鄰角度差能達到 `NODE_GAP` 的半徑。最後 `y *= stretchY`（1 以上，直式螢幕用 1.25），只會拉開距離。
- [ ] **Step 4: 執行，確認通過**，然後 Commit `地圖排列`

### Task 11: 地圖畫面

**Files:** Create: `src/ui/MapScreen.tsx`、`src/ui/usePanZoom.ts`；Modify: `src/App.tsx`（首頁改為 `#map`）；Test: `e2e/map.spec.ts`

**Interfaces:** Consumes: `layoutMap`、`openCount`、`departmentColors`、`relationsOf`

- [ ] **Step 1: 寫失敗的測試**

```ts
test('第一次使用只有「我」，並提示「按麥克風記下第一個人」');
test('點「我」→ 可以填自己的姓名和照片，存檔後中央顯示照片');
test('點阿明 → 相關的人不變淡、其他人變淡、出現小卡；點小卡進入人物卡；點空白處取消');
test('未完成數量顯示在人物上，完成後減少');
test('雙指縮放、拖曳、滾輪縮放；「回到我」按鈕置中');
test('拖曳不會誤觸人物');            // 移動超過 8px 不算點擊
test('超過 30 人時顯示部門泡泡，點了展開，再點部門標籤收合');
test('未連結的人在下方一列，可以點開');
test('鍵盤可用 Tab 選人、Enter 開啟小卡');
test('電腦版點人時，右側顯示人物卡，地圖留在左側');
```

- [ ] **Step 2: 執行，確認失敗** → **Step 3: 照示意圖「地圖」「電腦版」實作**（縮放只改外層 `transform`，範圍 0.2–3；開啟時縮放到能看見第 1、2 圈）→ **Step 4: 執行，確認通過**，Commit `地圖畫面`

### Task 12: 合併人物

**Files:** Modify: `src/data/repo.ts`、`src/ui/PersonScreen.tsx`；Test: `src/data/merge-person.test.ts`、`e2e/person.spec.ts`

**Interfaces:** Produces: `export function mergePerson(fromId: Id, intoId: Id): Promise<void>`

- [ ] **Step 1: 寫失敗的測試** — 空白欄位由被合併者補上，已有的值不變；標籤取聯集；線索兩者都有時以「、」相連；記錄、交辦、關係、相片都算在合併後的人身上；不能合併自己，也不能把「我」合併到別人；A→B 後再 B→C，A 的記錄出現在 C；合併前的確認畫面並列兩人資料。
- [ ] **Step 2: 執行，確認失敗** → **Step 3: 實作**（單一交易；只改兩個人物，不改寫其他資料，讀取時以 `resolveId` 對應）→ **Step 4: 執行，確認通過**，Commit `合併人物`

### Task 12b: 拖曳圓圈、最近的互動（檢查點 3 的回饋）

**Files:** Modify: `src/domain/{types,layout}.ts`、`src/data/{db,repo}.ts`、`src/ui/{data,MapScreen,usePanZoom}`、`e2e/map.spec.ts`；Create: `src/data/place.test.ts`

**Interfaces:** 新增資料種類 `place`（資料庫版本 2），任務 13–16 的同步要一併包含；`place` 不產生 `conflictCopy`，較新的直接採用。
```ts
export interface Place extends Base { x: number; y: number }            // id = 人物 id
export function movePerson(id: Id, to: { x: number; y: number } | null): Promise<void>;  // null：回到自動位置
export function clearPlaces(): Promise<void>;
```

**🟡 檢查點 3（需要你）：** 確認地圖好不好看、好不好用。

---

## 階段 4：同步

### Task 13: 合併規則

**Files:** Create: `src/sync/merge.ts`、`src/sync/merge.test.ts`

**Interfaces:**
- Produces:
```ts
export interface Rev { updatedAt: number; deviceId: Id }
export function compareRev(a: Rev, b: Rev): number;          // 先比 updatedAt，再比 deviceId 字串
export type Snapshot = { [T in EntityType]: EntityMap[T][] };
export interface MergePlan {
  puts: { type: EntityType; entity: EntityMap[EntityType] }[];   // 要寫入本機的
  bases: { key: string; rev: Rev }[];                           // 要更新的 base
  conflicts: ConflictCopy[];
}
export function planMerge(local: Snapshot, remotes: Snapshot[], base: ReadonlyMap<string, Rev>, now: number): MergePlan;
```

- [ ] **Step 1: 寫失敗的測試**

```ts
it('只有雲端有 → 寫入本機');
it('雲端較新、本機沒改 → 採用雲端，沒有衝突');
it('本機較新、雲端是舊版 → 保留本機，沒有衝突');
it('兩邊都改過 → 較新者勝，落敗者成為 conflictCopy');
it('同一衝突合併兩次，只有一份 conflictCopy');
it('刪除比修改新 → 維持刪除；修改比刪除新 → 還原，並留下 conflictCopy');
it('新裝置自動建立的 me（updatedAt 0）不會蓋掉雲端的 me，也不算衝突');
it('同一筆在三台裝置上有不同版本 → 結果與 remotes 順序無關');
it('隨機操作 200 組、三台裝置互相同步兩輪後，三台內容完全相同');  // 固定亂數種子
```

- [ ] **Step 2: 執行，確認失敗** — `npx vitest run src/sync/merge.test.ts`
- [ ] **Step 3: 實作** — `conflictCopy.id` 固定為 `cc-<type>-<id>-<updatedAt>-<deviceId>`（落敗者的版本），重複合併才不會多出一份。只要雲端有該筆資料，就把 base 設為 `max(舊 base, 雲端最新版本)`，這樣同步中斷後重試也不會誤判衝突。`conflictCopy` 本身不產生衝突。
- [ ] **Step 4: 執行，確認通過**，然後 Commit `同步合併規則`

### Task 14: Google 雲端硬碟存取

**Files:** Create: `src/sync/drive.ts`、`src/sync/drive.test.ts`；Modify: `src/sync/auth.ts`

**Interfaces:**
- Produces:
```ts
export type SyncErrorCode = 'offline' | 'auth' | 'quota' | 'newer-version' | 'busy' | 'unknown';
export class SyncError extends Error { constructor(public code: SyncErrorCode, message?: string) }
export interface CloudFile { id: string; name: string; modifiedTime: string }
export interface CloudStore {
  list(): Promise<CloudFile[]>;
  read(id: string): Promise<Blob>;
  write(name: string, body: Blob, existingId?: string): Promise<void>;
  remove(id: string): Promise<void>;
}
export class DriveStore implements CloudStore { constructor(token: string, fetchFn?: typeof fetch) }
export function getToken(): Promise<string>;     // auth.ts：依檢查點 1 的結果選擇方式；記憶體中未過期就重用
```

- [ ] **Step 1: 寫失敗的測試**（以假的 `fetchFn` 驗證）

```ts
it('list 使用 appProperties 查詢、排除垃圾桶，並讀完所有分頁');
it('write 第一次會建立「人脈地圖」資料夾，並帶 appProperties app=people-map');
it('write 有 existingId 時更新原檔，不會新增');
it.each([[401, 'auth'], [403, 'quota' /* reason: storageQuotaExceeded */], [500, 'unknown']])(...);
it('429 與 5xx 以 1、2、4 秒重試，最多三次');
it('連線失敗回報 offline');
it('錯誤訊息不含權杖');
```

- [ ] **Step 2: 執行，確認失敗**
- [ ] **Step 3: 實作** — 查詢 `appProperties has { key='app' and value='people-map' } and trashed=false`；上傳使用 `https://www.googleapis.com/upload/drive/v3/files` 的 multipart。動手前先查官方文件，確認上傳格式與空間不足的錯誤代碼。
- [ ] **Step 4: 執行，確認通過**，然後 Commit `雲端硬碟存取`

### Task 15: 同步流程

**Files:** Create: `src/sync/sync.ts`、`src/sync/purge.ts`、`src/sync/sync.test.ts`

**Interfaces:**
- Consumes: `planMerge`、`CloudStore`、`SyncError`
- Produces:
```ts
export const SCHEMA_VERSION = 1;
export interface Progress { stage: 'read' | 'photos' | 'write'; done: number; total: number }
export function runSync(store: CloudStore, onProgress?: (p: Progress) => void): Promise<{ received: number; sent: number; conflicts: number }>;
export function unsyncedCount(): Promise<number>;         // 未同步的人物、記錄，以及不屬於這些記錄的交辦
export function lastSyncAt(): Promise<number | null>;
export function purgeExpired(now: number): Promise<Id[]>; // 清空刪除滿 30 天的內容，回傳要從雲端移除的相片 id
```

- [ ] **Step 1: 寫失敗的測試**（記憶體版 `CloudStore`，兩個資料庫代表兩台裝置）

```ts
it('兩台各自新增，互相同步後內容完全相同，包括相片');
it('修改同一筆：較新的留下，另一份在 conflictCopy，兩台都看得到');
it('一台刪除、另一台沒動：不會復活');
it('一台合併人物、另一台對舊人物新增記錄：記錄出現在合併後的人身上');
it('在每一次 store 呼叫處各中斷一次再重試：沒有遺失、重複或多出的衝突');
it('同步進行中新增的記錄不會遺失，仍算未同步');
it('同時呼叫兩次，第二次拋出 busy');
it('雲端 schemaVersion 較新 → newer-version，且本機與雲端都沒有寫入');
it('雲端 JSON 損壞 → 略過該檔並繼續，本機資料不變');
it('雲端被清空 → 由本機重新上傳全部資料與相片');
it('刪除滿 30 天：內容清空、相片移除、刪除標記仍在，另一台同步後不會復活');
```

- [ ] **Step 2: 執行，確認失敗**
- [ ] **Step 3: 實作** — 順序照設計文件第 10 節。以 `navigator.locks.request('people-map-sync', { ifAvailable: true })` 防止重複執行（跨分頁有效）。上傳的快照與其版本在同一個交易讀出；上傳成功後，才把 base 設為快照的版本並更新 `lastSyncAt`。`purgeExpired` 在 App 啟動時和每次同步合併後執行。
- [ ] **Step 4: 執行，確認通過**，然後 Commit `同步流程`

### Task 16: 同步畫面與設定

**Files:** Create: `src/ui/SettingsScreen.tsx`、`src/ui/parts/SyncBanner.tsx`、`e2e/fakes/drive.ts`、`e2e/sync.spec.ts`；Modify: `src/ui/MapScreen.tsx`

**Interfaces:** Consumes: `getToken`、`runSync`、`unsyncedCount`、`lastSyncAt`、`restore`

- [ ] **Step 1: 寫失敗的測試**（`fakes/drive.ts` 攔截 Google 網址；兩個 browser context 共用同一份假雲端）

```ts
test('手機新增、同步；電腦同步後看到同一個人、記錄和相片');
test('今天第一次打開顯示「今天還沒同步，有 5 筆新資料」；同步後消失，隔天再出現');
test('沒有新資料時顯示「今天還沒同步」');
test('從未連結 Google 時不顯示提示列，設定頁有「連結 Google 帳號」');
test('離線、授權過期、空間已滿，各顯示對應說明與下一步按鈕');
test('同步相片時顯示進度');
test('被覆蓋的舊版可以查看並還原；最近刪除可以還原');
test('清除這台裝置的資料：有未同步資料時先警告，清除後回到第一次使用的畫面');
```

- [ ] **Step 2: 執行，確認失敗**
- [ ] **Step 3: 實作** — 文案：離線「目前沒有網路，資料都還在這台裝置」；授權「需要重新連結 Google」；空間「你的 Google 雲端硬碟空間已滿，這台裝置仍可正常使用」；版本「另一台裝置的 App 較新，請先更新這台」。提示列出現時就先執行 `preloadAuth()`，避免按下時才載入而被擋。若檢查點 1 的結果是整頁跳轉，回到 App 後自動接續同步，不必再按一次。還原舊版等於以舊內容做一次新的修改。
- [ ] **Step 4: 執行，確認通過**，然後 Commit `同步畫面與設定`

**🔴 檢查點 4（需要你）：** 用真正的 Google 帳號，在手機和電腦各新增一筆，互相同步並確認一致。

---

## 階段 5：收尾

### Task 17: 安裝提示、更新、大量資料、說明

**Files:** Create: `src/ui/parts/InstallHint.tsx`、`src/ui/parts/UpdateBar.tsx`、`e2e/scale.spec.ts`、`e2e/update.spec.ts`、`docs/使用說明.md`；Modify: `src/main.tsx`、`src/styles.css`

**Interfaces:** Consumes: `hasDraft`

- [ ] **Step 1: 寫失敗的測試**

```ts
test('iPhone Safari 顯示加到主畫面的步驟，並說明兩邊資料分開；從主畫面開啟時不顯示');
test('有新版時顯示「有新版本，更新」，按下才重新載入；有草稿時改為提示先儲存');
test('深色模式：所有畫面文字對比至少 4.5:1');
test('500 人、5,000 筆記錄、1,000 張相片：地圖 2 秒內可操作；連續縮放時 95% 的畫格低於 34ms');  // CPU 放慢 4 倍
```

- [ ] **Step 2: 執行，確認失敗** → **Step 3: 實作**（Service Worker 用 `registerType: 'prompt'`）→ **Step 4: 執行，確認通過**
- [ ] **Step 5: 完整驗證** — `npm test && npm run build && npm run e2e` 全部通過；逐條核對設計文件第 14 節。
- [ ] **Step 6: 說明文件** — `docs/使用說明.md`：安裝、語音怎麼說比較準、同步、換手機、還原資料。Commit `安裝提示、更新與使用說明`

**🟢 檢查點 5（需要你）：** 最後確認，正式開始使用。
