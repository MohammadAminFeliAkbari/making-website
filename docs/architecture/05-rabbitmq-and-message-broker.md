# ۵. RabbitMQ و Message Broker

## Message Broker در این پروژه

Message Broker یک واسطه است که producer پیام را به exchange می‌دهد و exchange آن را طبق binding به queueها route می‌کند؛ producer لازم نیست consumer را مستقیم صدا بزند یا هنگام publish آنلاین بودن آن را بداند. در این پروژه RabbitMQ برای جدا کردن Project Manager از اجرای طولانی generation و برای بازگرداندن نتیجه generation به Project Manager استفاده می‌شود.

زیرساخت در `docker-compose.yml` از image `rabbitmq:3.13-management-alpine`، داده persistent در volume و پورت AMQP برابر 5672 استفاده می‌کند. کد `libs/messaging/src/rabbitmq-event-bus.service.ts` با `amqplib` به URL پیش‌فرض `amqp://localhost:5672` وصل می‌شود؛ compose credential برابر `website_builder` است، پس URL محیط باید credentials را نیز داشته باشد. پنل مدیریت 15672 است.

## پیاده‌سازی مفاهیم

| مفهوم | پیاده‌سازی در همین پروژه |
|---|---|
| Exchange | `website-builder.events`، نوع `topic`، durable؛ هنگام ساخت channel با `assertExchange` ایجاد/تأیید می‌شود. |
| Queue | `user-service.events`, `project-manager.events`, `ai-generation.events`؛ هر consumer در startup با `assertQueue(... durable:true)` ایجاد می‌کند. |
| Routing key | دقیقاً `event.eventType`، مانند `ai.generation.requested.v1`. |
| Binding | هر سه queue با `#` bind می‌شوند؛ هر سه همه routing keyها را match می‌کنند. فیلتر نوع event داخل callback انجام می‌شود. |
| Publish confirm | `createConfirmChannel` و `waitForConfirms()`؛ producer منتظر confirm broker می‌ماند. نتیجهٔ publish boolean بررسی نمی‌شود و confirm به معنای انجام business processing نیست. |
| Persistent message | `persistent:true` و queue/exchange durable؛ broker می‌تواند پیام را در restart حفظ کند، با اتکا به تنظیمات/volume. |
| ACK | handler اگر resolve شود، `ack(message)`؛ اگر throw کند، `nack(message,false,false)`. |
| Prefetch | `prefetch(10)` روی channel؛ سقف پیام‌های unacked تحویلی به consumer را محدود می‌کند. |
| Consumer فعال‌سازی | تنها وقتی `RABBITMQ_CONSUMER_ENABLED=true`; در غیر این صورت listener ساخته نمی‌شود. |
| DLX / DLQ | در کد/Compose تعریف نشده؛ NACK با requeue=false پیام را برای queue حذف می‌کند مگر broker policy خارجی تنظیم شده باشد که در مخزن نشانی ندارد. |
| Retry | backoff، retry count، delayed retry یا republish وجود ندارد؛ NACK requeue=false retry نیست. |
| Ordering | RabbitMQ ترتیب queue را در شرایط ساده حفظ می‌کند، ولی این پروژه چند consumer با prefetch=10 و اجرای همزمان دارد؛ ترتیب پایان پردازش تضمین نشده است. |
| Duplicate handling | envelope دارای eventId است ولی consumer آن را برای dedupe ثبت نمی‌کند. فقط GenerationJob با id ثابت generationId ایجاد می‌شود و P2002 duplicate را return می‌کند. |
| Idempotency | کامل نیست؛ generation request تا حدودی idempotent از روی unique job id است. completion handler update پروژه و build تکراری را می‌تواند مجدداً اجرا کند؛ dedupe eventId/outbox/inbox وجود ندارد. |
| At-least-once | برای بخش زمان ACK، پیام تا ACK broker نگه داشته می‌شود؛ اما generation ACK زودهنگام دارد و handler failure پیام را discard می‌کند. تضمین end-to-end at-least-once نداریم. |
| At-most-once | با NACK بدون requeue و ACK پیش از اتمام worker، بخشی از مسیر عملاً امکان از دست‌دادن event/work را دارد؛ تضمین رسمی transport هم به تنظیمات broker وابسته است. |
| اتصال مجدد | reconnect loop یا مدیریت channel close برای اتصال مجدد وجود ندارد؛ `getChannel()` فقط اتصال اولیه را cache می‌کند. |

