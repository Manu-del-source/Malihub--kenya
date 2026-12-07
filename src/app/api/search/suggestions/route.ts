import { guardPublicSearch } from "@/lib/public-search-guard";
import { logServerError } from "@/lib/safe-log";
import { NextResponse, type NextRequest } from "next/server";
import { getSearchSuggestions } from "@/services/search-service";

export async function GET(request: NextRequest) {
  const limited = await guardPublicSearch(request);
  if (limited) return limited;
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? "";
  if (q.length > 120) return NextResponse.json({ success: false, error: "Search term too long." }, { status: 400 });

  try {
    const suggestions = await getSearchSuggestions(q);
    return NextResponse.json({ success: true, data: suggestions });
  } catch (error) {
    logServerError("GET /api/search/suggestions failed", error);
    return NextResponse.json({ success: false, error: "Couldn't load suggestions." }, { status: 500 });
  }
}
