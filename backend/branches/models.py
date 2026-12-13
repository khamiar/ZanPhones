from django.db import models
from django.conf import settings
from django.core.validators import MinValueValidator


class Branch(models.Model):

    name = models.CharField(max_length=150)

    city = models.CharField(max_length=100)

    address = models.TextField()

    whatsapp_number = models.CharField(max_length=20)

    is_active = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name

class BranchStock(models.Model):

    branch = models.ForeignKey(
        Branch,
        on_delete=models.CASCADE,
        related_name="stock_items"
    )

    product = models.ForeignKey(
        "products.Product",
        on_delete=models.PROTECT,
        related_name="branch_stock"
    )

    quantity = models.PositiveIntegerField(default=0)

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["branch", "product"],
                name="unique_product_per_branch"
            )
        ]

    def __str__(self):
        return f"{self.product.name} - {self.branch.name}"


class StockMovement(models.Model):
    class MovementType(models.TextChoices):
        OPENING = "OPENING", "Opening stock"
        RECEIVED = "RECEIVED", "Stock received"
        RETURNED = "RETURNED", "Customer return"
        SOLD = "SOLD", "Stock sold"
        DAMAGED = "DAMAGED", "Damaged stock"
        ADJUSTMENT_IN = "ADJUSTMENT_IN", "Positive adjustment"
        ADJUSTMENT_OUT = "ADJUSTMENT_OUT", "Negative adjustment"
        TRANSFER_IN = "TRANSFER_IN", "Transfer received"
        TRANSFER_OUT = "TRANSFER_OUT", "Transfer sent"

    INBOUND_TYPES = frozenset({
        MovementType.OPENING,
        MovementType.RECEIVED,
        MovementType.RETURNED,
        MovementType.ADJUSTMENT_IN,
        MovementType.TRANSFER_IN,
    })
    OUTBOUND_TYPES = frozenset({
        MovementType.SOLD,
        MovementType.DAMAGED,
        MovementType.ADJUSTMENT_OUT,
        MovementType.TRANSFER_OUT,
    })

    branch = models.ForeignKey(
        Branch,
        on_delete=models.PROTECT,
        related_name="stock_movements",
    )
    product = models.ForeignKey(
        "products.Product",
        on_delete=models.PROTECT,
        related_name="stock_movements",
    )
    movement_type = models.CharField(max_length=20, choices=MovementType.choices)
    quantity = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    performed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="stock_movements",
    )
    order = models.ForeignKey(
        "orders.Order",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="stock_movements",
    )
    note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at", "-id")
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity__gt=0),
                name="stock_movement_quantity_gt_zero",
            ),
        ]
        indexes = [
            models.Index(
                fields=("branch", "product", "-created_at"),
                name="stock_move_branch_prod_time",
            ),
            models.Index(
                fields=("movement_type", "-created_at"),
                name="stock_move_type_time",
            ),
        ]

    def __str__(self):
        return f"{self.get_movement_type_display()} · {self.product} · {self.quantity}"
