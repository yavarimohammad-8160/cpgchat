# CPGChat

پیام‌رسان داخلی سی‌پی‌جی پارس — پایلوت وب.
پشته: React + Vite | Express | Socket.IO | SQLite از طریق **sql.js** (نه better-sqlite3)

مسیر روی سیستم شما: `D:\Projects\cpgchat`

## اجرا (PowerShell)

دو ترمینال جدا:

```powershell
cd D:\Projects\cpgchat\server
node src\index.js
```

```powershell
cd D:\Projects\cpgchat\web
npm run dev
```

اگر `node_modules` نیست، یک‌بار در همان پوشه `npm install` بزن. پشته عوض نشده؛ **better-sqlite3 نصب نکن**.

مرورگر (برنامه‌نویس): https://localhost:5173  
همکار (بدون hosts): https://172.19.111.8:5173  
API: http://localhost:8787  
پروکسی Vite: `/api` و `/socket.io` به پورت 8787

حساب نمونه — رمز همه `ChangeMe!1405`:

- `admin@cpg-pars.com` — ادمین (نام نمایشی: مدیر)
- `ali@cpg-pars.com`
- `maryam@cpg-pars.com`

دیتابیس: `data/cpgchat.db`  
فایل‌ها: `uploads/`  
سند محصول: `CPGChat-Product-MVP.docx`

عکس پروفایل داخل اپ با بازدارنده (بدون راست‌کلیک/درگ/Save as) محدود شده؛ اسکرین‌شات ویندوز و عکس با موبایل قابل جلوگیری نیست.

## نشست PWA (Render)

`JWT_TTL` پیش‌فرض **۳۰ روز** است (`server/src/auth.js`). توکن فقط در `localStorage` نگه داشته می‌شود (نه `sessionStorage`) تا بستن اپ روی iOS / اندروید آن را پاک نکند. خروج دستی، یا پاسخ **401/403** از `/api/me`، نشست را تمام می‌کند. قطع شبکه، timeout، و 502/503/504 توکن را پاک نمی‌کنند؛ اپ صفحهٔ «در حال اتصال به سرور…» را با تلاش دوباره نشان می‌دهد.

**`JWT_SECRET` روی Render باید ثابت بماند.** این مقدار را در Environment سرویس `chat-api` (chat-api.cpg-pars.ir) یک‌بار بگذارید و هنگام ری‌دیپلوی عوض یا حذف نکنید. اگر سکرت عوض شود، همهٔ JWTهای ذخیره‌شده در PWA بی‌اعتبار می‌شوند و کاربران دوباره فرم ورود می‌بینند — حتی اگر توکن هنوز در `localStorage` باشد. خالی گذاشتن آن و تکیه بر مقدار پیش‌فرض کد هم خطرناک است، چون با عوض شدن ایمیج ممکن است فرق کند؛ یک سکرت ثابت و طولانی در داشبورد Render نگه دارید.

## اینترنت ایرانسل / زیتل / پیشگامان

صفحهٔ `chat.cpg-pars.ir` از کلودفلر لود می‌شود و روی این اپراتورها باز است. API اگر مستقیم به Render (`216.24.57.0/24`، `chat-api.cpg-pars.ir`) برود، همان شبکه‌ها `Failed to fetch` می‌دهند؛ همراه اول معمولاً این رنج را نمی‌بندد.

درخواست‌های کوچک JSON (ورود، پیام، لیست گفتگو) همچنان می‌توانند از `/api` روی `chat.cpg-pars.ir` و ورکر Pages رد شوند. **آپلود فایل، عکس، آواتار و وویس** و آپلود فایل مستقیم به `https://chat-api.cpg-pars.ir` می‌رود. **Socket.IO** از همان origin (`chat.cpg-pars.ir`) و ورکر Pages پروکسی می‌شود تا روی ISPهای ایران زنده بماند. اگر بدنهٔ یک آپلود از پروکسی بریده شود، همان درخواست یک‌بار دیگر مستقیم به Render زده می‌شود.

## تست پنل ادمین

1. با `admin@cpg-pars.com` وارد شو.
2. از نوار کناری **ادمین** را باز کن (کاربر عادی این دکمه را نمی‌بیند).
3. کاربر تست بساز، رمزش را عوض کن، غیرفعال و دوباره فعال کن.
4. آخرین ادمین فعال را نمی‌شود غیرفعال کرد. کاربر غیرفعال وارد نمی‌شود.

## ذخیرهٔ فایل، عکس و وویس

