from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from branches.models import Branch, BranchStock
from products.models import Category, Product


User = get_user_model()


class BranchStockPermissionTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.url = reverse("branchstock-list")
        self.branch_a = Branch.objects.create(name="A", city="Zanzibar", address="A", whatsapp_number="255700000001")
        self.branch_b = Branch.objects.create(name="B", city="Pemba", address="B", whatsapp_number="255700000002")
        category = Category.objects.create(name="Phones", slug="phones")
        self.product = Product.objects.create(category=category, name="Phone", sku="PHONE-1", price_tzs=1, price_usd=1)
        self.stock_a = BranchStock.objects.create(branch=self.branch_a, product=self.product, quantity=3)
        self.stock_b = BranchStock.objects.create(branch=self.branch_b, product=self.product, quantity=7)

    def user(self, role, branch=None):
        return User.objects.create_user(username=f"{role}-{branch.pk if branch else 'none'}", password="test-password", role=role, branch=branch)

    def test_anonymous_cannot_read_stock(self):
        self.assertIn(self.client.get(self.url).status_code, (401, 403))

    def test_staff_sees_only_assigned_branch_stock(self):
        self.client.force_authenticate(self.user(User.Role.STAFF, self.branch_a))
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data], [self.stock_a.id])

    def test_branch_manager_cannot_read_another_branch_stock(self):
        self.client.force_authenticate(self.user(User.Role.BRANCH_MANAGER, self.branch_a))
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data], [self.stock_a.id])

    def test_admin_retains_cross_branch_stock_access(self):
        self.client.force_authenticate(self.user(User.Role.ADMIN))
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual({row["id"] for row in response.data}, {self.stock_a.id, self.stock_b.id})
