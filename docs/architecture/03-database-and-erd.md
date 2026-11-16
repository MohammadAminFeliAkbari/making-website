# ۳. معماری پایگاه داده و ERD

## پایگاه داده‌های واقعی

پیاده‌سازی فعلی فقط یک PostgreSQL database معرفی می‌کند. Prisma Client هر سه سرویس از `DATABASE_URL` واحد استفاده می‌کند (`prisma/schema.prisma` و `libs/database/src/prisma.service.ts`). tableها در schema و migrationهای `prisma/migrations/` تعریف شده‌اند. مدل مالکیت و job در همین database هستند، نه database مستقل هر سرویس.

## جدول‌ها و ستون‌ها

### `User`

| ستون | نوع در Prisma/PostgreSQL | قید و نقش |
|---|---|---|
| `id` | `String @db.Uuid` / UUID | Primary key؛ UUID تولیدشده در DB توسط Prisma |
| `email` | `String` / TEXT | اجباری و unique؛ login با email normalized |
| `passwordHash` | `String` / TEXT | اجباری؛ hash bcrypt، نه password خام |
| `createdAt` | `DateTime` / TIMESTAMP(3) | اجباری، default اکنون |
| `updatedAt` | `DateTime` / TIMESTAMP(3) | اجباری؛ به‌روزرسانی توسط Prisma `@updatedAt` |

Migration اول فقط primary key و unique index روی email ایجاد می‌کند.

### `Project`

| ستون | نوع | قید/معنا |
|---|---|---|
| `id` | UUID | Primary key؛ UUID توسط ProjectsService تولید می‌شود |
| `name` | TEXT | نام نمایشی پروژه |
| `folderName` | TEXT | unique؛ نام workspace مانند `project-<id>` |
| `status` | enum `ProjectStatus` | پیش‌فرض CREATING؛ CREATING, READY, FAILED, GENERATING |
| `createdAt`, `updatedAt` | TIMESTAMP(3) | زمان ایجاد و آخرین update |
| `buildStatus` | enum `BuildStatus` | پیش‌فرض PENDING؛ PENDING, INSTALLING, BUILDING, SUCCESS, FAILED |
| `runtimeStatus` | enum `RuntimeStatus` | پیش‌فرض STOPPED؛ STOPPED, STARTING, RUNNING, CRASHED, FAILED |
| `previewPort` | INTEGER? | nullable و unique؛ پورت رزروشده preview |
| `previewUrl` | TEXT? | URL قابل دسترسی مرورگر |
| `buildStartedAt`, `buildCompletedAt` | TIMESTAMP(3)? | شروع/پایان آخرین build |
| `lastBuildError` | TEXT? | آخرین خطای build یا runtime |
| `installStdout`, `installStderr` | TEXT? | خروجی نصب dependency |
| `installExitCode` | INTEGER? | کد پایان npm install |
| `buildStdout`, `buildStderr` | TEXT? | ستون‌های خروجی build؛ در جریان فعلی عمدتاً reset می‌شوند، اما process build مجزایی برای تولیدشان دیده نمی‌شود |
| `buildExitCode` | INTEGER? | ستون کد خروجی build؛ در مسیر موجود مقداردهی مشخصی ندارد |
| `runtimeLogs` | TEXT? | بافر log فرایند dev server |
| `runtimeStartedAt` | TIMESTAMP(3)? | زمان start موفق runtime |
| `runtimeProcessId` | INTEGER? | PID فرایند محلی dev server |
| `owner` | relation اختیاری به `ProjectUser` | به علت unique بودن `ProjectUser.projectId`، رابطه یک‌به‌یک |

قیدها: `id` primary key، `folderName` unique و `previewPort` unique nullable. هیچ index دیگری روی Project در migration/schema تعریف نشده است. migrationهای build/runtime ابتدا `runtimeContainerId` را افزودند و migration بعدی حذفش کرد؛ schema جاری آن را ندارد.

### `ProjectUser`

| ستون | نوع | قید/معنا |
|---|---|---|
| `id` | UUID | Primary key با default UUID |
| `projectId` | UUID | unique و FK به `Project.id`؛ مالکیت یک project |
| `userId` | UUID | user id منطقی؛ در migration FK به User ندارد |
| `createdAt` | TIMESTAMP(3) | زمان ثبت رابطه |
| `project` | relation | relation اجباری به Project؛ delete cascade و update cascade |

روی `userId` index وجود دارد. چون `projectId` unique است، هر Project حداکثر یک owner relation دارد. user می‌تواند چندین Project داشته باشد، اما این رابطه در Prisma با User relation نشده است؛ الگوی واقعی یک‌به‌چند از طریق `ProjectUser.userId` و query شرطی است، بدون FK تضمین‌شده.

