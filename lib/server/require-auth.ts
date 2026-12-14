
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";
import { staffFacilitiesEnabled, type StaffFacility } from "@/lib/data/staff-facilities";
import { canUseStaffRoute, type StaffAccessContext } from "@/lib/data/staff-access-context";
import { staffRouteRule, type StaffRouteRule } from "@/lib/data/staff-route-access";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function requireStaffUser(rule?: StaffRouteRule, facility?: StaffFacility) {
  const supabase = await createClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error("AUTH_REQUIRED");
  }

  if (staffLifecycleEnabled()) {
    const { data, error } = await supabase.rpc("current_staff_access_context");
    const context = data as StaffAccessContext | null;
    const requiredFacility = facility ?? (rule?.modules.includes("publishing") ? undefined : rule ? "lynnwood" : undefined);
    if (error || !context?.staff || context.suspended || (rule && !canUseStaffRoute(context, rule)) ||
        (staffFacilitiesEnabled() && requiredFacility && !context.owner && !context.facilities?.includes(requiredFacility))) {
      throw new Error("STAFF_ACCESS_DENIED");
    }
    return user;
  }

  const { data: staff, error: staffError } =
    await supabaseAdmin
      .from("staff_users")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

  if (staffError) {
    console.error(
      "Unable to verify staff authorization:",
      staffError
    );

    throw new Error("STAFF_CHECK_FAILED");
  }

  if (!staff) {
    throw new Error("STAFF_ACCESS_DENIED");
  }

  return user;
}

export async function requireStaffRoute(path: string, method = "GET") {
  const rule = staffRouteRule(path, method);
  if (!rule) throw new Error("STAFF_ACCESS_DENIED");
  return requireStaffUser(rule);
}

export async function readStaffAccessContext() {
  if (!staffLifecycleEnabled()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("current_staff_access_context");
  if (error || !data) throw new Error("STAFF_ACCESS_DENIED");
  return data as StaffAccessContext;
}

export async function getStaffApiDenial() {
  try {
    await requireStaffUser();
    return null;
  } catch (error) {
    return staffApiDenial(error);
  }
}

export function staffApiDenial(error: unknown) {
  if (error instanceof Error && error.message === "AUTH_REQUIRED") {
    return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  }
  if (error instanceof Error && error.message === "STAFF_ACCESS_DENIED") {
    return NextResponse.json({ error: "Staff access is required." }, { status: 403 });
  }
  return NextResponse.json({ error: "Unable to verify staff access." }, { status: 500 });
}
