export const ALL_STAFF_FILTER = "all";
export const UNASSIGNED_BRANCH_FILTER = "unassigned";

export function filterStaff(staff, filters) {
  const query = filters.search.trim().toLocaleLowerCase();

  return staff.filter((member) => {
    const matchesSearch =
      !query ||
      [member.username, member.full_name, member.email].some((value) =>
        String(value || "").toLocaleLowerCase().includes(query),
      );
    const matchesRole =
      filters.role === ALL_STAFF_FILTER || member.role === filters.role;
    const matchesBranch =
      filters.branch === ALL_STAFF_FILTER ||
      (filters.branch === UNASSIGNED_BRANCH_FILTER
        ? member.branch_id == null
        : String(member.branch_id) === filters.branch);
    const matchesStatus =
      filters.status === ALL_STAFF_FILTER ||
      (filters.status === "active" ? member.is_active : !member.is_active);

    return matchesSearch && matchesRole && matchesBranch && matchesStatus;
  });
}

export function getStaffBranchOptions(staff) {
  const branches = new Map();

  for (const member of staff) {
    const id =
      member.branch_id == null
        ? UNASSIGNED_BRANCH_FILTER
        : String(member.branch_id);
    const name =
      member.branch_id == null
        ? "Unassigned"
        : member.branch_name || `Branch ${member.branch_id}`;
    if (!branches.has(id)) branches.set(id, name);
  }

  return [...branches.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((first, second) => first.name.localeCompare(second.name));
}
