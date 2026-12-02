import type { Request, Response } from "express";
import { getValidated } from "../middleware/validate.js";
import type { askChatbotSchemas } from "../schemas/chatbot.schema.js";
import * as chatbotService from "../services/chatbot.service.js";
import { ok } from "../utils/response.js";

export async function askChatbot(_req: Request, res: Response): Promise<void> {
  const { body } = getValidated<typeof askChatbotSchemas>(res);
  res.status(200).json(ok(await chatbotService.askChatbot(body.question)));
}
