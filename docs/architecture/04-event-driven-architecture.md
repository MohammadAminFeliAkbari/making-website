# ۴. معماری رویدادمحور و فهرست رویدادها

## قرارداد و مسیر کلی

envelope در `libs/common/src/contracts/event.contract.ts` شامل `eventId`، `eventType`، `occurredAt`، `correlationId` و `payload` است. `createEvent()` در `libs/common/src/contracts/create-event.ts` دو UUID مستقل برای event و correlation تولید می‌کند و timestamp ISO می‌گذارد. `EventBusService.publish()` JSON envelope را روی exchange `website-builder.events` با routing key برابر `eventType` منتشر می‌کند.

```mermaid
flowchart LR
  PM[Project Manager] -->|ai.generation.requested.v1| Ex[(website-builder.events<br/>topic)]
  Ex -->|# binding| QAI[[ai-generation.events]]
  QAI --> AI[AI Generation]
  AI -->|generation.started / completed / failed| Ex
  Ex -->|# binding| QPM[[project-manager.events]]
  QPM --> PM
  PM -->|project.created / project.deleted| Ex
  Ex -->|# binding| QU[[user-service.events]]
  QU --> US[User Service: فقط log project.created]
  PM -->|user.registered / user.logged_in| Ex
```

هر queue با `#` به کل topic exchange bind می‌شود؛ یعنی routing key به‌تنهایی سرویس را فیلتر نمی‌کند و هر queue همه eventها را می‌گیرد، سپس callback فقط چند نوع را بررسی می‌کند. در صورت `RABBITMQ_CONSUMER_ENABLED` غیر از literal `true`، consumerهای هر سه سرویس خاموش می‌مانند.

## رویدادهایی که واقعاً publish می‌شوند

نمونه payloadها در زیر، ساختار واقعی با مقادیر نمونه‌اند؛ `eventId`, `occurredAt`, `correlationId` را `createEvent()` می‌سازد.

### `user.registered`

- **Producer/محل:** `user-service`, `apps/user-service/src/auth/auth.service.ts`, تابع `register()`، پس از insert موفق User و پیش از پاسخ HTTP.
- **شرط:** registration موفق؛ خطای unique یا DB پیش از انتشار متوقف می‌شود.
- **Payload:** `{ "userId":"…uuid…", "email":"person@example.com" }`.
- **Consumer:** هیچ consumerی این نوع را dispatch نمی‌کند. `user-service.events` فقط `project.created` را log می‌کند؛ queueهای دیگر نیز event را دریافت می‌کنند ولی callbackشان ignore می‌کند.
- **اثر/شکست:** User قبلاً ذخیره شده است. اگر publish شکست بخورد، درخواست register خطا می‌شود، ولی User باقی می‌ماند؛ outbox یا rollback توزیع‌شده وجود ندارد.

### `user.logged_in`

- **Producer/محل:** `AuthService.login()` در همان فایل، بعد از credential check موفق.
- **شرط:** email/password صحیح.
- **Payload:** `{ "userId":"…uuid…", "email":"person@example.com" }`.
- **Consumer/اثر:** هیچ handler اختصاصی؛ مصرف‌کننده‌ای برای audit/login ثبت نشده است.
- **شکست:** publish پیش از صدور token انجام می‌شود؛ اگر RabbitMQ قطع باشد login با خطا مواجه می‌شود، هرچند credential معتبر بوده است.

### `project.created`

- **Producer/محل:** `apps/project-manager/src/projects/projects.service.ts`, `create()` پس از ایجاد owner relation، READY کردن پروژه، تلاش `git init` و query مجدد.
- **شرط:** کل عملیات آماده‌سازی موفق؛ در catch، workspace پاک و Project در صورت امکان FAILED می‌شود.
- **Payload:** فیلدهای `safeProjectSelect` به‌علاوه `userId`؛ شامل id/name/folderName/status/build/runtime/preview/build timestamps/lastBuildError/createdAt/updatedAt و userId.
- **Consumer:** `apps/user-service/src/users/user-events.consumer.ts`؛ فقط log `Observed ...` و بدون DB side effect. دیگر queueها event را دریافت و ignore می‌کنند.
- **شکست:** پروژه قبلاً READY و فایل‌ها ساخته شده‌اند؛ خطای publish به caller می‌رسد، ولی catch در create فایل را حذف و status را FAILED می‌کند. جبران انتشار transactional نیست.

### `project.deleted`

- **Producer/محل:** `ProjectsService.delete()` پس از stop، پاک کردن workspace و حذف Project از DB.
- **شرط:** حذف موفق DB.
- **Payload:** `{ "projectId":"…uuid…", "userId":"…uuid…" }`.
- **Consumer:** handler اختصاصی ندارد؛ همه queueها ignore می‌کنند.
- **شکست:** حذف فایل و DB برگشت‌پذیر نیست؛ publish failure پاسخ API را fail می‌کند ولی حذف انجام‌شده باقی می‌ماند.

### `ai.generation.requested.v1`

