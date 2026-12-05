import * as chatLogRepo from "../repositories/chat-log.repository.js";
import type { ListChatLogsQuery } from "../schemas/chatbot.schema.js";
import { addDays, jakartaDayStart, toJakartaIso } from "../utils/datetime.js";
import { buildPagination, type Pagination } from "../utils/response.js";

// Structural row type: repositories return Prisma rows, but this layer must not import Prisma.
interface ChatLogRow {
  id: string;
  question: string;
  answer: string;
  action: string;
  source: string;
  responseMs: number;
  createdAt: Date;
}

export interface ChatLogDto {
  id: string;
  question: string;
  answer: string;
  action: string;
  source: string;
  response_ms: number;
  created_at: string;
}

function toDto(row: ChatLogRow): ChatLogDto {
  return {
    id: row.id,
    question: row.question,
    answer: row.answer,
    action: row.action,
    source: row.source,
    response_ms: row.responseMs,
    created_at: toJakartaIso(row.createdAt),
  };
}

/** The chatbot history for the owner, newest first. Dates are WIB days, both ends inclusive. */
export async function listChatLogs(query: ListChatLogsQuery): Promise<{ data: ChatLogDto[]; meta: Pagination }> {
  const { rows, total } = await chatLogRepo.listChatLogs(
    {
      from: query.date_from ? jakartaDayStart(query.date_from) : undefined,
      to: query.date_to ? addDays(jakartaDayStart(query.date_to), 1) : undefined,
      action: query.action,
      source: query.source,
      q: query.q,
    },
    query.page,
    query.per_page,
  );
  return { data: rows.map(toDto), meta: buildPagination(query.page, query.per_page, total) };
}
