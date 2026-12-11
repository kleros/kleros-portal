import { createServer } from "node:http";

/** Where the e2e stub of Descope's management API listens; the web server's `DESCOPE_BASE_URL` points here. */
export const DESCOPE_STUB_PORT = 4849;

export const DESCOPE_STUB_URL = `http://127.0.0.1:${DESCOPE_STUB_PORT}`;

export interface DescopeCall {
  method: string;
  path: string;
  body: unknown;
}

/** A stand-in for `POST /v1/mgmt/flow/externalauth/complete` that records each call and answers `answer`. */
export function descopeStub() {
  const calls: DescopeCall[] = [];
  let answer: { status: number; body: unknown } = { status: 200, body: {} };
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk: Buffer) => (raw += chunk.toString()));
    req.on("end", () => {
      calls.push({
        method: req.method ?? "",
        path: req.url ?? "",
        body: raw ? (JSON.parse(raw) as unknown) : undefined,
      });
      res.writeHead(answer.status, { "content-type": "application/json" });
      res.end(JSON.stringify(answer.body));
    });
  });
  return {
    calls,
    answer: (next: { status: number; body: unknown }) => void (answer = next),
    start: () => new Promise<void>((resolve) => server.listen(DESCOPE_STUB_PORT, "127.0.0.1", resolve)),
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
