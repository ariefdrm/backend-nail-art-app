import { Router } from "express";
import { listChatLogs } from "../controllers/chat-log.controller.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { listChatLogsSchemas } from "../schemas/chatbot.schema.js";

// Mounted at /admin. Customers' questions are free text and may hold personal data, so only the owner reads them.
const chatLogRoutes = Router();

chatLogRoutes.get("/chatbot/logs", authenticate, requireRole("owner"), validate(listChatLogsSchemas), listChatLogs);

export default chatLogRoutes;
