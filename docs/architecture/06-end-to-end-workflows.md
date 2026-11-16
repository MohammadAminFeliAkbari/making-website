# ۶. جریان‌های کاری سرتاسری

## ۱. ثبت‌نام و ورود

1. Front از `front/lib/api.ts`، `POST /backend/auth/register` یا `login` را می‌فرستد؛ `front/next.config.ts` آن را به `user-service/api/auth/...` rewrite می‌کند.
2. DTO email را trim و lowercase و اعتبارسنجی می‌کند. Register پسورد را با bcrypt (۱۲ rounds) hash کرده و User را در جدول `User` ذخیره می‌کند.
3. ثبت‌نام یا login موفق به‌ترتیب `user.registered` یا `user.logged_in` را می‌فرستد. این رویدادها consumer business ندارند.
4. سرویس JWT با `sub`, `email`, `jti` و expiry امضا می‌کند؛ Front توکن را در sessionStorage با key `forma.accessToken` نگه می‌دارد.
5. درخواست‌های محافظت‌شده Bearer token را به backend می‌فرستند؛ هر backend خودش signature را با JWT_SECRET مشترک بررسی می‌کند.

**داده:** فقط `User` در register؛ login صرفاً read است. اگر broker هنگام publish در دسترس نباشد، پاسخ ممکن است fail شود با آنکه insert کاربر انجام شده است.

## ۲. ایجاد پروژه و workspace

1. UI، `POST /backend/projects` با `{name}` می‌زند؛ rewrite به project-manager.
2. `ProjectsService.create()` UUID و `project-UUID` می‌سازد، تنظیمات path را بررسی می‌کند، `Project(CREATING)` درج می‌کند.
3. starter template از `templates/sample-fronted` به workspace کپی می‌شود، بدون `node_modules`, `dist`, `.git`.
4. Transaction رابطه `ProjectUser` و وضعیت READY را ثبت می‌کند؛ `git init` در صورت وجود git تلاش می‌شود.
5. `project.created` منتشر و project summary به UI برمی‌گردد.

**جدول‌ها:** `Project`, `ProjectUser`. فایل‌های واقعی بیرون DB در workspace هستند. User row بررسی/ایجاد نمی‌شود و `ProjectUser.userId` FK ندارد.

## ۳. تولید سایت با prompt و نمایش preview

1. UI، `POST /backend/projects/:id/generations` با `{prompt}` را صدا می‌زند.
2. project-manager مالکیت را با `ProjectUser.userId` بررسی می‌کند، generation UUID تولید و event `ai.generation.requested.v1` را منتشر می‌کند؛ سپس Project را GENERATING می‌کند و `{generationId,status:"QUEUED"}` پاسخ می‌دهد.
3. RabbitMQ پیام را به `ai-generation.events` می‌رساند. consumer با فعال بودن `RABBITMQ_CONSUMER_ENABLED`، payload را validate می‌کند و رکورد `GenerationJob(QUEUED)` می‌سازد.
4. AI Generation task را آغاز می‌کند، job را RUNNING می‌کند و `generation.started` را انتشار می‌دهد. سپس GapCode CLI را با prompt در workspace مشترک اجرا می‌کند؛ stdout/stderr تا سقف config نگهداری می‌شود.
5. بعد از پایان subprocess، `GenerationJob` به COMPLETED/FAILED می‌رود و completion/failure event انتشار می‌یابد.
6. project-manager completion را می‌گیرد، Project را READY می‌کند، سپس `ProjectBuildService.build()` را فراخوانی می‌کند. این سرویس `npm install --no-audit --no-fund` اجرا می‌کند، dev script را با پورت آزاد اجرا و status/url/log را ذخیره می‌کند. در fail، وضعیت build/runtime و error ثبت می‌شود.
7. UI وضعیت را با GET generation و project endpoints poll می‌کند. Generation API job را بر اساس userId فیلتر می‌کند. Project preview URL به UI داده می‌شود و در iframe نمایش داده می‌شود.

