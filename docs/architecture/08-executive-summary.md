# ۸. خلاصه اجرایی برای یادگیری و ارائه

## خلاصه معماری

این پروژه یک monorepo از سه برنامه NestJS است: user-service برای ثبت‌نام/JWT، project-manager برای workspace و preview پروژه، و ai-generation برای اجرای GapCode. Next.js frontend از مسیرهای rewrite شده با HTTP به backendها وصل می‌شود. سرویس‌ها برای eventها از RabbitMQ topic exchange استفاده می‌کنند و هر سه با Prisma به یک PostgreSQL مشترک متصل‌اند. Docker Compose فقط PostgreSQL و RabbitMQ را بالا می‌آورد؛ backend، frontend و GapCode در Compose نیستند. workspace نیز فایل‌سیستم محلی مشترک مورد انتظار دو backend است.

جریان شاخص، prompt کاربر است: project-manager رویداد درخواست generation می‌فرستد؛ ai-generation آن را مصرف و GapCode را اجرا می‌کند؛ سپس completion/failure event می‌فرستد؛ project-manager وضعیت را به‌روز می‌کند و در موفقیت dependencyها را نصب و preview server را اجرا می‌کند. Front با REST polling وضعیت generation و preview را می‌خواند.

## جدول سرویس‌ها

| سرویس/جزء | نقش | DB | ارتباط مهم |
|---|---|---|---|
| user-service | ثبت‌نام، login، JWT، profile | PostgreSQL مشترک، جدول User | HTTP؛ انتشار event احراز هویت؛ مشاهده log رویداد project.created |
| project-manager | پروژه/مالکیت، template، generation request، download، build/runtime | PostgreSQL مشترک و filesystem workspace | HTTP؛ publish/consume از RabbitMQ؛ اجرای npm محلی |
| ai-generation | generation job و اجرای GapCode | PostgreSQL مشترک | HTTP برای خواندن؛ مصرف requested و انتشار lifecycle events |
| Frontend | UI و proxy به backend | ندارد | HTTP rewrite؛ polling |
| RabbitMQ | broker event | volume مستقل | AMQP، exchange topic و سه queue |
| PostgreSQL | ذخیره ماندگار | خودِ DB | Prisma از سه backend |

## جدول مدل‌ها/جدول‌های DB

| جدول | هدف | نکته رابطه‌ای/index |
|---|---|---|
| `User` | هویت، email و passwordHash | PK UUID؛ email unique |
| `Project` | metadata پروژه و stateهای build/runtime | PK UUID؛ folderName و previewPort unique |
| `ProjectUser` | مالک یک پروژه | FK واقعی projectId با cascade؛ projectId unique؛ userId فقط index و بدون FK |
| `GenerationJob` | prompt، وضعیت و خروجی ابزار generation | PK UUID؛ indexهای userId+createdAt و projectId+status؛ FK ندارد |

جزئیات همه ستون‌ها، enumها و ERD در [فصل پایگاه داده](03-database-and-erd.md) است.

## جدول رویدادهای واقعی

| Event | Producer | Consumer مؤثر |
|---|---|---|
| `user.registered` | user-service | ندارد |
| `user.logged_in` | user-service | ندارد |
| `project.created` | project-manager | user-service فقط log می‌کند |
| `project.deleted` | project-manager | ندارد |
| `ai.generation.requested.v1` | project-manager | ai-generation، ایجاد job و اجرای GapCode |
| `generation.started` | ai-generation | ندارد |
| `generation.completed` | ai-generation | project-manager، READY و build/preview |
| `generation.failed` | ai-generation | project-manager، FAILED |

`users.user.created.v1` در constantها تعریف شده ولی publish نمی‌شود. همه queueها با `#` تمام routing keyها را دریافت می‌کنند؛ callbackهای سرویس، eventهای مورد نظر را جدا می‌کنند.

## Broker به زبان ساده

Producer یک envelope JSON را با routing key برابر نام event به exchange می‌دهد. RabbitMQ آن را به queueهای bind شده می‌فرستد. Consumer بعد از handler موفق ACK می‌دهد. در پیاده‌سازی حاضر، handler شکست‌خورده NACK با `requeue=false` می‌دهد و retry/DLQ در repository تنظیم نشده است. همچنین درخواست generation پیش از اتمام GapCode ACK می‌شود، چون اجرای subprocess fire-and-forget است؛ بنابراین persistent message به‌تنهایی تضمین پایان کار را نمی‌دهد.

## نکات کلیدی برای ارائه فنی/مصاحبه

1. **Monorepo و microserviceها یکی نیستند:** کد سه app را جدا تعریف می‌کند، ولی Compose/deployment و DB آن‌ها مستقل نیست.
2. **ارتباط synchronous در برابر asynchronous:** UI به APIها REST می‌زند؛ generation lifecycle از RabbitMQ عبور می‌کند.
3. **Database-per-service وجود ندارد:** سه سرویس به یک schema/database مشترک دسترسی دارند؛ بخشی از relationها در SQL FK ندارند.
4. **Event contract و event implementation متفاوت‌اند:** constant تعریف‌شده الزاماً publisher/consumer ندارد؛ باید محل فراخوانی publish و handler را پیدا کرد.
5. **RabbitMQ durability با workflow durability برابر نیست:** persistent message و publisher confirm وجود دارند، اما outbox، retry، DLQ و idempotency کامل وجود ندارند.
6. **ACK boundary مهم است:** پیام درخواست پس از ثبت job و شروع asynchronous اجرا ACK می‌شود، نه پس از تکمیل GapCode.
7. **AI و preview ابزارهای process محلی‌اند:** GapCode و npm به‌صورت child process اجرا می‌شوند؛ container sandbox در کد/Compose حاضر نیست.
8. **مالکیت و احراز هویت:** JWT در هر سرویس محلی verify می‌شود؛ Project Manager برای عملیات پروژه ownership را از ProjectUser بررسی می‌کند.
9. **مشترک بودن فایل‌سیستم یک coupling عملیاتی است:** PM template/workspace را می‌سازد و AI همان path را لازم دارد.
10. **برای معرفی بلوغ معماری، محدودیت‌ها را دقیق بیان کنید:** retry/DLQ، outbox، distributed locking، observability کامل، DBهای مستقل و production isolation هنوز پیاده نشده‌اند.

## نقشه مطالعه کد

- سرویس‌ها و bootstrap: `nest-cli.json`, `apps/*/src/main.ts`, `apps/*/src/app.module.ts`.
- event contract/transport: `libs/common/src/contracts/*`, `libs/messaging/src/rabbitmq-event-bus.service.ts`.
- schema/migrations: `prisma/schema.prisma`, `prisma/migrations/*`.
- workflows: `apps/project-manager/src/projects/projects.service.ts`, `project-build.service.ts`, `apps/ai-generation/src/generation/generation.service.ts`.
- frontend routing/API: `front/next.config.ts`, `front/lib/api.ts`.
- infrastructure: `docker-compose.yml`, راهنمای اجرای محلی در `README.md`.
