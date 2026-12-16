import { closeGrant, verifiedDevice, PAIR_COOKIE, cookieFlags, sameOrigin } from "@/lib/newsroom-access";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE } from "@/lib/admin-session";

function redirectToLogin() {
  const response = new NextResponse(null, {
    status: 303,
    headers: {
      Location: "/admin/login?loggedOut=1"
    }
  });

  response.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: "",
    maxAge: 0,
    path: "/"
  });

  response.cookies.set({ name: PAIR_COOKIE, value: "", ...cookieFlags, maxAge: 0 });
  return response;
}

export async function GET() {
  return redirectToLogin();
}

export async function POST(request: NextRequest) {
  if (sameOrigin(request)) {
    const device = await verifiedDevice(request.cookies.get(ADMIN_SESSION_COOKIE)?.value).catch(() => null);
    if (device) await closeGrant(device);
  }
  return redirectToLogin();
}
