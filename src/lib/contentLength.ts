import { ServerResponse } from "node:http";

/**
 * Since Next.js 16.4.5, App Router route handlers lose their Content-Length header:
 * next/dist/server/send-response.js drops it (FORBIDDEN_HEADERS) and the body goes out chunked,
 * so browsers can't tell how much of a download is left. Routes that know their size also send
 * it in this internal header, which installContentLengthPassthrough turns back into Content-Length.
 */
export const CONTENT_LENGTH_PASSTHROUGH_HEADER = "x-stream-recorder-content-length";

/** Headers announcing a body of `size` bytes, surviving Next's Content-Length stripping. */
export function contentLengthHeaders(size: number): Record<string, string> {
  const value = size.toString();
  return { "Content-Length": value, [CONTENT_LENGTH_PASSTHROUGH_HEADER]: value };
}

let installed = false;

/**
 * Patches node:http so a response carrying CONTENT_LENGTH_PASSTHROUGH_HEADER sends it as
 * Content-Length instead. Runs when the headers are written, after Next has copied the route's
 * headers onto the Node response. Skipped for encoded (compressed) bodies, whose length differs.
 */
export function installContentLengthPassthrough(): void {
  if (installed) return;
  installed = true;

  const originalWriteHead = ServerResponse.prototype.writeHead;

  ServerResponse.prototype.writeHead = function writeHead(this: ServerResponse, ...args: unknown[]) {
    const value = this.getHeader(CONTENT_LENGTH_PASSTHROUGH_HEADER);

    if (value !== undefined) {
      this.removeHeader(CONTENT_LENGTH_PASSTHROUGH_HEADER);
      const length = String(value);

      if (/^\d+$/.test(length) && !this.hasHeader("content-encoding")) {
        this.setHeader("content-length", length);
      }
    }

    return (originalWriteHead as (...a: unknown[]) => ServerResponse).apply(this, args);
  } as typeof originalWriteHead;
}