- **Producer/محل:** `ProjectsService.generate()` پس از احراز مالکیت و پیش از update status GENERATING.
- **شرط:** project متعلق به کاربر باشد و prompt از validation controller عبور کند.
- **Payload واقعی:** `{ "generationId":"…uuid…", "projectId":"…uuid…", "userId":"…uuid…", "prompt":"Create a portfolio", "folderName":"project-…uuid…" }`.
- **Consumer:** `apps/ai-generation/src/generation/generation-events.consumer.ts`, queue `ai-generation.events`; با eventType برابر به `GenerationService.receive()` می‌دهد.
- **اثر:** اعتبارسنجی payload، insert QUEUED در `GenerationJob`، سپس شروع asynchronous process و تغییر RUNNING.
- **شکست:** خطای handler باعث `nack(requeue=false)` و discard می‌شود؛ retry/DLQ تعریف نشده. payload نامعتبر به‌صورت silent return می‌شود و wrapper آن را ACK می‌کند. تکرار شناسه، خطای unique P2002 را duplicate تلقی و return می‌کند.

### `generation.started`

- **Producer/محل:** `GenerationService.execute()` بعد از update job به RUNNING و پیش از spawn GapCode.
- **شرط:** request معتبر و job insert شده؛ workspace path نیز باید بررسی را بگذراند.
- **Payload:** `{generationId,projectId,userId,status:"RUNNING",startedAt}`.
- **Consumer:** consumerهای موجود event را ignore می‌کنند (project-manager فقط completed/failed را dispatch می‌کند).
- **اثر/شکست:** هیچ consumer DB دیگری ندارد. publish failure در اجرای fire-and-forget reject می‌شود و ممکن است کار به spawn نرسد؛ مدیریت rejection در محل `void this.execute()` نیست.

### `generation.completed`

- **Producer/محل:** `GenerationService.finish()` پس از update job با COMPLETED، exitCode برابر صفر.
- **شرط:** process با exit code صفر بسته شود.
- **Payload:** `{generationId,projectId,userId,status:"COMPLETED",exitCode,startedAt,completedAt}`.
- **Consumer:** `apps/project-manager/src/projects/project-events.consumer.ts`؛ ابتدا `ProjectsService.handleGenerationEvent()` پروژه را READY می‌کند، سپس در صورت وجود projectId و userId، `ProjectBuildService.build()` را اجرا می‌کند.
- **Side effect:** Project DB update؛ سپس `npm install`، statusهای build/runtime، logها و port/url در Project، اجرای dev server محلی.
- **شکست:** اگر DB update یا build در handler throw کند، پیام NACK بدون requeue و discard می‌شود؛ job قبلاً COMPLETED می‌ماند و پروژه ممکن است READY شده اما build نشود.

### `generation.failed`

- **Producer/محل:** همان `finish()` وقتی exitCode برابر صفر نیست، از جمله timeout/errorهایی که به finish برسند.
- **شرط:** process exit ناموفق.
- **Payload:** همان ساختار با `status:"FAILED"` و exitCode.
- **Consumer:** project-manager؛ پروژه را FAILED می‌کند و build اجرا نمی‌کند.
- **اثر/شکست:** GenerationJob حاوی stdout/stderr/exitCode می‌شود؛ event handler در صورت موفقیت فقط پروژه را update می‌کند. NACK بدون requeue موجب حذف پیام می‌شود.

## نام‌های تعریف‌شده ولی publish نشده

`EventTypes.userCreated = users.user.created.v1` در قرارداد تعریف است اما هیچ محل publish/consume ندارد. `projectCreated`, `projectDeleted`, `generationRequested` با string واقعی هم‌خوان‌اند، ولی auth eventها (`user.registered`, `user.logged_in`) اصلاً در `EventTypes` نیستند. قرارداد comment از الگوی versioned نام می‌گوید، اما اکثر eventها version ندارند. بنابراین صرف وجود event constant اثبات implementation نیست.

## Sequence واقعی درخواست generation

```mermaid
sequenceDiagram
  participant UI as Frontend
  participant PM as Project Manager
  participant DB as PostgreSQL مشترک
  participant RMQ as RabbitMQ
  participant AI as AI Generation
  participant GC as GapCode CLI
  UI->>PM: POST /api/projects/:id/generations {prompt}
  PM->>DB: بررسی مالکیت پروژه
  PM->>RMQ: publish ai.generation.requested.v1
  PM->>DB: Project.status = GENERATING
  PM-->>UI: {generationId, status: QUEUED}
  RMQ->>AI: تحویل به ai-generation.events
  AI->>DB: insert GenerationJob(QUEUED)
  AI-->>RMQ: ACK پس از پایان receive (پیش از اتمام GapCode)
  AI->>DB: status = RUNNING
  AI->>RMQ: generation.started
  AI->>GC: spawn GapCode در workspace
  GC-->>AI: exit code و stdout/stderr
  AI->>DB: job COMPLETED یا FAILED
  AI->>RMQ: generation.completed یا generation.failed
  RMQ->>PM: تحویل به project-manager.events
  PM->>DB: project READY یا FAILED
  opt generation.completed
    PM->>PM: npm install و شروع preview server
    PM->>DB: build/runtime status و previewUrl
  end
  UI->>AI: GET /api/generations/:id (polling)
  AI->>DB: خواندن job بر اساس userId
  AI-->>UI: وضعیت و خروجی job
```

نکته ACK در نمودار مهم است: `receive()` پس از شروع `execute()` بدون await روی process برمی‌گردد. پس از آن wrapper پیام را ACK می‌کند، قبل از اینکه GapCode یا publish نتیجه تمام شود.
