import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseFeedback, summarizeFeedback } from "../seller-feedback";

const review = {
  authorId: "buyer", revieweeId: "seller", rating: 4, comment: "Item as described",
  order: { buyerId: "buyer", seller: { userId: "seller" } },
};

describe("seller feedback", () => {
  it("requires a single whole star choice and only approved feedback", () => {
    for (const rating of ["0", "6", "3.5", "01", "", null, 3]) assert.equal(parseFeedback(rating, ""), null);
    assert.equal(parseFeedback("4", "private information"), null);
    assert.deepEqual(parseFeedback("3", ""), { rating: 3, comment: null });
    assert.deepEqual(parseFeedback("1", "Late delivery"), { rating: 1, comment: "Late delivery" });
  });

  it("excludes mismatched authors, recipients, self reviews and invalid scores", () => {
    assert.equal(summarizeFeedback([
      { ...review, authorId: "other" }, { ...review, revieweeId: "other" },
      { ...review, rating: 6 }, { ...review, rating: 0 },
      { ...review, authorId: "seller", order: { ...review.order, buyerId: "seller" } },
    ]).count, 0);
  });

  it("publishes only approved content and computes the average over all scores", () => {
    const result = summarizeFeedback([{ ...review, comment: "private", rating: 1 }, review]);
    assert.deepEqual(result, {
      average: 2.5, count: 2,
      recent: [{ rating: 1, comment: null }, { rating: 4, comment: "Item as described" }],
    });
    const many = summarizeFeedback(Array(8).fill(review));
    assert.equal(many.count, 8);
    assert.equal(many.recent.length, 5);
  });
});
