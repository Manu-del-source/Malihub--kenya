import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { mock, test } from "node:test";
import React, { createElement } from "react";
import { renderToPipeableStream } from "react-dom/server";

test("public content streams while the account lookup is pending", { timeout: 5000 }, async () => {
  // tsx uses the classic JSX runtime for this isolated Node test.
  Object.assign(globalThis, { React });
  let finishSession!: () => void;
  const session = new Promise<null>((resolve) => { finishSession = () => resolve(null); });
  mock.module("@/lib/auth", { namedExports: { getCurrentUser: () => session } });
  mock.module("@/lib/prisma", { namedExports: { prisma: {} } });
  mock.module("@/components/landing/site-header", {
    namedExports: { SiteHeader: () => createElement("header", null, "Resolved navigation") },
  });
  mock.module("@/components/landing/site-footer", { namedExports: { SiteFooter: () => null } });
  mock.module("@/components/landing/floating-whatsapp-button", {
    namedExports: { FloatingWhatsAppButton: () => null },
  });
  const { default: Layout } = await import("./layout");
  const output = new PassThrough();
  const stream = renderToPipeableStream(createElement(Layout, null, "Public storefront"));
  stream.pipe(output);
  let html = "";
  try {
    for await (const chunk of output) {
      html += chunk.toString();
      if (html.includes("Public storefront") && !html.includes("Resolved navigation")) {
        assert.match(html, /MaliHub home/);
        assert.match(html, /aria-busy="true"/);
        finishSession();
      }
    }
    assert.match(html, /Resolved navigation/);
  } finally {
    finishSession();
    stream.abort();
  }
});
