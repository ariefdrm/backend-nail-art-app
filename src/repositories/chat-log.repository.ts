import { getPrisma } from "../utils/prisma.js";

export interface ChatLogInput {
  question: string;
  answer: string;
  action: string;
  source: string;
  responseMs: number;
}

export async function createChatLog(input: ChatLogInput): Promise<void> {
  await getPrisma().chatLog.create({ data: input, select: { id: true } });
}

export interface ChatLogFilter {
  from?: Date | undefined;
  /** Exclusive. */
  to?: Date | undefined;
  action?: string | undefined;
  source?: string | undefined;
  /** Case-insensitive text in the question or the answer. */
  q?: string | undefined;
}

/** One page of chat logs, newest first, with the total count for the same filter. */
export async function listChatLogs(filter: ChatLogFilter, page: number, perPage: number) {
  const prisma = getPrisma();
  const where = {
    ...(filter.from || filter.to
      ? { createdAt: { ...(filter.from ? { gte: filter.from } : {}), ...(filter.to ? { lt: filter.to } : {}) } }
      : {}),
    ...(filter.action ? { action: filter.action } : {}),
    ...(filter.source ? { source: filter.source } : {}),
    ...(filter.q
      ? {
          OR: [
            { question: { contains: filter.q, mode: "insensitive" as const } },
            { answer: { contains: filter.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.chatLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * perPage,
      take: perPage,
    }),
    prisma.chatLog.count({ where }),
  ]);
  return { rows, total };
}
