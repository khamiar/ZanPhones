from django.contrib import admin
from django.contrib.auth import get_user_model
from django.test import Client, RequestFactory, TestCase
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework.exceptions import ValidationError

from branches.models import Branch, BranchStock, StockMovement
from branches.services import record_stock_movement
from products.models import Category, Product


User = get_user_model()


class BranchStockAdminTests(TestCase):
    def setUp(self):
        self.branch = Branch.objects.create(
            name="Admin inventory branch", city="Zanzibar", address="Address",
            whatsapp_number="255700000031",
        )
        category = Category.objects.create(name="Admin inventory", slug="admin-inventory")
        self.product = Product.objects.create(
            category=category, name="Admin stock phone", sku="ADMIN-STOCK-1",
            price_tzs=100, price_usd=1,
        )
        self.stock = BranchStock.objects.create(
            branch=self.branch, product=self.product, quantity=6,
        )
        self.admin_user = User.objects.create_user(
            username="inventory-admin",
            password="test-password",
            role=User.Role.ADMIN,
            is_staff=True,
            is_superuser=True,
        )
        self.client = Client()
        self.client.force_login(self.admin_user)

    def test_existing_stock_is_viewable_but_quantity_is_not_editable(self):
        model_admin = admin.site._registry[BranchStock]
        request = RequestFactory().get("/admin/branches/branchstock/")
        request.user = self.admin_user

        self.assertIn("quantity", model_admin.get_readonly_fields(request, self.stock))
        self.assertTrue(model_admin.has_view_permission(request, self.stock))

        list_response = self.client.get(reverse("admin:branches_branchstock_changelist"))
        detail_response = self.client.get(
            reverse("admin:branches_branchstock_change", args=[self.stock.pk]),
        )
        self.assertEqual(list_response.status_code, 200)
        self.assertEqual(detail_response.status_code, 200)
        self.assertContains(detail_response, "6")
        self.assertNotContains(detail_response, 'name="quantity"')

    def test_admin_post_cannot_change_branch_stock_quantity(self):
        url = reverse("admin:branches_branchstock_change", args=[self.stock.pk])
        response = self.client.post(url, {
            "branch": self.branch.pk,
            "product": self.product.pk,
            "quantity": "99",
            "_save": "Save",
        })

        self.assertIn(response.status_code, (200, 302))
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity, 6)

    def test_admin_cannot_add_or_delete_branch_stock_records(self):
        model_admin = admin.site._registry[BranchStock]
        request = RequestFactory().get("/admin/branches/branchstock/")
        request.user = self.admin_user

        self.assertFalse(model_admin.has_add_permission(request))
        self.assertFalse(model_admin.has_delete_permission(request, self.stock))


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


class StockMovementServiceTests(TestCase):
    def setUp(self):
        self.branch = Branch.objects.create(
            name="Ledger branch", city="Zanzibar", address="Ledger address",
            whatsapp_number="255700000011",
        )
        category = Category.objects.create(name="Ledger phones", slug="ledger-phones")
        self.product = Product.objects.create(
            category=category, name="Ledger phone", sku="LEDGER-1",
            price_tzs=100, price_usd=1,
        )
        self.stock = BranchStock.objects.create(
            branch=self.branch, product=self.product, quantity=10,
        )

    def record(self, movement_type, quantity):
        return record_stock_movement(
            branch=self.branch,
            product=self.product,
            movement_type=movement_type,
            quantity=quantity,
        )

    def test_opening_received_returned_and_positive_adjustment_increase_stock(self):
        for movement_type in (
            StockMovement.MovementType.OPENING,
            StockMovement.MovementType.RECEIVED,
            StockMovement.MovementType.RETURNED,
            StockMovement.MovementType.ADJUSTMENT_IN,
        ):
            with self.subTest(movement_type=movement_type):
                movement = self.record(movement_type, 2)
                self.stock.refresh_from_db()
                self.assertEqual(movement.quantity, 2)
        self.assertEqual(self.stock.quantity, 18)
        self.assertEqual(StockMovement.objects.count(), 4)

    def test_damaged_and_negative_adjustments_decrease_stock(self):
        self.record(StockMovement.MovementType.DAMAGED, 2)
        self.record(StockMovement.MovementType.ADJUSTMENT_OUT, 3)
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity, 5)

    def test_insufficient_stock_does_not_change_balance_or_create_movement(self):
        with self.assertRaises(ValidationError):
            self.record(StockMovement.MovementType.DAMAGED, 11)
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity, 10)
        self.assertEqual(StockMovement.objects.count(), 0)

    def test_inbound_movement_creates_missing_branch_stock_row(self):
        other_product = Product.objects.create(
            category=self.product.category, name="Unstocked phone", sku="LEDGER-2",
            price_tzs=100, price_usd=1,
        )
        movement = record_stock_movement(
            branch=self.branch,
            product=other_product,
            movement_type=StockMovement.MovementType.RECEIVED,
            quantity=4,
        )
        created_stock = BranchStock.objects.get(branch=self.branch, product=other_product)
        self.assertEqual(created_stock.quantity, 4)
        self.assertEqual(movement.product, other_product)

    def test_outbound_movement_without_branch_stock_is_rejected(self):
        other_product = Product.objects.create(
            category=self.product.category, name="Unstocked phone", sku="LEDGER-3",
            price_tzs=100, price_usd=1,
        )
        with self.assertRaises(ValidationError):
            record_stock_movement(
                branch=self.branch,
                product=other_product,
                movement_type=StockMovement.MovementType.DAMAGED,
                quantity=1,
            )
        self.assertFalse(BranchStock.objects.filter(branch=self.branch, product=other_product).exists())

    def test_zero_negative_and_non_integer_quantities_are_rejected(self):
        for quantity in (0, -1, 1.5, True):
            with self.subTest(quantity=quantity):
                with self.assertRaises(ValidationError):
                    self.record(StockMovement.MovementType.RECEIVED, quantity)
        self.assertEqual(StockMovement.objects.count(), 0)


class StockMovementAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.url = reverse("stock-movement-list")
        self.branch_a = Branch.objects.create(
            name="Movement A", city="Zanzibar", address="A",
            whatsapp_number="255700000021",
        )
        self.branch_b = Branch.objects.create(
            name="Movement B", city="Pemba", address="B",
            whatsapp_number="255700000022",
        )
        category = Category.objects.create(name="Movement accessories", slug="movement-accessories")
        self.product = Product.objects.create(
            category=category, name="Movement charger", sku="MOVE-1",
            price_tzs=10, price_usd=1,
        )
        self.stock_a = BranchStock.objects.create(
            branch=self.branch_a, product=self.product, quantity=5,
        )
        self.stock_b = BranchStock.objects.create(
            branch=self.branch_b, product=self.product, quantity=8,
        )

    def user(self, role, branch=None, *, is_superuser=False):
        return User.objects.create_user(
            username=f"movement-{role.lower()}-{branch.pk if branch else 'system'}",
            password="test-password",
            role=role,
            branch=branch,
            is_superuser=is_superuser,
            is_staff=is_superuser,
        )

    def payload(self, branch=None, **overrides):
        data = {
            "branch": (branch or self.branch_a).pk,
            "product": self.product.pk,
            "movement_type": "RECEIVED",
            "quantity": 2,
            "note": "Supplier delivery",
        }
        data.update(overrides)
        return data

    def test_staff_can_view_own_branch_movement_history_only(self):
        StockMovement.objects.create(
            branch=self.branch_a, product=self.product,
            movement_type=StockMovement.MovementType.OPENING, quantity=5,
        )
        StockMovement.objects.create(
            branch=self.branch_b, product=self.product,
            movement_type=StockMovement.MovementType.OPENING, quantity=8,
        )
        self.client.force_authenticate(self.user(User.Role.STAFF, self.branch_a))
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["branch"], self.branch_a.pk)

    def test_staff_cannot_record_manual_movements(self):
        self.client.force_authenticate(self.user(User.Role.STAFF, self.branch_a))
        response = self.client.post(self.url, self.payload(), format="json")
        self.assertEqual(response.status_code, 403)
        self.stock_a.refresh_from_db()
        self.assertEqual(self.stock_a.quantity, 5)

    def test_branch_manager_can_record_own_branch_but_not_other_branch(self):
        self.client.force_authenticate(self.user(User.Role.BRANCH_MANAGER, self.branch_a))
        own = self.client.post(self.url, self.payload(), format="json")
        other = self.client.post(self.url, self.payload(branch=self.branch_b), format="json")
        self.assertEqual(own.status_code, 201)
        self.assertEqual(other.status_code, 400)
        self.stock_a.refresh_from_db()
        self.stock_b.refresh_from_db()
        self.assertEqual(self.stock_a.quantity, 7)
        self.assertEqual(self.stock_b.quantity, 8)
        self.assertEqual(StockMovement.objects.get().performed_by.role, User.Role.BRANCH_MANAGER)

    def test_admin_and_super_admin_can_record_across_branches(self):
        for role in (User.Role.ADMIN, User.Role.SUPER_ADMIN):
            with self.subTest(role=role):
                self.client.force_authenticate(self.user(role))
                response = self.client.post(
                    self.url,
                    self.payload(branch=self.branch_b, note=f"{role} received stock"),
                    format="json",
                )
                self.assertEqual(response.status_code, 201)
        self.stock_b.refresh_from_db()
        self.assertEqual(self.stock_b.quantity, 12)

    def test_django_superuser_with_branch_manager_role_can_record_across_branches(self):
        user = self.user(
            User.Role.BRANCH_MANAGER,
            self.branch_a,
            is_superuser=True,
        )
        self.client.force_authenticate(user)

        response = self.client.post(
            self.url,
            self.payload(branch=self.branch_b),
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.stock_b.refresh_from_db()
        self.assertEqual(self.stock_b.quantity, 10)
        self.assertEqual(StockMovement.objects.get().performed_by, user)

    def test_manual_sales_and_transfers_are_rejected(self):
        self.client.force_authenticate(self.user(User.Role.ADMIN))
        for movement_type in ("SOLD", "TRANSFER_IN", "TRANSFER_OUT"):
            with self.subTest(movement_type=movement_type):
                response = self.client.post(
                    self.url,
                    self.payload(movement_type=movement_type),
                    format="json",
                )
                self.assertEqual(response.status_code, 400)
        self.assertEqual(StockMovement.objects.count(), 0)

    def test_movement_history_has_no_update_or_delete_endpoint(self):
        self.client.force_authenticate(self.user(User.Role.ADMIN))
        for method in ("put", "patch", "delete"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(self.url, {}, format="json")
                self.assertEqual(response.status_code, 405)