این‌ها روی دیسک Render، Mega یا R2 ذخیره نمی‌شوند. API آن‌ها را در ریپوی خصوصی [`cpgchat-files`](https://github.com/yavarimohammad-8160/cpgchat-files) می‌نویسد، با مسیر `uploads/YYYY/MM/<id>-<name>`. در D1 فقط نام، نوع، حجم و `github_path` می‌ماند. همکار لینک `github.com` نمی‌بیند؛ دانلود فقط برای کاربر واردشده از `GET /api/files/:id` روی `https://chat-api.cpg-pars.ir` استریم می‌شود. سقف هر فایل ۲۵ مگابایت است. داخل آن ریپو چیزی جز خود فایل آپلودشده نگذارید.

توکن را در کد، لاگ یا گیت نگذارید. ساختن آن:

1. GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.
2. Repository access: **Only select repositories** و فقط `cpgchat-files`.
3. Permissions → Repository permissions → **Contents: Read and write**. بقیه No access.
4. توکن را فقط در Environment سرویس Render (`chat-api`) بگذارید:

```
GITHUB_FILES_TOKEN=github_pat_...
GITHUB_FILES_OWNER=yavarimohammad-8160
GITHUB_FILES_REPO=cpgchat-files
```

ریپو باید Private باشد. اگر توکن نباشد آپلود با خطای پیکربندی رد می‌شود و توکن در پاسخ نمی‌آید.

## تماس (WebRTC)

لیست ICE از `GET /api/call/ice` می‌آید: STUN گوگل، و اگر متغیرها ست شده باشند TURN. سوکت تماس مستقیم به `https://chat-api.cpg-pars.ir` با `wss` وصل می‌شود، نه از پروکسی Pages.

اگر `TURN_URLS` خالی باشد، کلاینت هشدار می‌دهد که تماس پشت NAT ممکن است قطع شود. روی Render این‌ها را بگذارید:

```
TURN_URLS=turn:YOUR_HOST:3478,turns:YOUR_HOST:443?transport=tcp
TURN_USER=cpgchat
TURN_PASS=change-me
WEB_ORIGIN=https://chat.cpg-pars.ir
```

`TURN_URL` قدیمی هم پذیرفته می‌شود. `WEB_ORIGIN` می‌تواند چند مبدأ نباشد؛ `https://chat.cpg-pars.ir` همیشه با `credentials` مجاز است.

```powershell
$env:TURN_URLS = "turn:YOUR_HOST:3478"
$env:TURN_USER = "cpgchat"
$env:TURN_PASS = "change-me"
cd D:\Projects\cpgchat\server
node src\index.js
```

تماس یک‌به‌یک و گروهی هر دو از همین ICE استفاده می‌کنند. میکروفون/دوربین روی `http://localhost` مجاز است.

## Phase D — Group calls & PWA
- **Group calls (mesh WebRTC):** From a group/channel header, use voice/video. Signaling events gcall:* on the API server. Max 8 peers.

### PWA — origin امن روی آی‌پی (بدون hosts)

آدرس: **https://172.19.111.8:5173**

کروم تا گواهی در Trusted Root نباشد می‌گوید *Page is not served from a secure origin* و Service Worker / Install کار نمی‌کند. Continue alone کافی نیست.

**فایل‌های گواهی**

| فایل | نقش |
|---|---|
| `certs/cpgchat.crt` | گواهی PEM برای Import در کروم |
| `certs/cpgchat.key` | کلید خصوصی — فقط روی سرور Vite |
| `certs/dev-cert.pem` / `certs/dev-key.pem` | همان محتوا، نام قدیمی |
| `https://172.19.111.8:5173/cpgchat.crt` | دانلود برای همکار |

Vite (`web/vite.config.js`) همین `cpgchat.key` + `cpgchat.crt` را برای HTTPS پورت **5173** و `host: true` می‌خواند. API روی 8787 جدا و HTTP است؛ صفحه و SW از origin پنجره (5173) لود می‌شوند. `/api` و `/socket.io` cache نمی‌شوند.

ساخت دوباره:

```powershell
cd D:\Projects\cpgchat
node scripts\gen-dev-certs.mjs --trust
cd web
npm run dev
```

SAN اجباری: **IP `172.19.111.8`** و **DNS `localhost`**.

**همکار (بدون ادمین ویندوز، بدون hosts)**

1. `https://172.19.111.8:5173` — هشدار گواهی: Advanced → **Continue to site**
2. دانلود `cpgchat.crt` از همان صفحه
3. Chrome → Settings → Privacy and security → Security → Manage certificates → Trusted Root Certification Authorities → **Import** (فروشگاه Current User)
4. کروم را کامل ببندید و دوباره همان آدرس را باز کنید
5. قفل بدون هشدار → `window.isSecureContext === true` و Service Worker = activated → دکمه **نصب CPGChat**
6. اگر پنجره نصب نیامد: منو ⋮ → Cast, save and share / Apps → Install CPGChat (یا Install page as app)

### خوانده‌نشده و اعلان دسکتاپ

عدد خوانده‌نشده از سوکت `message:new` همان لحظه کنار اسم در لیست می‌آید (حتی اگر داخل اتاق دیگری باشید). اگر همان اتاق باز و پنجره فوکوس باشد، عدد و نوتیف نمی‌آید. `POST /api/conversations/:id/read` آخرین پیام خوانده‌شده را ذخیره می‌کند.

نوتیف دسکتاپ با Notification API است (و اگر تب مخفی باشد از Service Worker). اگر اپ **کاملاً بسته** باشد و تب/PWA باز نباشد، بدون Web Push/FCM اعلان نمی‌آید؛ برای دفتر فعلاً باز بودن تب یا پنجره PWA کافی است.

**کد درست نمی‌کند**

- Continue زده نشود، یا گواهی Import نشود → origin امن نیست.
- Group Policy نصب PWA را بسته باشد.
- فایل hosts روی سیستم همکار لازم نیست و نباید استفاده شود.
