import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  CONTENT_LENGTH_PASSTHROUGH_HEADER,
  contentLengthHeaders,
  installContentLengthPassthrough,
} from "@/lib/contentLength";

installContentLengthPassthrough();

let server: http.Server | undefined;

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

/** Serves one response built the way Next's sendResponse builds it: appendHeader, then a piped body. */
async function fetchHeaders(prepare: (res: http.ServerResponse) => void) {
  server = http.createServer((_req, res) => {
    prepare(res);
    res.write("hello");
    res.end(" world");
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return new Promise<http.IncomingHttpHeaders>((resolve, reject) => {
    http
      .get({ port, host: "127.0.0.1", headers: { "accept-encoding": "identity" } }, (res) => {
        res.resume();
        res.on("end", () => resolve(res.headers));
      })
      .on("error", reject);
  });
}

describe("content length passthrough", () => {
  it("builds both the real and the passthrough header", () => {
    expect(contentLengthHeaders(42)).toEqual({ "Content-Length": "42", [CONTENT_LENGTH_PASSTHROUGH_HEADER]: "42" });
  });

  it("sends the passthrough value as Content-Length instead of chunking", async () => {
    const headers = await fetchHeaders((res) => res.appendHeader(CONTENT_LENGTH_PASSTHROUGH_HEADER, "11"));

    expect(headers["content-length"]).toBe("11");
    expect(headers["transfer-encoding"]).toBeUndefined();
    expect(headers[CONTENT_LENGTH_PASSTHROUGH_HEADER]).toBeUndefined();
  });

  it("leaves encoded responses chunked", async () => {
    const headers = await fetchHeaders((res) => {
      res.appendHeader(CONTENT_LENGTH_PASSTHROUGH_HEADER, "11");
      res.setHeader("content-encoding", "identity");
    });

    expect(headers["content-length"]).toBeUndefined();
    expect(headers[CONTENT_LENGTH_PASSTHROUGH_HEADER]).toBeUndefined();
  });

  it("ignores a value that isn't a byte count", async () => {
    const headers = await fetchHeaders((res) => res.appendHeader(CONTENT_LENGTH_PASSTHROUGH_HEADER, "abc"));

    expect(headers["content-length"]).toBeUndefined();
    expect(headers["transfer-encoding"]).toBe("chunked");
  });
});
