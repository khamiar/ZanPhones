from django.contrib import admin
from .models import Branch, BranchStock


admin.site.register(Branch)


@admin.register(BranchStock)
class BranchStockAdmin(admin.ModelAdmin):
    """Expose balances for inspection without a ledger-bypassing write path."""

    list_display = ("branch", "product", "quantity", "updated_at")
    fields = ("branch", "product", "quantity", "updated_at")
    readonly_fields = fields

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
