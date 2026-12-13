from rest_framework.permissions import BasePermission


def can_view_branch_inventory(user):
    if not user or not user.is_authenticated:
        return False
    if user.is_superuser or user.role in {"SUPER_ADMIN", "ADMIN"}:
        return True
    return user.role in {"BRANCH_MANAGER", "STAFF"} and user.branch_id is not None


def can_manage_branch_inventory(user):
    if not user or not user.is_authenticated:
        return False
    if user.is_superuser or user.role in {"SUPER_ADMIN", "ADMIN"}:
        return True
    return user.role == "BRANCH_MANAGER" and user.branch_id is not None


class CanViewBranchInventory(BasePermission):
    message = "You do not have permission to view branch inventory."

    def has_permission(self, request, view):
        return can_view_branch_inventory(request.user)


class CanManageStockMovement(BasePermission):
    message = "You do not have permission to record stock movements."

    def has_permission(self, request, view):
        return can_manage_branch_inventory(request.user)
