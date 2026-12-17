import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

// RR-452 · session probe for the client-side header (HeaderAuthNav / HeaderMobileMenu). The header showed "Log in" to a
// signed-in learner because it is a static server component with fixed links. Reading the session cookie in the root
// layout would make every marketing page dynamic, so the header asks here instead. Says only whether someone is signed
// in: no email, no id, nothing else about the account.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json({ loggedIn: Boolean(user) }, { headers: { "Cache-Control": "no-store" } });
}
