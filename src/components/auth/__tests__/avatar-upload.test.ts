import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AvatarUpload } from "../avatar-upload";

describe("AvatarUpload initial rendering", () => {
  it("renders an existing HTTPS photo on the server without a browser window", () => {
    const html = renderToStaticMarkup(createElement(AvatarUpload, {
      value: "https://example.com/photo.png",
      onChange: () => {},
    }));
    assert.match(html, /Change photo/);
    assert.match(html, /src="https:\/\/example\.com\/photo\.png"/);
  });

  it("does not render unsafe avatar URLs", () => {
    const html = renderToStaticMarkup(createElement(AvatarUpload, {
      value: "javascript:alert(1)",
      onChange: () => {},
    }));
    assert.match(html, /Upload photo/);
    assert.doesNotMatch(html, /javascript:/);
  });
});
