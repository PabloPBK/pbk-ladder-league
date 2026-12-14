import type { StaffFacility } from "@/lib/data/staff-facilities";
import { permitsStaffOperation, type StaffPermission, type StaffPermissionMap } from "@/lib/data/staff-module-access";
import type { StaffProgram, StaffRouteRule } from "@/lib/data/staff-route-access";

export type StaffAccessContext = {
  staff: boolean;
  suspended: boolean;
  managed: boolean;
  owner?: boolean;
  facilities?: StaffFacility[];
  permissions: StaffPermissionMap | null;
  programPermissions?: Partial<Record<StaffProgram, StaffPermission>>;
};

export function canUseStaffRoute(context: StaffAccessContext | null, rule: StaffRouteRule | null): boolean {
  if (!context?.staff || context.suspended) return false;
  if (!context.managed) return true;
  if (!rule) return false;
  const override = !context.owner && rule.program ? context.programPermissions?.[rule.program] : undefined;
  return rule.modules.some((module) =>
    permitsStaffOperation(override ?? context.permissions?.[module], rule.level)) ||
    rule.alternatives?.some((alternative) => canUseStaffRoute(context, alternative)) === true;
}
