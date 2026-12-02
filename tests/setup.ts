import { generateVAPIDKeys } from "web-push";

// Keeps test output quiet and provides a valid environment for code that calls getEnv().
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.JWT_ACCESS_SECRET ??= "test-access-secret-test-access-secret-0123";
// Pin the booking rules so slot and buffer expectations do not depend on the developer's .env.
process.env.SLOT_STEP_MINUTES = "30";
process.env.BOOKING_BUFFER_MINUTES = "15";
process.env.MAX_ADVANCE_DAYS = "60";
process.env.CANCEL_MIN_HOURS_BEFORE = "0";
process.env.STUDIO_WHATSAPP_NUMBER = "081200000000";
// The suites share one IP and one process; the rate limit tests build their own small limiters.
// One allowed origin for the CORS tests.
process.env.CORS_ORIGINS = "https://allowed.test";
process.env.RATE_LIMIT_LOGIN_MAX = "100000";
process.env.RATE_LIMIT_BOOKING_MAX = "100000";
process.env.RATE_LIMIT_LOOKUP_MAX = "100000";
process.env.RATE_LIMIT_GENERAL_MAX = "100000";
process.env.RATE_LIMIT_CHATBOT_MAX = "100000";
// The chatbot talks to a fake AI service that the integration tests start on this port.
process.env.AE_BASE_URL = "http://127.0.0.1:18765";
process.env.AE_INTERNAL_KEY = "test-ae-key";
process.env.AE_TIMEOUT_MS = "2000";
process.env.JWT_REFRESH_SECRET ??= "test-refresh-secret-test-refresh-secret-0123";
// Integration tests talk to the dedicated test database only.
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST ?? "postgresql://unused:unused@127.0.0.1:1/unused";

// Web Push is on in tests with a throwaway key pair; the suites that send inject a fake sender, so nothing leaves the machine.
const vapid = generateVAPIDKeys();
process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
process.env.VAPID_SUBJECT = "mailto:test@nailpalace.test";
