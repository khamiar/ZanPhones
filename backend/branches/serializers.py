from rest_framework import serializers
from products.models import Product
from .models import Branch, BranchStock, StockMovement
from .services import MANUAL_MOVEMENT_TYPES, record_stock_movement


class BranchSerializer(serializers.ModelSerializer):

    class Meta:
        model = Branch
        fields = "__all__"


class BranchStockSerializer(serializers.ModelSerializer):

    product_name = serializers.CharField(
        source="product.name",
        read_only=True
    )

    branch_name = serializers.CharField(
        source="branch.name",
        read_only=True
    )

    class Meta:
        model = BranchStock
        fields = [
            "id",
            "branch",
            "branch_name",
            "product",
            "product_name",
            "quantity",
            "updated_at",
        ]


class StockMovementSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    movement_type_label = serializers.CharField(
        source="get_movement_type_display",
        read_only=True,
    )
    performed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = StockMovement
        fields = (
            "id", "branch", "branch_name", "product", "product_name",
            "movement_type", "movement_type_label", "quantity", "performed_by",
            "performed_by_name", "order", "note", "created_at",
        )
        read_only_fields = fields

    def get_performed_by_name(self, obj):
        if obj.performed_by is None:
            return "System / unknown"
        return obj.performed_by.get_full_name() or obj.performed_by.get_username()


class StockMovementCreateSerializer(serializers.Serializer):
    branch = serializers.PrimaryKeyRelatedField(
        queryset=Branch.objects.filter(is_active=True),
    )
    product = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.filter(is_active=True),
    )
    movement_type = serializers.ChoiceField(choices=StockMovement.MovementType.choices)
    quantity = serializers.IntegerField(min_value=1)
    note = serializers.CharField(required=False, allow_blank=True, trim_whitespace=True)

    def validate(self, attrs):
        movement_type = attrs["movement_type"]
        if movement_type not in MANUAL_MOVEMENT_TYPES:
            raise serializers.ValidationError({
                "movement_type": "Sales are recorded by checkout; transfers are not yet available.",
            })

        actor = self.context["request"].user
        if (
            not actor.is_superuser
            and actor.role == "BRANCH_MANAGER"
            and attrs["branch"].pk != actor.branch_id
        ):
            raise serializers.ValidationError({
                "branch": "Branch managers can record movements only for their assigned branch.",
            })
        return attrs

    def create(self, validated_data):
        actor = self.context["request"].user
        return record_stock_movement(
            **validated_data,
            performed_by=actor,
        )
