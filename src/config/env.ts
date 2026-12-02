import { z } from "zod";
import { DURATION_PATTERN } from "../utils/duration.js";
import { normalizePhone } from "../utils/phone.js";

/** `.env` files often carry `KEY=` for an unset value; treat it as missing. */
function blankToUndefined(value: unknown): unknown {
  return value === "" ? undefined : value;
}

const baseSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32, "must be at least 32 characters"),
  JWT_REFRESH_SECRET: z.string().min(32, "must be at least 32 characters"),
  ACCESS_TOKEN_TTL: z.string().regex(DURATION_PATTERN, "use a duration like 15m, 2h or 7d").default("15m"),
  REFRESH_TOKEN_TTL: z.string().regex(DURATION_PATTERN, "use a duration like 15m, 2h or 7d").default("7d"),
  // Comma-separated list of allowed origins.
  CORS_ORIGINS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  // Refresh token cookie. "lax"/"strict" need the frontend and the API on the same site (e.g. app.example.com and
  // api.example.com); use "none" (forces Secure) only when they are on different sites.
  AUTH_COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),
  TZ: z.string().min(1).default("Asia/Jakarta"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  SLOT_STEP_MINUTES: z.coerce.number().int().positive().default(30),
  BOOKING_BUFFER_MINUTES: z.coerce.number().int().min(0).default(15),
  MAX_ADVANCE_DAYS: z.coerce.number().int().positive().default(60),
  CANCEL_MIN_HOURS_BEFORE: z.coerce.number().int().min(0).default(0),
  // The studio's WhatsApp number, which customers message to confirm a booking. Unset: no link is offered.
  STUDIO_WHATSAPP_NUMBER: z.preprocess(
    blankToUndefined,
    z
      .string()
      .transform((value, ctx) => {
        const phone = normalizePhone(value);
        if (phone) return phone;
        ctx.addIssue({ code: "custom", message: "must be an Indonesian mobile number (08..., 62... or +62...)" });
        return z.NEVER;
      })
      .optional(),
  ),
  // Admin notifications (FR-17): nudge when a booking waits for confirmation this long, and when a confirmed one starts this soon.
  NOTIFY_UNCONFIRMED_AFTER_MINUTES: z.coerce.number().int().positive().default(15),
  NOTIFY_UPCOMING_MINUTES_BEFORE: z.coerce.number().int().positive().default(120),
  // Web Push (FR-17). All three or none: without them the push endpoints answer 404 and nothing is sent.
  // Generate keys with: bunx web-push generate-vapid-keys
  VAPID_PUBLIC_KEY: z.preprocess(blankToUndefined, z.string().min(1).optional()),
  VAPID_PRIVATE_KEY: z.preprocess(blankToUndefined, z.string().min(1).optional()),
  // Who the push services can contact about this sender: mailto:you@example.com or an https URL.
  VAPID_SUBJECT: z.preprocess(
    blankToUndefined,
    z
      .string()
      .regex(/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/, "must be mailto:you@example.com or an https URL")
      .optional(),
  ),
  // AI service (chatbot, see documents/openapi.yaml POST /chatbot). Without AE_BASE_URL the chatbot answers 503 and
  // nothing else changes: booking never depends on it. AE_INTERNAL_KEY must equal the AI service's AE_INTERNAL_KEY.
  AE_BASE_URL: z.preprocess(
    blankToUndefined,
    z
      .url({ protocol: /^https?$/ })
      .transform((value) => value.replace(/\/+$/, ""))
      .optional(),
  ),
  AE_INTERNAL_KEY: z.preprocess(blankToUndefined, z.string().min(1).optional()),
  // The AI service stops its Gemini attempts after 25 s, so 30 s covers one full round.
  AE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(30_000),
  // Requests per IP in each window (windows are fixed in middleware/rate-limit.ts).
  RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_BOOKING_MAX: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_LOOKUP_MAX: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_GENERAL_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_CHATBOT_MAX: z.coerce.number().int().positive().default(20),
  // Number of reverse proxies in front of the app (so `req.ip` is the client, not the proxy).
  // Unset: 1 in production (the supported deployment sits behind one HTTPS proxy), 0 elsewhere.
  TRUST_PROXY: z.preprocess(blankToUndefined, z.coerce.number().int().min(0).max(10).optional()),
  // /docs in production: served only when DOCS_PASSWORD is set, behind HTTP Basic auth.
  DOCS_USER: z.string().min(1).default("docs"),
  DOCS_PASSWORD: z.preprocess(blankToUndefined, z.string().min(12, "must be at least 12 characters").optional()),
  // Only used by the seed script; validated there.
  ADMIN_SEED_EMAIL: z.string().optional(),
  ADMIN_SEED_PASSWORD: z.string().optional(),
});

const VAPID_KEYS = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"] as const;

const envSchema = baseSchema
  .superRefine((env, ctx) => {
    // The refresh cookie makes CORS credentialed, where a wildcard origin would let any site call the API.
    if (env.CORS_ORIGINS.includes("*")) {
      ctx.addIssue({ code: "custom", path: ["CORS_ORIGINS"], message: 'must list explicit origins, not "*"' });
    }
    // A half-configured sender would silently never send, so refuse to start instead.
    const set = VAPID_KEYS.filter((key) => env[key] !== undefined);
    if (set.length === 0 || set.length === VAPID_KEYS.length) return;
    for (const key of VAPID_KEYS) {
      if (env[key] === undefined) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `required when ${set.join(" and ")} ${set.length > 1 ? "are" : "is"} set`,
        });
      }
    }
  })
  .transform((env) => ({
    ...env,
    TRUST_PROXY: env.TRUST_PROXY ?? (env.NODE_ENV === "production" ? 1 : 0),
  }));

export type Env = z.output<typeof envSchema>;

export class EnvError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "EnvError";
  }
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvError(result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`));
  }
  return result.data;
}

let cached: Env | undefined;

/** Parses process.env once. Call it at boot so the app fails fast on bad config. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
