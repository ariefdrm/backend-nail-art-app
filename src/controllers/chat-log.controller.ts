import type { Request, Response } from "express";
import { getValidated } from "../middleware/validate.js";
import type { listChatLogsSchemas } from "../schemas/chatbot.schema.js";
import * as chatLogService from "../services/chat-log.service.js";
import { paginated } from "../utils/response.js";

export async function listChatLogs(_req: Request, res: Response): Promise<void> {
  const { query } = getValidated<typeof listChatLogsSchemas>(res);
  const { data, meta } = await chatLogService.listChatLogs(query);
  res.status(200).json(paginated(data, meta));
}