**جدول‌ها:** Project، ProjectUser، GenerationJob. **رویدادها:** requested → started → completed/failed. **فایل‌ها:** GapCode روی workspace می‌نویسد؛ npm dependencies و dev server نیز همان‌جا اجرا می‌شوند.

```mermaid
sequenceDiagram
  actor User as کاربر
  participant FE as Next.js Frontend
  participant PM as project-manager
  participant DB as PostgreSQL
  participant MQ as RabbitMQ
  participant AI as ai-generation
  participant GC as GapCode
  participant NPM as npm و preview process
  User->>FE: ارسال prompt
  FE->>PM: POST /api/projects/:id/generations
  PM->>DB: تأیید مالکیت
  PM->>MQ: ai.generation.requested.v1
  PM->>DB: Project = GENERATING
  PM-->>FE: generationId و QUEUED
  MQ->>AI: تحویل درخواست
  AI->>DB: ایجاد GenerationJob
  AI-->>MQ: ACK (قبل از اتمام subprocess)
  AI->>DB: RUNNING
  AI->>GC: اجرای prompt در workspace
  GC-->>AI: exit code و خروجی
  AI->>DB: ذخیره نتیجه job
  AI->>MQ: completed یا failed
  MQ->>PM: نتیجه generation
  PM->>DB: READY یا FAILED
  opt موفق
    PM->>NPM: npm install، سپس اجرای dev server
    PM->>DB: ذخیره preview URL و runtime state
  end
  FE->>AI: GET /api/generations/:id (poll)
  AI-->>FE: وضعیت job
  FE->>PM: GET /api/projects/:id/preview (poll)
  PM-->>FE: previewUrl/runtimeStatus
```

## ۴. Build و preview دستی

کاربر می‌تواند `POST /api/projects/:id/build` را مستقل از generation اجرا کند. Project Manager مالکیت را بررسی می‌کند، runtime قبلی را در صورت لزوم نگه می‌دارد، نوع package manager را تشخیص می‌دهد (در عمل فقط npm مجاز است)، dev script را می‌خواهد، dependency install می‌کند و server را start می‌کند. start/stop/restart مسیرهای مستقیم HTTP هستند و event منتشر نمی‌کنند. پورت‌های پیش‌فرض 4100–4199 از DB و بررسی socket انتخاب می‌شوند. این بررسی بین چند instance اتمیک نیست؛ unique DB فقط برخورد را نهایی reject می‌کند.

README می‌گوید دکمه install/run preview را می‌توان بدون GapCode برای پروژه موجود اجرا کرد. Preview process در همان host/container با `spawn('npm', ...)` اجرا می‌شود؛ sandbox/container isolation در کد build service دیده نمی‌شود.

## ۵. حذف پروژه و دانلود

حذف: توقف process، path validation و `rm` workspace، حذف Project از DB (owner relation با cascade حذف می‌شود)، سپس `project.deleted`. GenerationJob با FK ندارد و cascade نمی‌شود. Download endpoint فایل‌های workspace را با archive stream به ZIP تبدیل می‌کند؛ این مسیر event یا جدول جدیدی ندارد.

## آنچه پیاده‌سازی نشده یا مرحله‌ای است

- login/session refresh، logout server-side، roles و email verification در کد دیده نمی‌شود.
- generation state از queue event ساخته می‌شود، نه از endpoint مستقل job creation.
- preview، local development mode است؛ build image، deploy، hosting دائمی و production sandbox در پروژه تعریف نشده‌اند.
- UI وضعیت را poll می‌کند؛ WebSocket/SSE یا push notification وجود ندارد.
- Queueing generation job در DB AI پس از delivery رخ می‌دهد؛ job از لحظه HTTP request در project-manager به‌صورت durable local record ثبت نمی‌شود.
