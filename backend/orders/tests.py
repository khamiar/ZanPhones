from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from branches.models import Branch, BranchStock, StockMovement
from products.models import Category, Product
from .models import Customer, Order, OrderItem


User = get_user_model()


class CheckoutAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.create_url = reverse("order-create")
        self.branch = Branch.objects.create(
            name="Stone Town", city="Zanzibar", address="Market Street",
            whatsapp_number="255712345678",
        )
        category = Category.objects.create(name="Phones", slug="phones")
        self.product = Product.objects.create(
            category=category, name="Test phone", sku="TEST-PHONE-1",
            description="Test item", price_tzs=Decimal("850000.00"),
            price_usd=Decimal("325.00"),
        )
        self.stock = BranchStock.objects.create(
            branch=self.branch, product=self.product, quantity=10,
        )

    def payload(self, **overrides):
        data = {
            "customer": {"name": "Amina Hassan", "phone": "0712345678"},
            "branch_id": self.branch.id,
            "currency": "TZS",
            "items": [{"product_id": self.product.id, "quantity": 2}],
        }
        data.update(overrides)
        return data

    def post_order(self, data=None):
        return self.client.post(
            self.create_url, data if data is not None else self.payload(),
            format="json",
        )

    def test_valid_order_creates_order_items_and_returns_response(self):
        response = self.post_order()

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        order = Order.objects.get()
        self.assertEqual(order.customer.full_name, "Amina Hassan")
        self.assertEqual(order.branch, self.branch)
        self.assertEqual(order.status, Order.Status.PENDING)
        self.assertEqual(order.total_amount, Decimal("1700000.00"))
        self.assertEqual(order.items.count(), 1)
        self.assertEqual(response.data["customer_phone"], "0712345678")
        self.assertIn("whatsapp_link", response.data)
        movement = StockMovement.objects.get()
        self.assertEqual(movement.branch, self.branch)
        self.assertEqual(movement.product, self.product)
        self.assertEqual(movement.movement_type, StockMovement.MovementType.SOLD)
        self.assertEqual(movement.quantity, 2)
        self.assertEqual(movement.order, order)
        self.assertIsNone(movement.performed_by)

    def test_missing_or_blank_customer_information_is_rejected(self):
        for customer in (None, {}, {"name": "Amina", "phone": ""}):
            with self.subTest(customer=customer):
                data = self.payload()
                if customer is None:
                    del data["customer"]
                else:
                    data["customer"] = customer
                response = self.post_order(data)
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Order.objects.count(), 0)

    def test_missing_and_invalid_branch_are_rejected(self):
        missing = self.payload()
        del missing["branch_id"]
        self.assertEqual(self.post_order(missing).status_code, 400)
        self.assertEqual(self.post_order(self.payload(branch_id=99999)).status_code, 400)
        self.assertEqual(self.post_order(self.payload(branch_id="not-a-number")).status_code, 400)
        self.assertEqual(Order.objects.count(), 0)

    def test_inactive_branch_is_rejected(self):
        self.branch.is_active = False
        self.branch.save(update_fields=["is_active"])

        response = self.post_order()

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(self.stock.quantity, 10)

    def test_empty_items_are_rejected(self):
        response = self.post_order(self.payload(items=[]))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Order.objects.count(), 0)

    def test_product_without_branch_stock_is_rejected(self):
        response = self.post_order(self.payload(items=[{"product_id": 99999, "quantity": 1}]))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(self.stock.quantity, 10)

    def test_inactive_product_is_rejected(self):
        self.product.is_active = False
        self.product.save(update_fields=["is_active"])

        response = self.post_order()

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(self.stock.quantity, 10)

    def test_zero_and_negative_quantities_are_rejected(self):
        for quantity in (0, -1):
            with self.subTest(quantity=quantity):
                response = self.post_order(self.payload(items=[{
                    "product_id": self.product.id, "quantity": quantity,
                }]))
                self.assertEqual(response.status_code, 400)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(self.stock.quantity, 10)

    def test_duplicate_product_ids_are_rejected(self):
        response = self.post_order(self.payload(items=[
            {"product_id": self.product.id, "quantity": 1},
            {"product_id": self.product.id, "quantity": 1},
        ]))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(self.stock.quantity, 10)

    def test_successful_order_deducts_stock(self):
        response = self.post_order()

        self.assertEqual(response.status_code, 201)
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity, 8)

    def test_insufficient_stock_is_rejected_without_deduction(self):
        self.stock.quantity = 1
        self.stock.save(update_fields=["quantity"])

        response = self.post_order()

        self.assertEqual(response.status_code, 400)
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity, 1)
        self.assertEqual(Order.objects.count(), 0)

    def test_order_cannot_make_stock_negative(self):
        response = self.post_order(self.payload(items=[{
            "product_id": self.product.id, "quantity": 11,
        }]))

        self.assertEqual(response.status_code, 400)
        self.stock.refresh_from_db()
        self.assertGreaterEqual(self.stock.quantity, 0)

    def test_failed_order_item_write_rolls_back_customer_order_and_stock(self):
        with patch("orders.serializers.OrderItem.objects.create", side_effect=IntegrityError("simulated item failure")):
            with self.assertRaises(IntegrityError):
                self.post_order()

        self.assertEqual(Customer.objects.count(), 0)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(OrderItem.objects.count(), 0)
        self.assertEqual(StockMovement.objects.count(), 0)
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity, 10)

    def test_failed_sold_movement_rolls_back_order_items_and_stock(self):
        with patch("branches.services.StockMovement.objects.create", side_effect=IntegrityError("simulated ledger failure")):
            with self.assertRaises(IntegrityError):
                self.post_order()

        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(OrderItem.objects.count(), 0)
        self.assertEqual(StockMovement.objects.count(), 0)
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity, 10)

    def test_tzs_prices_are_snapshotted_and_summed(self):
        response = self.post_order(self.payload(currency="TZS"))

        self.assertEqual(response.status_code, 201)
        item = OrderItem.objects.get()
        self.assertEqual(item.unit_price, Decimal("850000.00"))
        self.assertEqual(item.subtotal, Decimal("1700000.00"))
        self.assertEqual(Order.objects.get().total_amount, Decimal("1700000.00"))

    def test_usd_prices_are_snapshotted_and_summed(self):
        response = self.post_order(self.payload(currency="USD"))

        self.assertEqual(response.status_code, 201)
        item = OrderItem.objects.get()
        self.assertEqual(item.unit_price, Decimal("325.00"))
        self.assertEqual(item.subtotal, Decimal("650.00"))
        self.assertEqual(Order.objects.get().total_amount, Decimal("650.00"))

    def test_checkout_is_public(self):
        response = self.post_order()
        self.assertEqual(response.status_code, 201)


class OrderPermissionTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.branch_a = Branch.objects.create(
            name="Branch A", city="Zanzibar", address="Address A",
            whatsapp_number="255700000001",
        )
        self.branch_b = Branch.objects.create(
            name="Branch B", city="Pemba", address="Address B",
            whatsapp_number="255700000002",
        )
        self.customer = Customer.objects.create(full_name="Test Customer", phone_number="0700000000")
        self.order_a = Order.objects.create(customer=self.customer, branch=self.branch_a)
        self.order_b = Order.objects.create(customer=self.customer, branch=self.branch_b)

    def make_user(self, role, branch=None, **flags):
        return User.objects.create_user(
            username=f"{role.lower()}-{branch.id if branch else 'none'}",
            password="test-password", role=role, branch=branch, **flags,
        )

    def test_staff_can_only_list_and_retrieve_orders_for_assigned_branch(self):
        staff = self.make_user(User.Role.STAFF, self.branch_a)
        self.client.force_authenticate(staff)

        response = self.client.get(reverse("order-list"))
        hidden_order = self.client.get(reverse("order-detail", args=[self.order_b.id]))
        visible_order = self.client.get(reverse("order-detail", args=[self.order_a.id]))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["id"], self.order_a.id)
        self.assertEqual(hidden_order.status_code, 404)
        self.assertEqual(visible_order.status_code, 200)

    def test_staff_without_branch_cannot_access_orders(self):
        staff = self.make_user(User.Role.STAFF)
        self.client.force_authenticate(staff)

        response = self.client.get(reverse("order-list"))

        self.assertEqual(response.status_code, 403)

    def test_branch_manager_is_scoped_to_assigned_branch(self):
        manager = self.make_user(User.Role.BRANCH_MANAGER, self.branch_a)
        self.client.force_authenticate(manager)

        response = self.client.get(reverse("order-list"))
        other_branch_order = self.client.get(reverse("order-detail", args=[self.order_b.id]))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(other_branch_order.status_code, 404)

    def test_admin_can_list_orders_across_branches(self):
        admin = self.make_user(User.Role.ADMIN)
        self.client.force_authenticate(admin)

        response = self.client.get(reverse("order-list"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)

    def test_anonymous_user_cannot_list_orders(self):
        response = self.client.get(reverse("order-list"))
        self.assertIn(response.status_code, (401, 403))


class PublicCatalogPermissionTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        category = Category.objects.create(name="Accessories", slug="accessories")
        self.product = Product.objects.create(
            category=category, name="Public charger", sku="PUBLIC-CHARGER",
            price_tzs=Decimal("25000.00"), price_usd=Decimal("10.00"),
        )
        self.branch = Branch.objects.create(
            name="Public branch", city="Zanzibar", address="Public address",
            whatsapp_number="255711111111",
        )
        self.inactive_branch = Branch.objects.create(
            name="Inactive branch", city="Pemba", address="Hidden address",
            whatsapp_number="255722222222", is_active=False,
        )

    def test_product_catalog_is_public(self):
        response = self.client.get(reverse("product-list"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["id"], self.product.id)

    def test_branch_listing_is_public_and_hides_inactive_branches(self):
        response = self.client.get(reverse("branch-list"))

        self.assertEqual(response.status_code, 200)
        returned_ids = {branch["id"] for branch in response.data}
        self.assertIn(self.branch.id, returned_ids)
        self.assertNotIn(self.inactive_branch.id, returned_ids)

    def test_currency_configuration_is_public(self):
        response = self.client.get(reverse("currencyconfig-list"))
        self.assertEqual(response.status_code, 200)

    def test_product_writes_require_manager_permissions(self):
        category = self.product.category
        payload = {
            "category": category.id, "name": "New charger", "sku": "NEW-CHARGER",
            "price_tzs": "30000.00", "price_usd": "12.00", "description": "New",
        }
        anonymous_response = self.client.post(reverse("product-list"), payload, format="json")
        staff = User.objects.create_user(username="catalog-staff", password="pass", role=User.Role.STAFF)
        self.client.force_authenticate(staff)
        staff_response = self.client.post(reverse("product-list"), payload, format="json")
        manager = User.objects.create_user(username="catalog-manager", password="pass", role=User.Role.BRANCH_MANAGER)
        self.client.force_authenticate(manager)
        manager_response = self.client.post(reverse("product-list"), payload, format="json")

        self.assertIn(anonymous_response.status_code, (401, 403))
        self.assertEqual(staff_response.status_code, 403)
        self.assertEqual(manager_response.status_code, 201)
