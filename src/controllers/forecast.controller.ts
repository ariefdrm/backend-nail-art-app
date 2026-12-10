import type { Request, Response } from "express";
import { getValidated } from "../middleware/validate.js";
import type { busyDaysSchemas } from "../schemas/forecast.schema.js";
import * as forecastService from "../services/forecast.service.js";
import { ok } from "../utils/response.js";

export function getBusyDays(_req: Request, res: Response): void {
  const { query } = getValidated<typeof busyDaysSchemas>(res);
  res.status(200).json(ok(forecastService.getBusyDays(query.date_from, query.date_to)));
}
