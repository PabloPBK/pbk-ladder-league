export type StaffDirectoryEntry = {
  id: string;
  name: string;
  email: string;
  status: "Active" | "Invited" | "Unconfirmed" | "Suspended" | "Account unavailable";
  role: "Owner / Super Admin" | "Existing staff" | "Front Desk Staff";
  facilityAccess: string;
  permissions: string[];
  createdAt: string | null;
  lastSignInAt: string | null;
};

type Account = {
  id: string;
  email?: string;
  email_confirmed_at?: string;
  invited_at?: string;
  banned_until?: string;
  created_at: string;
  last_sign_in_at?: string;
  app_metadata: Record<string, unknown>;
  user_metadata: Record<string, unknown>;
};

export function buildStaffDirectory(
  accounts: Account[],
  staff: { user_id: string; created_at: string }[],
  facilityAdmins: ReadonlySet<string>,
  revenueAdmins: ReadonlySet<string>,
  ownerId: string,
  now: number,
  suspendedIds: ReadonlySet<string> = new Set(),
): StaffDirectoryEntry[] {
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  return staff.map(({ user_id, created_at }): StaffDirectoryEntry => {
    const account = accountById.get(user_id);
    const owner = user_id === ownerId;
    const frontDesk = account?.app_metadata.operations_role === "front_desk";
    const name = [account?.user_metadata.full_name, account?.user_metadata.name]
      .find((value): value is string => typeof value === "string" && value.trim().length > 0);
    let status: StaffDirectoryEntry["status"] = "Account unavailable";
    if (account) {
      if (account.banned_until && Date.parse(account.banned_until) > now) status = "Suspended";
      else if (account.email_confirmed_at || account.last_sign_in_at) status = "Active";
      else status = account.invited_at ? "Invited" : "Unconfirmed";
    }
    if (suspendedIds.has(user_id)) status = "Suspended";
    const permissions = [frontDesk ? "League workspace" : "Staff workspace"];
    if (facilityAdmins.has(user_id)) permissions.push("Facility Operations admin grant");
    if (revenueAdmins.has(user_id)) permissions.push("League Revenue admin grant");
    return {
      id: user_id,
      name: name?.trim() ?? "",
      email: account?.email ?? "",
      status,
      role: owner ? "Owner / Super Admin" : frontDesk ? "Front Desk Staff" : "Existing staff",
      facilityAccess: "Legacy access · facility assignment unavailable",
      permissions,
      createdAt: account?.created_at ?? created_at,
      lastSignInAt: account?.last_sign_in_at ?? null,
    };
  }).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
}

export function filterStaffDirectory(entries: StaffDirectoryEntry[], input: string) {
  const query = input.trim().toLocaleLowerCase();
  return entries.filter(({ name, email }) => `${name} ${email}`.toLocaleLowerCase().includes(query));
}
