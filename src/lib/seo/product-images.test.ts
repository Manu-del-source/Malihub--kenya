import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveSitemap } from "next/dist/build/webpack/loaders/metadata/resolve-route-data";
import { productImageNamePrefix, productPhotoAlt, sitemapImageLocations } from "./product-images";

describe("product image SEO", () => {
  it("uses original secure public URLs, deduplicates and XML-escapes query parameters", () => {
    const a = "https://res.cloudinary.com/demo/image/upload/v123/malihub/products/image-1.webp";
    const b = "https://res.cloudinary.com/demo/image/upload/v123/malihub/products/image-2.webp?a=1&b=2&c=3";
    assert.deepEqual(sitemapImageLocations([{ url: a }, { url: a }, { url: b }]), [
      a, "https://res.cloudinary.com/demo/image/upload/v123/malihub/products/image-2.webp?a=1&amp;b=2&amp;c=3",
    ]);
  });
  it("supports the installed Next.js image sitemap XML serializer", () => {
    const xml = resolveSitemap([{ url: "https://example.com/products/microwave", images: sitemapImageLocations([
      { url: "https://res.cloudinary.com/demo/image/upload/microwave.webp?q=1&v=2" },
    ]) }]);
    assert.match(xml, /xmlns:image="http:\/\/www.google.com\/schemas\/sitemap-image\/1.1"/);
    assert.match(xml, /<image:loc>https:\/\/res.cloudinary.com\/demo\/image\/upload\/microwave.webp\?q=1&amp;v=2<\/image:loc>/);
  });
  it("excludes invalid, non-HTTPS, credentialed and fragment URLs", () => {
    assert.deepEqual(sitemapImageLocations([
      { url: "/relative.webp" }, { url: "http://example.com/img.webp" },
      { url: "https://name:password@example.com/img.webp" }, { url: "https://example.com/a#fragment" },
      { url: "javascript:alert(1)" }, { url: "https://example.com/a\u0000.webp" },
    ]), []);
  });
  it("creates bounded ASCII prefixes, never paths or executable names", () => {
    assert.equal(productImageNamePrefix("MIKA 28L 4-in-1 Microwave Oven"), "mika-28l-4-in-1-microwave-oven");
    assert.equal(productImageNamePrefix("Café / ../ <TV>"), "cafe-tv");
    assert.equal(productImageNamePrefix("🔥"), "image");
    assert.equal(productImageNamePrefix(undefined), "image");
    assert.equal(productImageNamePrefix("x".repeat(120)).length, 60);
  });
  it("labels real gallery images without guessing visual viewpoints", () => {
    assert.equal(productPhotoAlt("Ecomax 138L Refrigerator", 0), "Ecomax 138L Refrigerator");
    assert.equal(productPhotoAlt("Ecomax 138L Refrigerator", 1), "Ecomax 138L Refrigerator — photo 2");
  });
});
