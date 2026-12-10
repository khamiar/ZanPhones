from django.contrib.admin.apps import AdminConfig


class ZanPhonesAdminConfig(AdminConfig):
    """Use the application AdminSite with a superuser-only access policy."""

    default_site = "accounts.admin_site.SuperuserOnlyAdminSite"
