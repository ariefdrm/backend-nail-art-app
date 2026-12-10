import { Router } from "express";
import { getBusyDays } from "../controllers/forecast.controller.js";
import { authenticate } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { busyDaysSchemas } from "../schemas/forecast.schema.js";

// Mounted at /admin; every route requires a valid admin access token.
const forecast = Router();

forecast.get("/forecast/busy-days", authenticate, validate(busyDaysSchemas), getBusyDays);

export default forecast;
