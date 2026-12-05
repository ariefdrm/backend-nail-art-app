import { z } from "zod";

/** Same limit as the AI service (AE_MAX_LEN), counted after the whitespace is tidied, as it does. */
export const QUESTION_MAX_LENGTH = 500;

export const askChatbotSchemas = {
  body: z.object({
    question: z
      .string()
      .transform((value) => value.split(/\s+/).filter(Boolean).join(" "))
      .pipe(
        z
          .string()
          .min(1, "Pertanyaan tidak boleh kosong")
          .max(QUESTION_MAX_LENGTH, `Pertanyaan terlalu panjang (maksimal ${QUESTION_MAX_LENGTH} karakter)`),
      ),
  }),
};
export type AskChatbotInput = z.output<typeof askChatbotSchemas.body>;

export const CHATBOT_ACTIONS = ["answer", "book", "lookup", "greeting", "contact", "unsure"] as const;
export const CHATBOT_SOURCES = ["gemini", "fallback"] as const;

export const listChatLogsSchemas = {
  query: z
    .object({
      date_from: z.iso.date().optional(),
      date_to: z.iso.date().optional(),
      action: z.enum(CHATBOT_ACTIONS).optional(),
      source: z.enum(CHATBOT_SOURCES).optional(),
      q: z.string().trim().min(1).max(100).optional(),
      page: z.coerce.number().int().min(1).default(1),
      per_page: z.coerce.number().int().min(1).max(100).default(20),
    })
    .superRefine((query, ctx) => {
      if (query.date_from && query.date_to && query.date_from > query.date_to) {
        ctx.addIssue({ code: "custom", path: ["date_to"], message: "date_to tidak boleh sebelum date_from" });
      }
    }),
};
export type ListChatLogsQuery = z.output<typeof listChatLogsSchemas.query>;
