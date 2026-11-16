# ۱. معماری کلی

## نمای کلی

این مخزن یک **NestJS monorepo** است که سه برنامه backend مستقل در `apps/` دارد: `user-service`، `project-manager` و `ai-generation`. هر کدام bootstrap، پورت و Swagger خود را دارند؛ با این حال، سرویس‌ها به‌صورت container یا deploy مستقل در Compose تعریف نشده‌اند. `package.json` آن‌ها را جداگانه build/start می‌کند. رابط کاربری Next.js در `front/` یک برنامه جدا است و rewriteهای Next درخواست‌های مرورگر را به سه backend هدایت می‌کنند.

`src/` ریشه نیز یک scaffold پیش‌فرض NestJS است، ولی `nest-cli.json` و scripts اصلی آن را به‌عنوان سرویس محصول build یا start نمی‌کنند. بنابراین در نمودار عملیاتی، آن را سرویس فعال معماری محصول حساب نمی‌کنیم.

```mermaid
flowchart LR
  Browser[مرورگر کاربر] -->|HTTP| Front[Next.js front :3000]
  Front -->|rewrite HTTP /backend/auth| User[user-service :3001]
  Front -->|rewrite HTTP /backend/projects| PM[project-manager :3002]
  Front -->|rewrite HTTP /backend/generations| AI[ai-generation :3003]
  User -->|Prisma / DATABASE_URL| DB[(PostgreSQL 16<br/>یک DB مشترک)]
  PM -->|Prisma / DATABASE_URL| DB
  AI -->|Prisma / DATABASE_URL| DB
  User -.->|AMQP events| Rabbit[(RabbitMQ 3.13<br/>topic exchange)]
  PM -.->|AMQP events| Rabbit
  AI -.->|AMQP events| Rabbit
  Rabbit -.->|queue subscriptions| User
  Rabbit -.->|queue subscriptions| PM
  Rabbit -.->|queue subscriptions| AI
  PM -->|فایل سیستم مشترک: workspace/template| FS[(Workspace و starter template)]
  AI -->|GapCode CLI subprocess| GapCode[GapCode executable / محیط بیرونی]
  PM -->|npm subprocess و preview port| Runtime[Development server پروژه‌های ساخته‌شده]
  Browser -->|iframe preview URL| Runtime
  Compose[Docker Compose] -.->|راه‌اندازی زیرساخت| DB
  Compose -.->|راه‌اندازی زیرساخت| Rabbit
```

خط پیوسته نشان‌دهنده ارتباط synchronous است؛ خط نقطه‌چین نشان‌دهنده messaging/event یا مدیریت زیرساخت است. سرویس‌ها برای APIهای business مستقیماً HTTP بین‌سرویسی صدا نمی‌زنند. فراخوانی API از Front به هر backend، HTTP synchronous است. ارتباط سرویس‌ها با RabbitMQ asynchronous است.

## سرویس‌ها و مسئولیت‌ها

| جزء | مسئولیت واقعی | فناوری/ارتباط |
|---|---|---|
| `user-service` | ثبت‌نام، login، JWT و پروفایل | NestJS، bcrypt، Prisma؛ HTTP و انتشار رویداد |
| `project-manager` | مالکیت و CRUD پروژه، کپی template، فایل‌های workspace، build/preview محلی و شروع generation | NestJS، Prisma، filesystem، `npm` subprocess، HTTP و RabbitMQ |
| `ai-generation` | دریافت درخواست generation، اجرای GapCode، ثبت وضعیت و خروجی job | NestJS، Prisma، `child_process.spawn`، RabbitMQ، API خواندن وضعیت |
| `front` | UI و proxy/rewrite درخواست‌ها به backend | Next.js، React؛ HTTP |
| PostgreSQL | ذخیره User، Project، ProjectUser و GenerationJob | PostgreSQL 16؛ یک `DATABASE_URL` مشترک |
| RabbitMQ | توزیع envelopeهای event میان queueها | RabbitMQ 3.13 management image، AMQP 0.10 client |

## جداسازی دیتابیس و فایل‌ها

در کد، هر سه سرویس `DatabaseModule` و `PrismaService` را وارد می‌کنند و Prisma schema واحد در `prisma/schema.prisma` استفاده می‌شود. این یعنی جداسازی منطقی بر اساس ماژول/مسئولیت وجود دارد، اما database-per-service یا مالکیت انحصاری schema نداریم. `ProjectUser.userId` و `GenerationJob.userId/projectId` در SQL فعلی foreign key ندارند.

فایل‌های پروژه در مسیر محلی `WORKSPACES_ROOT` و بر اساس `project-<uuid>` نگهداری می‌شوند. project-manager template واقع در `templates/sample-fronted` را کپی می‌کند. ai-generation نیز همان workspace را مستقیماً می‌خواند/می‌نویسد؛ در نتیجه اشتراک filesystem و یکسان بودن mount/path میان دو سرویس لازم است. Compose این mount یا backendها را تعریف نمی‌کند.

## Docker، Compose و broker

`docker-compose.yml` فقط دو زیرساخت را تعریف می‌کند: PostgreSQL با host port `5000` و RabbitMQ با `5672` و پنل مدیریت `15672`. volumeهای پایدار برای داده‌های هر دو سرویس دارند و healthcheck تعریف شده است. هیچ Dockerfile یا سرویس backend/frontend در Compose موجود نیست؛ پس Docker در وضعیت فعلی ابزار local infrastructure است، نه orchestration کامل microserviceها.

RabbitMQ ارتباط مستقیم producer و consumer را حذف می‌کند و درخواست generation و completion را از هم جدا می‌سازد. exchange در کد `website-builder.events` از نوع `topic` است. سه queue در زمان فعال بودن consumer ساخته می‌شود. جزئیات، محدودیت‌ها و delivery در [فصل RabbitMQ](05-rabbitmq-and-message-broker.md) آمده است.

## منابع برای ارائه

- `package.json`: scripts build/start و وابستگی‌ها.
- `nest-cli.json`: سه برنامه NestJS ثبت‌شده.
- `docker-compose.yml`: فقط زیرساخت‌های PostgreSQL و RabbitMQ.
- `front/next.config.ts`: مسیر rewrite به backendها.
- `apps/*/src/main.ts`: prefix `/api`، Swagger، پورت هر سرویس.
- `libs/database/src/prisma.service.ts` و `libs/messaging/src/rabbitmq-event-bus.service.ts`: اتصال مشترک DB و event bus.
