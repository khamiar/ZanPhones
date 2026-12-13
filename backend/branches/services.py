from django.db import transaction
from rest_framework.exceptions import ValidationError
from products.models import Product

from .models import Branch, BranchStock, StockMovement


MANUAL_MOVEMENT_TYPES = frozenset({
    StockMovement.MovementType.OPENING,
    StockMovement.MovementType.RECEIVED,
    StockMovement.MovementType.RETURNED,
    StockMovement.MovementType.DAMAGED,
    StockMovement.MovementType.ADJUSTMENT_IN,
    StockMovement.MovementType.ADJUSTMENT_OUT,
})


@transaction.atomic
def record_stock_movement(
    *,
    branch,
    product,
    movement_type,
    quantity,
    performed_by=None,
    order=None,
    note="",
    locked_stock=None,
):
    """Atomically update a branch balance and append its ledger row."""
    if movement_type not in StockMovement.MovementType.values:
        raise ValidationError({"movement_type": "Select a valid stock movement type."})
    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity <= 0:
        raise ValidationError({"quantity": "Quantity must be a positive whole number."})

    try:
        branch = Branch.objects.get(pk=branch.pk, is_active=True)
    except (AttributeError, Branch.DoesNotExist) as exc:
        raise ValidationError({"branch": "Select an active branch."}) from exc

    try:
        product = Product.objects.get(pk=product.pk)
    except (AttributeError, Product.DoesNotExist) as exc:
        raise ValidationError({"product": "Select an existing product."}) from exc

    if locked_stock is not None:
        stock = locked_stock
    else:
        try:
            stock = BranchStock.objects.select_for_update().get(
                branch=branch,
                product=product,
            )
        except BranchStock.DoesNotExist as exc:
            if movement_type not in StockMovement.INBOUND_TYPES:
                raise ValidationError({
                    "product": "This product has no stock balance at the selected branch.",
                }) from exc

            # A branch row serializes creation of a previously absent balance.
            # Recheck after acquiring it so concurrent receipts cannot create
            # duplicate branch/product rows.
            branch = Branch.objects.select_for_update().get(
                pk=branch.pk,
                is_active=True,
            )
            try:
                stock = BranchStock.objects.select_for_update().get(
                    branch=branch,
                    product=product,
                )
            except BranchStock.DoesNotExist:
                stock = BranchStock.objects.create(
                    branch=branch,
                    product=product,
                    quantity=0,
                )

    if stock.branch_id != branch.pk or stock.product_id != product.pk:
        raise ValidationError({"product": "The locked stock record does not match this movement."})

    if movement_type in StockMovement.INBOUND_TYPES:
        next_quantity = stock.quantity + quantity
    elif movement_type in StockMovement.OUTBOUND_TYPES:
        next_quantity = stock.quantity - quantity
    else:
        raise ValidationError({"movement_type": "This movement type has no stock direction."})

    if next_quantity < 0:
        raise ValidationError({"quantity": f"Insufficient stock. Available: {stock.quantity}."})

    stock.quantity = next_quantity
    stock.save(update_fields=["quantity", "updated_at"])

    return StockMovement.objects.create(
        branch=branch,
        product=product,
        movement_type=movement_type,
        quantity=quantity,
        performed_by=performed_by,
        order=order,
        note=note,
    )
