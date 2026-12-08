import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { completeProfileDefaults } from "../complete-profile-defaults";
import { completeProfileSchema } from "@/lib/validations/auth";

describe("completeProfileDefaults", () => {
  it("starts new accounts as buyers and ignores external OAuth avatars", () => {
    const defaults = completeProfileDefaults("Test Seller", "https://lh3.googleusercontent.com/photo");
    assert.equal(defaults.accountIntent, "BUYER");
    assert.equal(defaults.avatarUrl, "");
    assert.equal(completeProfileSchema.safeParse({
      ...defaults, phone: "0712345678", county: "Nairobi",
    }).success, true);
  });

  it("keeps a valid existing uploaded avatar", () => {
    const previous = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = "malihub-test";
    try {
      const avatar = "https://res.cloudinary.com/malihub-test/image/upload/avatars/user/photo.png";
      assert.equal(completeProfileDefaults("Test Seller", avatar).avatarUrl, avatar);
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
      else process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = previous;
    }
  });
});