### `GenerationJob`

| ستون | نوع | قید/معنا |
|---|---|---|
| `id` | UUID | Primary key؛ برابر generationId ساخته‌شده در Project Manager |
| `projectId` | UUID | شناسه پروژه؛ FK تعریف نشده |
| `userId` | UUID | شناسه مالک در زمان درخواست؛ FK تعریف نشده |
| `prompt` | TEXT | prompt کاربر |
| `status` | enum `GenerationJobStatus` | پیش‌فرض QUEUED؛ QUEUED, RUNNING, COMPLETED, FAILED |
| `stdout`, `stderr` | TEXT? | خروجی محدودشده و خطا |
| `exitCode` | INTEGER? | exit code فرایند GapCode |
| `startedAt`, `completedAt` | TIMESTAMP(3)? | زمان شروع/پایان |
| `createdAt`, `updatedAt` | TIMESTAMP(3) | زمان ایجاد و آخرین update |

Indexهای مرکب: `(userId, createdAt)` برای فهرست jobهای کاربر و `(projectId,status)` برای query بر اساس پروژه و وضعیت. Foreign key به Project/User وجود ندارد؛ بنابراین حذف User/Project به‌تنهایی تضمین referential integrity برای GenerationJob نمی‌دهد.

## روابط، cardinality و رفتار حذف

```mermaid
erDiagram
  PROJECT ||--o| PROJECT_USER : "owner relation"
  USER ||..o{ PROJECT_USER : "userId منطقی، بدون FK"
  PROJECT ||..o{ GENERATION_JOB : "projectId منطقی، بدون FK"
  USER ||..o{ GENERATION_JOB : "userId منطقی، بدون FK"
  USER {
    uuid id PK
    string email UK
    string passwordHash
    datetime createdAt
    datetime updatedAt
  }
  PROJECT {
    uuid id PK
    string name
    string folderName UK
    enum status
    enum buildStatus
    enum runtimeStatus
    int previewPort UK
  }
  PROJECT_USER {
    uuid id PK
    uuid projectId FK_UK
    uuid userId
    datetime createdAt
  }
  GENERATION_JOB {
    uuid id PK
    uuid projectId
    uuid userId
    string prompt
    enum status
  }
```

در ERD خط پیوسته تنها رابطه واقعی FK در DB است. خط dotted برای association منطقی است و constraint ندارد.

| والد → فرزند | Cardinality | دلیل و delete/update |
|---|---|---|
| Project → ProjectUser | یک Project به صفر یا یک owner row؛ هر owner row دقیقاً یک Project | `ProjectUser.projectId` unique و FK است. حذف Project، owner row را `CASCADE` حذف می‌کند؛ update کلید نیز `CASCADE` است. |
| User → ProjectUser | از دید business یک User به چند owner row؛ در DB enforced نیست | `ProjectUser.userId` فقط UUID و دارای index است، FK نیست؛ حذف/تغییر User خودکار ProjectUser را حذف/اصلاح نمی‌کند. |
| Project → GenerationJob | از دید business یک Project به چند job؛ در DB enforced نیست | `GenerationJob.projectId` FK نیست؛ حذف پروژه cleanup صریح job را اجرا نمی‌کند. |
| User → GenerationJob | از دید business یک User به چند job؛ در DB enforced نیست | `GenerationJob.userId` FK نیست؛ حذف User orphan ایجاد می‌کند. |

رابطه many-to-many واقعی در schema وجود ندارد. مدل ProjectUser با unique projectId به association یک‌به‌یک project/owner محدود شده است، نه جدول عضویت عمومی چندکاربره.

## چگونگی پشتیبانی schema از منطق business

شناسه‌های UUID در API و message قابل انتقال‌اند. statusهای enum چرخه پروژه، build، runtime و generation را جدا می‌کنند. `ProjectUser` امکان query مالکیت و جلوگیری از دسترسی کاربر دیگر را می‌دهد، و `GenerationJob` تاریخچه prompt، خروجی و وضعیت را نگه می‌دارد. unique email، folder و port برخوردهای رایج را محدود می‌کند. در عوض، نبود FK برای `userId`/`projectId` در دو جدول مالکیت و job، صحت رابطه را به منطق application واگذار کرده است.

منابع: `prisma/schema.prisma`؛ migrationهای `20261109000000_init_users`، `20261109123427_init_project_manager`، `20261109124323_add_generation_jobs`، `20261109130000_project_build_runtime`، `20261109140000_runtime_process_id` و `20261109150000_remove_container_runtime_column`.
