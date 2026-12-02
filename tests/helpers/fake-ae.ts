import { createServer, type Server } from "node:http";

/** The port tests/setup.ts puts in AE_BASE_URL. */
export const FAKE_AE_PORT = 18765;

export interface FakeAeRequest {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
}

export interface FakeAeReply {
  status: number;
  body: unknown;
  delayMs?: number;
}

/** A pretend AI service (docs/kontrak/kontrak-api-ae-v0.2.md): answers every request with the reply it is given. */
export interface FakeAe {
  requests: FakeAeRequest[];
  reply: (reply: FakeAeReply) => void;
  close: () => Promise<void>;
}

export const GEMINI_REPLY = {
  jawaban: "Manicure Basic Rp60.000, durasi 1 jam.",
  label: "harga",
  confidence: 0.95,
  yakin: true,
  aksi: "jawab_dari_fakta",
  sumber: "gemini",
  model_dipakai: "gemini-3.1-flash-lite",
  percobaan: 1,
  durasi_ms: 900,
};

export async function startFakeAe(): Promise<FakeAe> {
  const requests: FakeAeRequest[] = [];
  let next: FakeAeReply = { status: 200, body: GEMINI_REPLY };

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      requests.push({
        method: req.method ?? "",
        url: req.url ?? "",
        headers: req.headers,
        body: text ? (JSON.parse(text) as unknown) : undefined,
      });
      const reply = next;
      setTimeout(() => {
        if (res.destroyed) return; // the caller gave up (timeout) before the pretend service answered
        res.writeHead(reply.status, { "content-type": "application/json" });
        res.end(typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body));
      }, reply.delayMs ?? 0);
    });
  });
  await new Promise<void>((resolve) => server.listen(FAKE_AE_PORT, "127.0.0.1", resolve));

  return {
    requests,
    reply: (reply) => {
      next = reply;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
