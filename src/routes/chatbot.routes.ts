import { Router } from "express";
import { askChatbot } from "../controllers/chatbot.controller.js";
import { chatbotLimiter } from "../middleware/rate-limit.js";
import { validate } from "../middleware/validate.js";
import { askChatbotSchemas } from "../schemas/chatbot.schema.js";

const chatbot = Router();

chatbot.post("/chatbot", chatbotLimiter, validate(askChatbotSchemas), askChatbot);

export default chatbot;
