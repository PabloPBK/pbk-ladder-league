import { NextResponse } from "next/server";
import { staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";
import { isStaffModule, permitsStaffOperation } from "@/lib/data/staff-module-access";
import { readMyStaffModulePermissions } from "@/lib/server/staff-module-access";

type Context = { params: Promise<{ module: string }> };
async function check({ params }: Context, required: "view" | "operate" | "manage") {
  const options = { headers: { "Cache-Control": "private, no-store" } };
  if (!staffLifecycleEnabled()) return new NextResponse(null, { ...options, status: 404 });
  const { module } = await params;
  if (!isStaffModule(module)) return new NextResponse(null, { ...options, status: 404 });
  try {
    const permissions = await readMyStaffModulePermissions();
    if (!permitsStaffOperation(permissions[module], required)) {
      return NextResponse.json({ allowed: false, module, required }, { ...options, status: 403 });
    }
    return NextResponse.json({ allowed: true, module, required }, options);
  } catch (error) {
    const status = error instanceof Error && error.message === "AUTH_REQUIRED" ? 401 : 403;
    return NextResponse.json({ allowed: false }, { ...options, status });
  }
}

export async function GET(_request: Request, context: Context) { return check(context, "view"); }
export async function POST(_request: Request, context: Context) { return check(context, "operate"); }
export async function PATCH(_request: Request, context: Context) { return check(context, "manage"); }
