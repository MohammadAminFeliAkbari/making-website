# ۲. بررسی عمیق سرویس‌ها

تمام مسیرهای HTTP در این فصل prefix سراسری `/api` دارند (`apps/*/src/main.ts`). APIهای business به‌جز health با `JwtAuthGuard` محافظت می‌شوند. auth مشترک JWT را به‌صورت محلی در هر سرویس verify می‌کند؛ تماس synchronous به user-service برای اعتبارسنجی token انجام نمی‌شود.

## user-service

**هدف:** هویت کاربر، ذخیره credential و صدور JWT. ماژول‌ها در `apps/user-service/src/app.module.ts` شامل auth، users، health، database، messaging و shared auth هستند. Controller در `auth/auth.controller.ts` و منطق در `auth/auth.service.ts` قرار دارد. پسورد با bcrypt و ۱۲ round hash می‌شود؛ `SafeUser` هرگز `passwordHash` را برنمی‌گرداند. `JwtAuthGuard` از shared `JWT_SECRET` برای verify استفاده می‌کند.

| متد و URL | ورودی | پاسخ/رفتار |
|---|---|---|
| `POST /api/auth/register` | JSON `{email, password}`؛ email معتبر، password حداقل ۸ نویسه؛ trim/lowercase | `201 {accessToken, user:{id,email,createdAt,updatedAt}}`; duplicate email برابر 409 |
| `POST /api/auth/login` | JSON `{email,password}` | `200 {accessToken,user}`؛ credential نامعتبر 401 |
| `GET /api/auth/me` | `Authorization: Bearer <JWT>` | پروفایل امن؛ token نامعتبر یا user حذف‌شده 401 |
| `GET /api/health` | ندارد | `{status:"ok",service:"user-service",timestamp}` |

ذخیره‌سازی فقط روی مدل `User` انجام می‌شود. ثبت‌نام پس از insert رویداد `user.registered`، و login موفق رویداد `user.logged_in` منتشر می‌کند. consumer این سرویس فقط `project.created` را log می‌کند و DB را تغییر نمی‌دهد. user-service هیچ HTTP call به سرویس دیگری ندارد.

## project-manager

**هدف:** چرخه عمر پروژه و workspace، درخواست AI، build و اجرای preview. اجزای اصلی: `ProjectsController`, `ProjectsService`, `ProjectBuildService`, `ProjectDownloadService`, `ProjectEventsConsumer`. `ProjectBuildService` در خود process با `npm` child processها کار می‌کند؛ این یک build worker/container جدا نیست.

| متد و URL | ورودی | پاسخ/رفتار |
|---|---|---|
| `POST /api/projects` | `{name}` (۱ تا ۱۰۰ نویسه) | رکورد Project، مالکیت، template copy و پاسخ project خلاصه |
| `GET /api/projects` | بدون body | لیست پروژه‌های متعلق به کاربر |
| `GET /api/projects/:projectId` | UUID path | پروژه متعلق به کاربر؛ ناموجود/غیرمالک 404 |
| `DELETE /api/projects/:projectId` | UUID path | توقف preview، حذف workspace و DB، سپس `{id,deleted:true}` |
| `GET /api/projects/:projectId/download` | UUID path | stream فایل ZIP، `application/zip` |
| `POST /api/projects/:projectId/generations` | `{prompt}` (۱ تا ۴۰۰۰ نویسه) | `{generationId,status:"QUEUED"}`؛ event را منتشر می‌کند |
| `POST /api/projects/:projectId/build` | UUID path | نصب dependency و start preview؛ status/build details |
| `POST /api/projects/:projectId/start` | UUID path | شروع preview موجود، نیازمند build موفق |
| `POST /api/projects/:projectId/stop` | UUID path | `{projectId,runtimeStatus:"STOPPED"}` |
| `POST /api/projects/:projectId/restart` | UUID path | stop سپس start |
| `GET /api/projects/:projectId/preview` | UUID path | وضعیت build/runtime و `previewUrl` |
| `GET /api/projects/:projectId/runtime` | UUID path | همان view وضعیت preview |
| `GET /api/projects/:projectId/logs` | UUID path | install/build/runtime output و آخرین خطا |
| `GET /api/health` | ندارد | health response |

ایجاد پروژه: UUID، `folderName=project-UUID`، insert با `CREATING`، کپی starter template (حذف `node_modules`, `dist`, `.git` از کپی)، transaction ساخت ProjectUser و READY، تلاش اختیاری `git init`، سپس `project.created`. حذف پروژه process را متوقف، filesystem را حذف، رکورد Project را delete و `project.deleted` منتشر می‌کند. درخواست generation با مالکیت بررسی می‌شود، `ai.generation.requested.v1` را publish می‌کند و Project را به GENERATING می‌برد.

در completion/failure، consumer وضعیت Project را READY/FAILED می‌کند. در completion با `userId` موجود، همان consumer `build()` را صدا می‌زند تا `npm install` و dev server را اجرا کند. APIهای build و preview صرفاً synchronous به خود process هستند و event تولید نمی‌کنند. preview port به‌طور پیش‌فرض 4100–4199 انتخاب می‌شود. project-manager هیچ HTTP call به user-service یا ai-generation ندارد؛ رویدادهای RabbitMQ مرز ارتباط‌اند.

## ai-generation

**هدف:** اجرای prompt با ابزار خارجی GapCode و پیگیری job. `GenerationController` فقط خواندن job را فراهم می‌کند؛ ایجاد job از endpoint انجام نمی‌شود، بلکه consumer event را دریافت می‌کند. `GenerationService.receive()` رکورد QUEUED می‌سازد و اجرای فرایند را به‌صورت fire-and-forget (`void this.execute`) آغاز می‌کند. subprocess با `shell:false` اجرا می‌شود و محدودیت timeout و output buffer دارد.

| متد و URL | ورودی | پاسخ/رفتار |
|---|---|---|
| `GET /api/generations?projectId=&skip=0&take=20` | query اختیاری؛ take بین ۱ تا ۱۰۰ clamp می‌شود | jobهای متعلق به کاربر، جدیدترین اول |
| `GET /api/generations/:generationId` | UUID path | job متعلق به کاربر؛ در غیر این صورت 404 |
| `GET /api/health` | ندارد | health response |

jobها در `GenerationJob` ذخیره می‌شوند. consumer queue `ai-generation.events` فقط `ai.generation.requested.v1` را به `receive()` می‌دهد. اجرای موفق/ناموفق `generation.started` و یکی از `generation.completed`/`generation.failed` را منتشر می‌کند. سرویس با `GAPCODE_BIN` (پیش‌فرض `gapcode`)، `WORKSPACES_ROOT`، `GAPCODE_TIMEOUT_MS` و `GAPCODE_MAX_OUTPUT_CHARS` پیکربندی می‌شود. سرویس HTTP call بیرونی ندارد؛ ابزار خارجی از طریق process اجرا می‌شود.

## جزئیات مشترک و مرز مسئولیت

- هر سرویس PrismaClient مستقل در process خودش می‌سازد، اما به یک schema/database وصل است (`libs/database`).
- سه برنامه AuthModule مشترک را import کرده‌اند؛ secret و expiry باید میان سرویس‌ها هماهنگ باشد.
- `libs/messaging` یک event bus مشترک در کد است، نه broker اختصاصی هر سرویس.
- جداسازی مسئولیت در سطح app/module وجود دارد؛ جداسازی استقرار، schema و filesystem در Compose پیاده نشده است.
- نام‌گذاری کلاس/پوشه `Project Manager` به معنی سرویس خارجی یا container جداگانه نیست؛ یک برنامه NestJS است.
