
from django.db.models import Q
from rest_framework.permissions import BasePermission


STAFF_MANAGEMENT_ROLES = {"SUPER_ADMIN", "ADMIN", "BRANCH_MANAGER"}


def can_access_staff_management(user):
    if not user or not user.is_authenticated or user.role not in STAFF_MANAGEMENT_ROLES:
        return False
    return user.role != "BRANCH_MANAGER" or user.branch_id is not None


def can_view_staff_target(actor, target):
    if not can_access_staff_management(actor):
        return False
    if actor.role in ("SUPER_ADMIN", "ADMIN"):
        return True
    return actor.branch_id == target.branch_id


def can_edit_staff_target(actor, target):
    if not can_access_staff_management(actor):
        return False
    if actor.role == "SUPER_ADMIN":
        return True
    if actor.role == "ADMIN":
        return target.role != "SUPER_ADMIN" and not target.is_superuser
    return (
        target.role == "STAFF"
        and not target.is_superuser
        and target.branch_id == actor.branch_id
    )


def can_manage_staff_activation_target(actor, target, *, activating):
    if not can_access_staff_management(actor):
        return False
    is_self = actor.pk == target.pk
    if actor.role == "SUPER_ADMIN":
        return activating or not is_self
    if actor.role == "ADMIN":
        return (
            target.role != "SUPER_ADMIN"
            and not target.is_superuser
            and (activating or not is_self)
        )
    return (
        not is_self
        and target.role == "STAFF"
        and not target.is_superuser
        and target.branch_id == actor.branch_id
    )


def get_staff_target_capabilities(actor, target):
    """Return actor-relative actions without exposing Django privilege flags."""
    return {
        "can_view": can_view_staff_target(actor, target),
        "can_edit": can_edit_staff_target(actor, target),
        "can_activate": can_manage_staff_activation_target(
            actor, target, activating=True,
        ),
        "can_deactivate": can_manage_staff_activation_target(
            actor, target, activating=False,
        ),
    }


def scope_staff_targets(queryset, actor, *, operation):
    """Apply the target scope used by staff list, detail, write and status APIs."""
    if not can_access_staff_management(actor):
        return queryset.none()
    if actor.role == "SUPER_ADMIN":
        return queryset
    if actor.role == "ADMIN":
        if operation in {"edit", "activate", "deactivate"}:
            return queryset.exclude(
                Q(role="SUPER_ADMIN") | Q(is_superuser=True)
            )
        return queryset
    if operation == "view":
        return queryset.filter(branch_id=actor.branch_id)
    if operation in {"edit", "activate", "deactivate"}:
        return queryset.filter(
            role="STAFF",
            is_superuser=False,
            branch_id=actor.branch_id,
        )
    return queryset.none()


class CanViewStaffDirectory(BasePermission):
    """Apply the business-role policy for staff directory reads."""

    message = "You do not have permission to view staff accounts."

    def has_permission(self, request, view):
        return can_access_staff_management(request.user)


class CanCreateStaffAccount(BasePermission):
    """Allow staff creation only for the approved business roles."""

    message = "You do not have permission to create staff accounts."

    def has_permission(self, request, view):
        return can_access_staff_management(request.user)


class CanUpdateStaffAccount(BasePermission):
    """Restrict profile writes by role and, for managers, branch."""

    message = "You do not have permission to update this staff account."

    def has_permission(self, request, view):
        return can_access_staff_management(request.user)

    def has_object_permission(self, request, view, obj):
        return can_edit_staff_target(request.user, obj)


class CanManageStaffActivation(BasePermission):
    """Enforce role, branch, and self-deactivation rules for status actions."""

    message = "You do not have permission to change this account's active status."

    def has_permission(self, request, view):
        return can_access_staff_management(request.user)

    def has_object_permission(self, request, view, obj):
        return can_manage_staff_activation_target(
            request.user, obj, activating=view.activate,
        )


class IsAdminOrManager(BasePermission):
    """
    Allows system administrators and branch managers.
    """

    def has_permission(self, request, view):
        user = request.user

        if not user or not user.is_authenticated:
            return False

        return (
            user.is_superuser
            or user.role in [
                "SUPER_ADMIN",
                "ADMIN",
                "BRANCH_MANAGER"
            ]
        )


class IsStaffMember(BasePermission):
    """
    Allows administrators, branch managers and staff.
    """

    def has_permission(self, request, view):
        user = request.user

        if not user or not user.is_authenticated:
            return False

        return (
            user.is_superuser
            or user.role in [
                "SUPER_ADMIN",
                "ADMIN",
                "BRANCH_MANAGER",
                "STAFF"
            ]
        )


class IsBranchStockMember(BasePermission):
    """Restrict stock visibility to staff assigned to a branch or admins."""

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        return user.is_superuser or user.role in ["SUPER_ADMIN", "ADMIN"] or (
            user.role in ["BRANCH_MANAGER", "STAFF"] and user.branch_id is not None
        )


class IsBranchOrderMember(BasePermission):
    """
    Allows employees to access orders belonging
    to their assigned branch.
    """

    def has_permission(self, request, view):
        user = request.user

        if not user or not user.is_authenticated:
            return False

        if user.is_superuser:
            return True

        if user.role in ["SUPER_ADMIN", "ADMIN"]:
            return True

        return (
            user.role in ["BRANCH_MANAGER", "STAFF"]
            and user.branch_id is not None
        )

    def has_object_permission(self, request, view, obj):
        user = request.user

        if user.is_superuser:
            return True

        if user.role in ["SUPER_ADMIN", "ADMIN"]:
            return True

        return (
            user.branch_id is not None
            and obj.branch_id == user.branch_id
        )


class IsBranchOrderManager(BasePermission):
    """
    Allows administrators and branch managers
    to perform management operations on orders.
    """

    def has_permission(self, request, view):
        user = request.user

        if not user or not user.is_authenticated:
            return False

        return (
            user.is_superuser
            or user.role in [
                "SUPER_ADMIN",
                "ADMIN",
                "BRANCH_MANAGER"
            ]
        )

    def has_object_permission(self, request, view, obj):
        user = request.user

        if user.is_superuser:
            return True

        if user.role in ["SUPER_ADMIN", "ADMIN"]:
            return True

        return (
            user.role == "BRANCH_MANAGER"
            and user.branch_id is not None
            and obj.branch_id == user.branch_id
        )
