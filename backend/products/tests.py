from django.test import TestCase
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from .serializers import validate_product_image_size

# Create your tests here.


class ProductImageValidationTests(TestCase):
    def test_images_over_ten_megabytes_are_rejected(self):
        image = SimpleUploadedFile("oversized.jpg", b"x" * (10 * 1024 * 1024 + 1))
        with self.assertRaises(ValidationError):
            validate_product_image_size(image)