## چرخه پیام واقعی: درخواست generation

1. Front با HTTP به project-manager درخواست می‌دهد. `ProjectsService.generate()` مالکیت را در DB بررسی می‌کند و UUID generation می‌سازد.
2. `createEvent(EventTypes.generationRequested, payload)` envelope را می‌سازد. `EventBusService.publish()` آن را به JSON تبدیل می‌کند و روی exchange `website-builder.events` با routing key `ai.generation.requested.v1` می‌فرستد؛ پیام persistent است و producer منتظر publisher confirm می‌ماند.
3. RabbitMQ به دلیل binding با `#` پیام را در صف هر سه سرویس قرار می‌دهد، مشروط بر اینکه queueها ساخته شده باشند. AI generation فقط وقتی consumer flag روشن است صفش را declare/consume می‌کند. اگر queue هنوز وجود نداشته باشد، binding/queue وجود ندارد و برای پیام route نشده، `mandatory` فعال نشده؛ producer از `publish()` مطلع نمی‌شود که پیام unroutable بوده است.
4. Consumer JSON را parse کرده و `GenerationEventsConsumer` فقط نوع درخواست را به `GenerationService.receive()` می‌دهد. `receive()` payload را اعتبارسنجی و `GenerationJob` را insert می‌کند.
5. `receive()` اجرای `execute()` را با `void` آغاز و برمی‌گرداند. wrapper پس از resolve آن، `ack()` می‌کند. این نقطه قبل از پایان process GapCode است.
6. `execute()` status را RUNNING می‌کند، `generation.started` می‌فرستد و GapCode را اجرا می‌کند. سپس status/خروجی را ذخیره و completion/failure event می‌فرستد.
7. Project Manager event نهایی را دریافت می‌کند. در success، Project را READY و preview build را اجرا می‌کند؛ در failure، Project را FAILED می‌کند.

## رفتار خطا و دوام

- خطای `handler` پیش از resolve باعث log و NACK بدون requeue می‌شود؛ DLQ یا retry در repository تعریف نشده است.
- برای JSON malformed نیز parse داخل try است و پیام NACK/discard می‌شود.
- payload نامعتبر در GenerationService بدون exception return می‌شود و در نتیجه ACK می‌شود.
- خطای insert غیر از P2002، NACK/discard می‌شود. P2002 به‌عنوان duplicate return و ACK می‌شود.
- خطاهای async بعد از ACK (از جمله terminate شدن app، شکست publish started/finished، یا خطای غیرمنتظره DB) دیگر پیام اولیه را برنمی‌گردانند.
- producer ابتدا event را publish و سپس در بعضی مسیرها DB را update می‌کند؛ transactional outbox نداریم. ممکن است رویداد برسد ولی status درخواست عوض نشود، یا DB تغییر کند ولی event نهایی publish نشود.
- queue/exchange durable و persistent message برای دوام کمک می‌کنند، ولی disk durability، cluster/replication، quorum queue و سیاست recovery در Compose تنظیم نشده است.

## مقایسه با معماری عمومی

RabbitMQ معمولاً با routing keyهای محدودتر، retry با backoff، DLQ، idempotent consumer، publisher confirms، monitoring و چند instance مدیریت می‌شود. این‌ها راه‌حل‌های عمومی‌اند؛ مواردی که جدول به‌عنوان «تعریف نشده» علامت زده، قابلیت موجود این پروژه محسوب نمی‌شوند.
