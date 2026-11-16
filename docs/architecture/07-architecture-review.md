# ۷. بازبینی معماری و ریسک‌های مشاهده‌شده

این فصل یافته‌هایی را که مستقیماً از کد/تنظیمات قابل مشاهده‌اند از پیشنهادهای بهبود جدا می‌کند. موارد امنیتی با توجه به اینکه README اجرای محلی preview را برای پروژه trusted معرفی می‌کند، در بافت همان implementation سنجیده شده‌اند.

## مسائل واقعی در پیاده‌سازی فعلی

| موضوع | شواهد و اثر |
|---|---|
| یک DB مشترک برای سه سرویس | همه `DatabaseModule` واحد و Prisma schema مشترک دارند. deploy یا credential مستقل DB-per-service تعریف نشده؛ تغییر schema و دسترسی runtime میان bounded contextها مشترک است. |
| عدم atomicity بین DB و RabbitMQ | در create/generate/delete و finish، DB و publish در عملیات جدا انجام می‌شوند. outbox/saga وجود ندارد؛ می‌تواند وضعیت DB و رویداد از هم جدا شود. مثال: generation event قبل از Project=GENERATING منتشر می‌شود. |
| ACK زودهنگام generation request | `GenerationService.receive()` fire-and-forget اجرا را آغاز می‌کند و resolve می‌شود؛ wrapper سپس ACK می‌کند، پیش از اتمام GapCode و ثبت نتیجه. restart پس از ACK می‌تواند generation را در حالت RUNNING/بدون نتیجه رها کند. |
| خطاهای async بدون recovery مشخص | `void this.execute(...).finally(...)` rejection handler برای خطای احتمالی execute ندارد. خطای publish/update در مسیر async می‌تواند به rejection unhandled برسد؛ هیچ recovery job برای QUEUED/RUNNING در startup نیست. |
| پیام‌های handler failure حذف می‌شوند | `nack(message,false,false)` requeue را خاموش می‌کند. در repository DLX/DLQ یا retry تنظیم نشده؛ خطای transient در DB یا build result را از دست می‌دهد. |
| همه eventها به همه queueها route می‌شوند | هر queue با `#` bind شده؛ consumerها بعداً filter می‌کنند. موجب traffic و دریافت بی‌مصرف می‌شود و به‌تنهایی security boundary نیست. |
| consumer flag پیش‌فرض خاموش | default در هر consumer `false` است؛ Compose backendها را اجرا نمی‌کند و `.env.example` در فهرست فایل‌های موجود دیده نشد. جریان event خودکار بدون تنظیم صریح اجرا نخواهد شد. |
| database ownership/foreign key ناقص | `ProjectUser.userId`, `GenerationJob.userId`, `GenerationJob.projectId` FK ندارند. پروژه حذف‌شده می‌تواند job یتیم بگذارد؛ user حذف‌شده نیز association/job را پاک نمی‌کند. |
| preview process state محلی است | child process map و port set حافظه‌ای و وابسته به instance هستند. PID در DB نگهداری می‌شود، اما process manager توزیع‌شده یا process group supervision نیست. چند replica نمی‌توانند runtimeها را به‌درستی هماهنگ کنند. |
| ریسک اجرای کد پروژه | `npm install` lifecycle script و `npm run dev` روی backend host با محیط محدود اما بدون container/sandbox اجرا می‌شوند. README صریحاً این روش را برای پروژه trusted و local testing می‌داند؛ برای ورودی غیرقابل اعتماد مرز ایزولاسیون کافی در کد دیده نمی‌شود. |
| shared filesystem میان PM و AI | PM workspace را می‌سازد و AI مستقیماً مسیر محلی متناظر را مصرف می‌کند. استقرار جداگانه بدون shared volume یکسان کار نمی‌کند؛ Compose volume برای workspace ندارد. |
| RabbitMQ URL پیش‌فرض با compose هماهنگ نیست | compose کاربر/password سفارشی دارد، ولی fallback کد `amqp://localhost:5672` credential ندارد. اتصال موفق مستلزم env مناسب و در غیر این صورت با credentials default broker سازگار نیست. |
| وصل‌شدن RabbitMQ و reconnect | `getChannel()` اتصال اولیه را cache می‌کند؛ reconnect/backoff یا recreate channel پس از disconnect وجود ندارد. خرابی broker می‌تواند publish/consumer را متوقف کند. |
| پیام بدون queue الزاماً تشخیص داده نمی‌شود | `publish()` گزینه `mandatory` یا return handler ندارد. اگر هیچ queueای bind نباشد، producer confirm گرفتن را با route شدن واقعی اشتباه نگیرد. |
| generation در چند replica serialize نمی‌شود | `activeProjects` فقط Set محلی process است. دو replica می‌توانند برای یک project همزمان GapCode اجرا کنند. در یک process، تکرار همزمان درخواست در حین insert هم محدودیت DB برای project فعال ندارد؛ guard پس از insert است. |
| پاسخ HTTP می‌تواند قبل از status update شکست بخورد | `generate()` ابتدا publish می‌کند و سپس Project را GENERATING می‌کند؛ event consumer سریع ممکن است completion را قبل از status update پردازش کند و ترتیب state ناهمخوان شود. |
| ownership حق دسترسی به workspace را در زمان generation مجدداً کنترل نمی‌کند | Project Manager هنگام درخواست مالکیت را چک می‌کند. AI payload را از نظر UUID/prompt/folder validate می‌کند، اما در `receive()` وجود Project، ارتباط userId با owner، یا state پروژه را از DB تأیید نمی‌کند. |
| logging/observability محدود | Nest Logger و console startup log وجود دارد، ولی metrics, tracing, structured correlation propagation, dashboards, alerts و health probe وابستگی DB/RabbitMQ را بررسی نمی‌کنند. Health endpoint فقط `{status:"ok"}` می‌دهد. |
| logs و output در جدول‌های مشترک ذخیره می‌شوند | generation خروجی تا پیش‌فرض 200,000 کاراکتر و runtime buffer تا 180,000 کاراکتر است؛ با تعداد پروژه بالا رشد storage و هزینه query محتمل است. retention/cleanup مشخص نیست. |
| `generation.started` مصرف‌کننده ندارد | تولید می‌شود ولی consumer موجودی آن را پردازش نمی‌کند؛ برای UI وضعیت از DB polling استفاده می‌شود. event صرفاً برای مصرف‌کننده آینده یا مشاهده logهاست. |
| نام EventTypes با publisherها کامل هم‌خوان نیست | `userCreated` تعریف شده ولی استفاده نمی‌شود؛ `user.registered` و `user.logged_in` string literal هستند. نسخه‌گذاری فقط در بخشی از نام‌ها رعایت شده است. |

