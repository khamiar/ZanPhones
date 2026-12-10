from django.contrib.admin import AdminSite
from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth.forms import AuthenticationForm
from django.core.exceptions import ValidationError
from django.utils.translation import gettext_lazy as _


class SuperuserAdminAuthenticationForm(AdminAuthenticationForm):
    """Allow only active Django superusers to start an Admin session."""

    error_messages = {
        **AdminAuthenticationForm.error_messages,
        "invalid_login": _(
            "Please enter the correct username and password for a Django superuser account."
        ),
    }

    def confirm_login_allowed(self, user):
        # Keep Django's normal inactive-account check, but do not use the
        # default AdminAuthenticationForm's additional is_staff requirement.
        AuthenticationForm.confirm_login_allowed(self, user)
        if not user.is_superuser:
            raise ValidationError(
                self.error_messages["invalid_login"],
                code="invalid_login",
                params={"username": self.username_field.verbose_name},
            )


class SuperuserOnlyAdminSite(AdminSite):
    """Central Admin boundary: active Django superusers only."""

    login_form = SuperuserAdminAuthenticationForm

    def has_permission(self, request):
        user = request.user
        return bool(user and user.is_active and user.is_superuser)
