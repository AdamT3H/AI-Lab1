/**
 * Експорт трас у Langfuse через OTLP/HTTP (крок 06).
 * УВАГА: назви й версії ПАКЕТІВ — з перевірених джерел курсу; назви
 * ЕКСПОРТОВАНИХ СИМВОЛІВ двох пакетів OpenTelemetry нижче звірте зі своїм
 * node_modules командою з блоку під кодом і запишіть дослівно в errors.md.
 * Для @ai-sdk/otel обидві назви задокументовані саме так, як тут.
 */
import { registerTelemetry } from 'ai';
import { OpenTelemetry } from '@ai-sdk/otel';
import { NodeSDK } from '@opentelemetry/sdk-node';                      // ← звірити
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'; // ← звірити

// Ендпоїнт і заголовки читаються з OTEL_EXPORTER_OTLP_* — тримайте їх у
// середовищі, а не в коді: секретний ключ Langfuse у репозиторій не кладуть.
const sdk = new NodeSDK({ traceExporter: new OTLPTraceExporter() });
sdk.start();

// Саме ця інтеграція дотримується конвенцій GenAI (gen_ai.*).
// LegacyOpenTelemetry шле старі спани ai.* — для нового коду не беремо.
registerTelemetry(new OpenTelemetry());