## توصیه‌های متناسب با مقیاس پروژه

1. **برای قابل اتکا شدن event lifecycle:** outbox برای انتشار همراه commit و inbox/eventId برای dedupe consumerها اضافه شود. ابتدا این دو مسئله را حل می‌کنند بدون اینکه broker عوض شود.
2. **برای خطاهای گذرا:** retry محدود با backoff و DLQ برای پیام‌های poison، به‌همراه ابزار مشاهده/replay تعریف شود. پیام‌های دائماً نامعتبر را دوباره بی‌نهایت retry نکنید.
3. **برای generation job:** اجرای کار را تا commit رکورد durable نگه دارید و وضعیت RUNNING قدیمی را در startup reconcile کنید؛ ACK را با مرز پذیرش durable کار هماهنگ کنید.
4. **برای چند replica:** قفل/lease پایدار per project یا صف اختصاصی/partitioning لازم است؛ Set در حافظه فقط تک-process را پوشش می‌دهد.
5. **برای استقرار مستقل:** ابتدا workspace را به storage مشترک با قرارداد mount یا artifact/object storage تبدیل کنید؛ سپس ownership DB را مرحله‌ای جدا کنید. جداسازی database بدون حل shared filesystem کافی نیست.
6. **برای اجرای پروژه‌های کاربر:** preview/build را در workerهای ایزوله با resource limit و network policy اجرا کنید و host credentialها را در محیط پروژه قرار ندهید.
7. **برای امنیت config:** JWT secret و Rabbit credentials قوی/مخفی در deployment secret store بمانند؛ RabbitMQ در production با TLS و شبکه محدود ارائه شود. compose فعلی credentialهای توسعه ساده و پورت‌های publish شده دارد.
8. **برای مشاهده‌پذیری:** readiness وابستگی DB/Rabbit، correlationId در logها، metrics برای queue depth و failure، و event/job latency اضافه شود.
9. **برای مالکیت داده:** FKهای مناسب و رفتار delete مشخص شود؛ برای اتصال سرویس‌ها به DB مشترک، دسترسی query را با نقش‌های DB محدود کنید.

این‌ها توصیه‌اند؛ از این مستند نباید برداشت کرد که قابلیت‌هایی مانند DLQ، sandboxing یا outbox از قبل پیاده شده‌اند.
