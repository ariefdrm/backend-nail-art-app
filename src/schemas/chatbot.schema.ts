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
