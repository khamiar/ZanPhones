from rest_framework import serializers
from django.core.exceptions import ValidationError
from .models import Category, Product, ProductImage


def validate_product_image_size(image):
    if image.size > 10 * 1024 * 1024:
        raise ValidationError("Product images must be 10 MB or smaller.")


class CategorySerializer(serializers.ModelSerializer):

    class Meta:
        model = Category
        fields = "__all__"


class ProductImageSerializer(serializers.ModelSerializer):

    image = serializers.ImageField(validators=[validate_product_image_size])

    class Meta:
        model = ProductImage
        fields = "__all__"


class ProductSerializer(serializers.ModelSerializer):

    images = ProductImageSerializer(many=True, read_only=True)

    category_name = serializers.CharField(
        source="category.name",
        read_only=True
    )

    class Meta:
        model = Product
        fields = [
            "id",
            "category",
            "category_name",
            "name",
            "sku",
            "description",
            "price_tzs",
            "price_usd",
            "is_active",
            "images",
            "created_at",
        ]
