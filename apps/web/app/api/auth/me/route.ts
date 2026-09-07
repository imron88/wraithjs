import { NextResponse } from "next/server";
import { headers } from "next/headers";

export async function GET() {
  const headerList = await headers();
  const userId = headerList.get("x-user-id");
  const email = headerList.get("x-user-email");

  if (!userId || !email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    user: {
      id: userId,
      email: email,
    },
  });
}
