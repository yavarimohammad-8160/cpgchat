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

در پروداکشن مرورگر به `/api` و `/socket.io` روی **همان** `chat.cpg-pars.ir` می‌زند. فایل `web/public/_worker.js` (حالت پیشرفتهٔ Cloudflare Pages) این مسیرها را از لبهٔ کلودفلر به Render پروکسی می‌کند. دیپلوی Pages باید خروجی `web/dist` را بگیرد تا `_worker.js` کنار `index.html` باشد. اگر ورکر فعال نباشد، کلاینت یک‌بار به آدرس مستقیم Render برمی‌گردد (برای شبکه‌هایی که Render را می‌بینند).

## تست پنل ادمین

1. با `admin@cpg-pars.com` وارد شو.
2. از نوار کناری **ادمین** را باز کن (کاربر عادی این دکمه را نمی‌بیند).
3. کاربر تست بساز، رمزش را عوض کن، غیرفعال و دوباره فعال کن.
4. آخرین ادمین فعال را نمی‌شود غیرفعال کرد. کاربر غیرفعال وارد نمی‌شود.

## تماس (WebRTC)

پایلوت روی `localhost` و یک شبکهٔ محلی با STUN عمومی کار می‌کند:

`stun:stun.l.google.com:19302`

اگر دو طرف پشت فایروال سازمانی یا NAT سخت باشند، **coturn (TURN)** لازم است. سرور را می‌توانید با متغیر محیطی به API وصل کنید (اجباری نیست):

```powershell
$env:TURN_URL = "turn:YOUR_HOST:3478"
$env:TURN_USER = "cpgchat"
$env:TURN_PASS = "change-me"
cd D:\Projects\cpgchat\server
node src\index.js
```

تماس فقط یک‌به‌یک است (گروه ندارد). میکروفون/دوربین روی `http://localhost` مجاز است.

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
