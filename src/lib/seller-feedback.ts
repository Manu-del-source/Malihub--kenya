export const feedbackOptions = [
  "Item as described", "Item differed from listing", "Helpful communication",
  "Hard to reach", "On-time delivery", "Late delivery",
] as const;

export function parseFeedback(rating: unknown, comment: unknown) {
  if (typeof rating !== "string" || !/^[1-5]$/.test(rating)) return null;
  if (comment !== "" && !feedbackOptions.some(option => option === comment)) return null;
  return { rating: Number(rating), comment: typeof comment === "string" && comment ? comment : null };
}

type Rating = {
  authorId: string;
  revieweeId: string;
  rating: number;
  comment: string | null;
  order: { buyerId: string; seller: { userId: string } };
};

export function summarizeFeedback(rows: Rating[]) {
  const verified = rows.filter(row =>
    row.authorId === row.order.buyerId && row.revieweeId === row.order.seller.userId &&
    row.authorId !== row.revieweeId && Number.isInteger(row.rating) && row.rating >= 1 && row.rating <= 5
  );
  return {
    count: verified.length,
    average: verified.length ? verified.reduce((sum, row) => sum + row.rating, 0) / verified.length : 0,
    recent: verified.slice(0, 5).map(({ rating, comment }) => ({
      rating, comment: feedbackOptions.find(option => option === comment) ?? null,
    })),
  };
}
