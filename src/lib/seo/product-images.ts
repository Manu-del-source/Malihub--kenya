/** Keep the original public image URLs, without creating aliases or re-uploading.
 * Next 15's sitemap serializer writes each image string directly into XML, so
 * escape XML text here (including ampersands in any existing query string). */
export function sitemapImageLocations(images: readonly { url: string }[]): string[] {
  const urls = new Set<string>();
  for (const { url } of images) {
    try {
      if (/[\u0000-\u0020\u007f]/.test(url)) continue;
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.hash) continue;
      urls.add(parsed.href.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"));
      if (urls.size >= 1000) break; // Google allows up to 1,000 images per URL.
    } catch {
      // Ignore a malformed legacy URL rather than breaking the sitemap.
    }
  }
  return [...urls];
}

/** A short, safe public title prefix for future uploads. Never accept a folder,
 * complete public ID, extension, or raw filename from a client. */
export function productImageNamePrefix(title: string | undefined): string {
  if (!title) return "image";
  return title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "") || "image";
}

/** Do not invent visual viewpoints or specifications not supplied by the seller. */
export function productPhotoAlt(title: string, index: number): string {
  const name = title.trim() || "Product";
  return index === 0 ? name : `${name} — photo ${index + 1}`;
}
