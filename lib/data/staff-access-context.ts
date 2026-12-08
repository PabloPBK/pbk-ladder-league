import type { StaffFacility } from "@/lib/data/staff-facilities";
import { permitsStaffOperation, type StaffPermissionMap } from "@/lib/data/staff-module-access";
import type { StaffRouteRule } from "@/lib/data/staff-route-access";

export type StaffAccessContext = {
  staff: boolean;
  suspended: boolean;
  managed: boolean;
  owner?: boolean;
  facilities?: StaffFacility[];
  permissions: StaffPermissionMap | null;
};

export function canUseStaffRoute(context: StaffAccessContext | null, rule: StaffRouteRule | null) {
  if (!context?.staff || context.suspended) return false;
  if (!context.managed) return true;
  return !!rule && rule.modules.some((module) =>
    permitsStaffOperation(context.permissions?.[module], rule.level));
}
