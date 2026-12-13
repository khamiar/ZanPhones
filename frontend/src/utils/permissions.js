const STAFF_MANAGEMENT_ROLES = new Set([
  "SUPER_ADMIN",
  "ADMIN",
  "BRANCH_MANAGER",
]);

function hasStaffManagementRole(user) {
  return Boolean(user && STAFF_MANAGEMENT_ROLES.has(user.role));
}

export function canAccessStaffManagement(user) {
  if (!hasStaffManagementRole(user)) return false;

  // The backend requires branch managers to have an assigned branch.
  return user.role !== "BRANCH_MANAGER" || user.branch_id != null;
}

// These are coarse UI capabilities. The API remains authoritative for which
// accounts an actor may create, update, activate, or deactivate.
export function canCreateStaff(user) {
  return canAccessStaffManagement(user);
}

export function canManageStaff(user) {
  return canAccessStaffManagement(user);
}

export function canViewInventory(user) {
  if (!user) return false;
  if (user.is_superuser === true || user.role === "SUPER_ADMIN" || user.role === "ADMIN") {
    return true;
  }
  return ["BRANCH_MANAGER", "STAFF"].includes(user.role) && user.branch_id != null;
}

export function canManageInventory(user) {
  if (!user) return false;
  if (user.is_superuser === true || user.role === "SUPER_ADMIN" || user.role === "ADMIN") {
    return true;
  }
  return user.role === "BRANCH_MANAGER" && user.branch_id != null;
}

// Target-specific controls use server-derived permissions. Missing capability
// data fails closed and the backend still enforces every write.
export function canEditStaffTarget(target) {
  return target?.capabilities?.can_edit === true;
}

export function canManageStaffActivation(target, activating) {
  const capability = activating ? "can_activate" : "can_deactivate";
  return target?.capabilities?.[capability] === true;
}

export function getCreatableStaffRoles(user) {
  if (!canCreateStaff(user)) return [];

  if (user.role === "SUPER_ADMIN") {
    return ["SUPER_ADMIN", "ADMIN", "BRANCH_MANAGER", "STAFF"];
  }
  if (user.role === "ADMIN") return ["BRANCH_MANAGER", "STAFF"];
  if (user.role === "BRANCH_MANAGER") return ["STAFF"];
  return [];
}
