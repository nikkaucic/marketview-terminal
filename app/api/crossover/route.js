import { NextResponse } from "next/server";

import { getStudies } from "@/lib/cache";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const fresh = searchParams.get("fresh") === "1";

  try {
    const assets = await getStudies({ fresh });
    return NextResponse.json({
      assets,
      fresh,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    // A descriptive error field, never a bare 500.
    return NextResponse.json(
      { error: String(err?.message || err), fetchedAt: new Date().toISOString() },
      { status: 500 }
    );
  }
}
