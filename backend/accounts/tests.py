from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from branches.models import Branch, BranchStock
from orders.models import Customer, Order
from products.models import Category, Product
from .serializers import CurrentUserSerializer


User = get_user_model()


class StaffAuthenticationAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.branch = Branch.objects.create(
            name="Stone Town", city="Zanzibar", address="Town center",
            whatsapp_number="255712345678",
        )
        self.other_branch = Branch.objects.create(
            name="Chake Chake", city="Pemba", address="Main road",
            whatsapp_number="255712345679",
        )
        category = Category.objects.create(name="Phones", slug="phones")
        self.product = Product.objects.create(
            category=category, name="Test phone", sku="TEST-PHONE",
            price_tzs=1000, price_usd=1,
        )
        self.own_stock = BranchStock.objects.create(
            branch=self.branch, product=self.product, quantity=4,
        )
        self.other_stock = BranchStock.objects.create(
            branch=self.other_branch, product=self.product, quantity=9,
        )
        self.user = User.objects.create_user(
            username="staff.one", email="staff@example.test", password="Strong-test-pass-123",
            first_name="Asha", last_name="Salim", role=User.Role.STAFF, branch=self.branch,
        )
        self.login_url = reverse("auth-login")
        self.refresh_url = reverse("auth-refresh")
        self.logout_url = reverse("auth-logout")
        self.me_url = reverse("auth-me")
        self.stock_url = reverse("branchstock-list")

    def login(self, identifier="staff.one", password="Strong-test-pass-123"):
        return self.client.post(
            self.login_url,
            {"username_or_email": identifier, "password": password},
            format="json",
        )

    def test_login_with_username_returns_tokens_and_basic_user_data(self):
        response = self.login()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        self.assertEqual(response.data["user"], {
            "id": self.user.id, "username": "staff.one", "full_name": "Asha Salim",
            "email": "staff@example.test", "role": User.Role.STAFF,
            "branch_id": self.branch.id, "branch_name": self.branch.name, "is_active": True,
            "is_superuser": False,
        })
        self.assertNotEqual(self.user.password, "Strong-test-pass-123")

    def test_login_with_email_is_supported(self):
        response = self.login(identifier="STAFF@example.test")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["user"]["id"], self.user.id)

    def test_incorrect_password_and_unknown_identifier_use_generic_error(self):
        incorrect_password = "wrong-password"
        unknown_password = "another-submitted-password"
        incorrect = self.login(password=incorrect_password)
        unknown = self.login(identifier="nobody@example.test", password=unknown_password)
        self.assertEqual(incorrect.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(unknown.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(incorrect.data, unknown.data)
        self.assertEqual(incorrect.data["detail"], "Invalid username/email or password.")
        for response in (incorrect, unknown):
            response_body = str(response.data)
            self.assertNotIn(incorrect_password, response_body)
            self.assertNotIn(unknown_password, response_body)
            self.assertNotIn("access", response.data)
            self.assertNotIn("refresh", response.data)

    def test_inactive_account_cannot_login(self):
        self.user.is_active = False
        self.user.save(update_fields=["is_active"])
        self.assertEqual(self.login().status_code, status.HTTP_401_UNAUTHORIZED)

    def test_inactive_account_cannot_refresh_or_use_access_token(self):
        tokens = self.login().data
        self.user.is_active = False
        self.user.save(update_fields=["is_active"])

        refresh = self.client.post(self.refresh_url, {"refresh": tokens["refresh"]}, format="json")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        current_user = self.client.get(self.me_url)
        self.assertEqual(refresh.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(current_user.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_current_user_requires_token_and_returns_profile(self):
        anonymous = self.client.get(self.me_url)
        tokens = self.login().data
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        response = self.client.get(self.me_url)
        self.assertEqual(anonymous.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["branch_id"], self.branch.id)
        self.assertEqual(response.data["role"], User.Role.STAFF)
        self.assertFalse(response.data["is_superuser"])

    def test_superuser_flag_is_separate_from_application_role_on_login_and_me(self):
        superuser = User.objects.create_user(
            username="zanAdmin", email="admin@example.test", password="Admin-test-pass-123",
            role=User.Role.STAFF, is_staff=True, is_superuser=True,
        )

        login_response = self.login(
            identifier=superuser.username,
            password="Admin-test-pass-123",
        )
        self.assertEqual(login_response.status_code, status.HTTP_200_OK)
        self.assertEqual(login_response.data["user"]["role"], User.Role.STAFF)
        self.assertTrue(login_response.data["user"]["is_superuser"])

        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {login_response.data['access']}"
        )
        profile_response = self.client.get(self.me_url)
        self.assertEqual(profile_response.status_code, status.HTTP_200_OK)
        self.assertEqual(profile_response.data["role"], User.Role.STAFF)
        self.assertTrue(profile_response.data["is_superuser"])

    def test_superuser_profile_field_is_read_only(self):
        serializer = CurrentUserSerializer(
            instance=self.user,
            data={"is_superuser": True},
            partial=True,
        )
        self.assertTrue(serializer.fields["is_superuser"].read_only)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_superuser)

    def test_refresh_rotates_and_blacklists_previous_refresh_token(self):
        tokens = self.login().data
        response = self.client.post(self.refresh_url, {"refresh": tokens["refresh"]}, format="json")
        old_refresh = self.client.post(self.refresh_url, {"refresh": tokens["refresh"]}, format="json")
        new_refresh = self.client.post(self.refresh_url, {"refresh": response.data["refresh"]}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(old_refresh.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(new_refresh.status_code, status.HTTP_200_OK)

    def test_invalid_refresh_token_is_rejected(self):
        response = self.client.post(self.refresh_url, {"refresh": "invalid"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_logout_blacklists_refresh_token_for_matching_authenticated_user(self):
        tokens = self.login().data
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        response = self.client.post(self.logout_url, {"refresh": tokens["refresh"]}, format="json")
        refresh_after_logout = self.client.post(self.refresh_url, {"refresh": tokens["refresh"]}, format="json")
        self.assertEqual(response.status_code, status.HTTP_205_RESET_CONTENT)
        self.assertEqual(refresh_after_logout.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_logout_rejects_refresh_token_belonging_to_another_user(self):
        another_user = User.objects.create_user(username="other", password="Another-pass-123")
        other_tokens = self.client.post(
            self.login_url,
            {"username_or_email": another_user.username, "password": "Another-pass-123"},
            format="json",
        ).data
        own_tokens = self.login().data
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {own_tokens['access']}")
        response = self.client.post(self.logout_url, {"refresh": other_tokens["refresh"]}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_logout_requires_access_token(self):
        tokens = self.login().data
        response = self.client.post(self.logout_url, {"refresh": tokens["refresh"]}, format="json")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_protected_stock_endpoint_rejects_anonymous_user(self):
        self.assertEqual(self.client.get(self.stock_url).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_staff_and_branch_manager_only_see_assigned_branch_stock(self):
        for role in (User.Role.STAFF, User.Role.BRANCH_MANAGER):
            with self.subTest(role=role):
                user = User.objects.create_user(
                    username=f"{role.lower()}-member", password="test-password",
                    role=role, branch=self.branch,
                )
                self.client.force_authenticate(user)
                response = self.client.get(self.stock_url)
                hidden = self.client.get(reverse("branchstock-detail", args=[self.other_stock.id]))
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual([row["id"] for row in response.data], [self.own_stock.id])
                self.assertEqual(hidden.status_code, status.HTTP_404_NOT_FOUND)

    def test_super_admin_and_admin_can_access_stock_across_branches(self):
        for role in (User.Role.SUPER_ADMIN, User.Role.ADMIN):
            with self.subTest(role=role):
                user = User.objects.create_user(username=role.lower(), password="test-password", role=role)
                self.client.force_authenticate(user)
                response = self.client.get(self.stock_url)
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual({row["id"] for row in response.data}, {self.own_stock.id, self.other_stock.id})

    def test_anonymous_cannot_access_protected_orders(self):
        self.assertEqual(self.client.get(reverse("order-list")).status_code, status.HTTP_401_UNAUTHORIZED)


class StaffDirectoryAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.branch_a = Branch.objects.create(
            name="Directory Branch A", city="Zanzibar", address="Address A",
            whatsapp_number="255700000101",
        )
        self.branch_b = Branch.objects.create(
            name="Directory Branch B", city="Pemba", address="Address B",
            whatsapp_number="255700000102",
        )
        self.manager_a = User.objects.create_user(
            username="manager-a", password="Test-pass-123", role=User.Role.BRANCH_MANAGER,
            branch=self.branch_a,
        )
        self.staff_a = User.objects.create_user(
            username="staff-a", password="Test-pass-123", role=User.Role.STAFF,
            branch=self.branch_a,
        )
        self.staff_b = User.objects.create_user(
            username="staff-b", password="Test-pass-123", role=User.Role.STAFF,
            branch=self.branch_b,
        )
        self.unassigned_staff = User.objects.create_user(
            username="staff-unassigned", password="Test-pass-123", role=User.Role.STAFF,
        )
        self.list_url = reverse("staff-list")

    def authenticate_as(self, role, username, **kwargs):
        user = User.objects.create_user(
            username=username,
            password="Test-pass-123",
            role=role,
            **kwargs,
        )
        self.client.force_authenticate(user)
        return user

    def test_anonymous_users_cannot_list_or_retrieve_staff(self):
        self.assertEqual(self.client.get(self.list_url).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(
            self.client.get(reverse("staff-detail", args=[self.staff_a.pk])).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_super_admin_can_list_and_retrieve_across_branches(self):
        super_admin = self.authenticate_as(User.Role.SUPER_ADMIN, "directory-super-admin")
        response = self.client.get(self.list_url)
        detail = self.client.get(reverse("staff-detail", args=[self.staff_b.pk]))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {row["id"] for row in response.data},
            {
                super_admin.pk, self.manager_a.pk, self.staff_a.pk,
                self.staff_b.pk, self.unassigned_staff.pk,
            },
        )
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["id"], self.staff_b.pk)

    def test_admin_can_list_and_retrieve_across_branches(self):
        self.authenticate_as(User.Role.ADMIN, "directory-admin")
        response = self.client.get(self.list_url)
        detail = self.client.get(reverse("staff-detail", args=[self.staff_b.pk]))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 5)
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["id"], self.staff_b.pk)

    def test_branch_manager_sees_only_own_branch_and_other_branch_is_not_found(self):
        self.client.force_authenticate(self.manager_a)
        response = self.client.get(f"{self.list_url}?branch_id={self.branch_b.pk}")
        own_detail = self.client.get(reverse("staff-detail", args=[self.staff_a.pk]))
        other_detail = self.client.get(reverse("staff-detail", args=[self.staff_b.pk]))
        missing_detail = self.client.get(reverse("staff-detail", args=[999999]))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {row["id"] for row in response.data},
            {self.manager_a.pk, self.staff_a.pk},
        )
        self.assertEqual(own_detail.status_code, status.HTTP_200_OK)
        self.assertEqual(other_detail.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(missing_detail.status_code, status.HTTP_404_NOT_FOUND)

    def test_branch_manager_without_branch_is_forbidden(self):
        self.authenticate_as(User.Role.BRANCH_MANAGER, "unassigned-manager")
        self.assertEqual(self.client.get(self.list_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.get(reverse("staff-detail", args=[self.staff_a.pk])).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_staff_role_cannot_list_or_retrieve_staff(self):
        self.authenticate_as(User.Role.STAFF, "directory-staff", branch=self.branch_a)
        self.assertEqual(self.client.get(self.list_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.get(reverse("staff-detail", args=[self.staff_a.pk])).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_django_superuser_flag_does_not_override_business_role_policy(self):
        privileged_flag_user = self.authenticate_as(
            User.Role.STAFF,
            "zanAdmin",
            branch=self.branch_a,
            is_staff=True,
            is_superuser=True,
        )
        before = (privileged_flag_user.role, privileged_flag_user.is_staff, privileged_flag_user.is_superuser)

        self.assertEqual(self.client.get(self.list_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.get(reverse("staff-detail", args=[self.staff_a.pk])).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        privileged_flag_user.refresh_from_db()
        self.assertEqual(
            (privileged_flag_user.role, privileged_flag_user.is_staff, privileged_flag_user.is_superuser),
            before,
        )

    def test_directory_response_contains_only_safe_read_fields(self):
        self.authenticate_as(User.Role.ADMIN, "directory-safe-fields")
        response = self.client.get(reverse("staff-detail", args=[self.staff_a.pk]))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            set(response.data),
            {
                "id", "username", "full_name", "email", "role", "branch_id",
                "branch_name", "is_active", "date_joined", "capabilities",
            },
        )
        self.assertEqual(
            set(response.data["capabilities"]),
            {"can_view", "can_edit", "can_activate", "can_deactivate"},
        )
        serialized = str(response.data).lower()
        for sensitive_field in (
            "password", "access", "refresh", "groups", "user_permissions",
            "is_superuser", "is_staff",
        ):
            self.assertNotIn(sensitive_field, serialized)

    def test_capabilities_match_target_permissions_without_disclosing_protected_flags(self):
        admin = self.authenticate_as(User.Role.ADMIN, "capability-admin")
        eligible_admin = User.objects.create_user(
            username="capability-eligible-admin", password="test",
            role=User.Role.ADMIN,
        )
        eligible_manager = User.objects.create_user(
            username="capability-eligible-manager", password="test",
            role=User.Role.BRANCH_MANAGER, branch=self.branch_b,
        )
        app_super_admin = User.objects.create_user(
            username="capability-app-super", password="test",
            role=User.Role.SUPER_ADMIN,
        )
        django_superuser = User.objects.create_user(
            username="capability-django-super", password="test",
            role=User.Role.STAFF, is_superuser=True,
        )
        branch_manager_target = User.objects.create_user(
            username="capability-branch-manager-target", password="test",
            role=User.Role.BRANCH_MANAGER, branch=self.branch_a,
        )

        expected_allowed = {
            "can_view": True,
            "can_edit": True,
            "can_activate": True,
            "can_deactivate": True,
        }
        list_response = self.client.get(self.list_url)
        self.assertEqual(list_response.status_code, status.HTTP_200_OK)
        listed_staff = next(row for row in list_response.data if row["id"] == self.staff_b.pk)
        self.assertEqual(listed_staff["capabilities"], expected_allowed)

        for target in (self.staff_b, eligible_manager, eligible_admin):
            with self.subTest(target=target.username):
                response = self.client.get(reverse("staff-detail", args=[target.pk]))
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(response.data["capabilities"], expected_allowed)

        self_response = self.client.get(reverse("staff-detail", args=[admin.pk]))
        self.assertEqual(self_response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            self_response.data["capabilities"],
            {
                "can_view": True,
                "can_edit": True,
                "can_activate": True,
                "can_deactivate": False,
            },
        )

        for target in (app_super_admin, django_superuser):
            with self.subTest(protected_target=target.username):
                response = self.client.get(reverse("staff-detail", args=[target.pk]))
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(
                    response.data["capabilities"],
                    {
                        "can_view": True,
                        "can_edit": False,
                        "can_activate": False,
                        "can_deactivate": False,
                    },
                )
                self.assertNotIn("is_superuser", response.data)

        self.client.force_authenticate(self.manager_a)
        manager_target = self.client.get(reverse("staff-detail", args=[self.staff_a.pk]))
        self.assertEqual(manager_target.status_code, status.HTTP_200_OK)
        self.assertEqual(manager_target.data["capabilities"], expected_allowed)
        manager_self = self.client.get(reverse("staff-detail", args=[self.manager_a.pk]))
        self.assertEqual(
            manager_self.data["capabilities"],
            {
                "can_view": True,
                "can_edit": False,
                "can_activate": False,
                "can_deactivate": False,
            },
        )
        same_branch_manager = self.client.get(
            reverse("staff-detail", args=[branch_manager_target.pk]),
        )
        self.assertEqual(
            same_branch_manager.data["capabilities"],
            {
                "can_view": True,
                "can_edit": False,
                "can_activate": False,
                "can_deactivate": False,
            },
        )
        self.assertEqual(
            self.client.get(reverse("staff-detail", args=[self.staff_b.pk])).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.get(reverse("staff-detail", args=[self.staff_a.pk])).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        super_admin = self.authenticate_as(
            User.Role.SUPER_ADMIN, "capability-super-admin",
        )
        super_admin_self = self.client.get(
            reverse("staff-detail", args=[super_admin.pk]),
        )
        self.assertEqual(
            super_admin_self.data["capabilities"],
            {
                "can_view": True,
                "can_edit": True,
                "can_activate": True,
                "can_deactivate": False,
            },
        )


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class StaffWriteAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.branch_a = Branch.objects.create(
            name="Write Branch A", city="Zanzibar", address="Address A",
            whatsapp_number="255700000201",
        )
        self.branch_b = Branch.objects.create(
            name="Write Branch B", city="Pemba", address="Address B",
            whatsapp_number="255700000202",
        )
        self.manager_a = User.objects.create_user(
            username="write-manager-a", email="manager-a@example.test", password="test",
            role=User.Role.BRANCH_MANAGER, branch=self.branch_a,
        )
        self.manager_without_branch = User.objects.create_user(
            username="write-manager-unassigned", password="test", role=User.Role.BRANCH_MANAGER,
        )
        self.staff_a = User.objects.create_user(
            username="write-staff-a", email="write-staff-a@example.test", password="test",
            role=User.Role.STAFF, branch=self.branch_a,
        )
        self.staff_b = User.objects.create_user(
            username="write-staff-b", email="write-staff-b@example.test", password="test",
            role=User.Role.STAFF, branch=self.branch_b,
        )
        self.list_url = reverse("staff-list")

    def actor(self, role, username, **flags):
        user = User.objects.create_user(
            username=username,
            password="test",
            role=role,
            **flags,
        )
        self.client.force_authenticate(user)
        return user

    def create_payload(self, username, role=User.Role.STAFF, branch=None, **overrides):
        payload = {
            "username": username,
            "email": f"{username}@example.test",
            "first_name": "Test",
            "last_name": "Account",
            "role": role,
            "password": "Strong-unique-pass-4821!",
        }
        if branch is not None:
            payload["branch"] = branch.pk if hasattr(branch, "pk") else branch
        payload.update(overrides)
        return payload

    def detail_url(self, user):
        return reverse("staff-detail", args=[user.pk])

    def test_super_admin_can_create_each_role_and_password_is_hashed(self):
        self.actor(User.Role.SUPER_ADMIN, "write-super-admin")

        for role in User.Role.values:
            with self.subTest(role=role):
                branch = None if role == User.Role.SUPER_ADMIN else self.branch_a
                payload = self.create_payload(f"created-{role.lower()}", role, branch)
                response = self.client.post(self.list_url, payload, format="json")

                self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
                self.assertNotIn("password", response.data)
                self.assertEqual(
                    response.data["capabilities"],
                    {
                        "can_view": True,
                        "can_edit": True,
                        "can_activate": True,
                        "can_deactivate": True,
                    },
                )
                created = User.objects.get(username=payload["username"])
                self.assertTrue(created.check_password(payload["password"]))
                self.assertFalse(created.is_staff)
                self.assertFalse(created.is_superuser)
                self.assertEqual(created.role, role)
                self.assertEqual(created.branch_id, branch.pk if branch else None)

    def test_admin_can_create_staff_and_branch_manager(self):
        self.actor(User.Role.ADMIN, "write-admin")

        for role in (User.Role.STAFF, User.Role.BRANCH_MANAGER):
            with self.subTest(role=role):
                payload = self.create_payload(f"admin-created-{role.lower()}", role, self.branch_b)
                response = self.client.post(self.list_url, payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
                created = User.objects.get(username=payload["username"])
                self.assertEqual(created.role, role)
                self.assertEqual(created.branch, self.branch_b)

    def test_admin_cannot_create_admin_or_super_admin(self):
        self.actor(User.Role.ADMIN, "write-admin-denied")

        for role in (User.Role.ADMIN, User.Role.SUPER_ADMIN):
            with self.subTest(role=role):
                payload = self.create_payload(f"forbidden-{role.lower()}", role, self.branch_a)
                response = self.client.post(self.list_url, payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertFalse(User.objects.filter(username=payload["username"]).exists())

    def test_branch_manager_creates_staff_only_in_assigned_branch(self):
        self.client.force_authenticate(self.manager_a)
        payload = self.create_payload("manager-created-staff")
        response = self.client.post(self.list_url, payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(User.objects.get(username=payload["username"]).branch, self.branch_a)

        override_payload = self.create_payload(
            "manager-branch-override", branch=self.branch_b,
        )
        rejected = self.client.post(self.list_url, override_payload, format="json")
        self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(User.objects.filter(username=override_payload["username"]).exists())

    def test_branch_manager_cannot_create_other_roles(self):
        self.client.force_authenticate(self.manager_a)
        for role in (User.Role.BRANCH_MANAGER, User.Role.ADMIN, User.Role.SUPER_ADMIN):
            with self.subTest(role=role):
                payload = self.create_payload(f"manager-forbidden-{role.lower()}", role)
                response = self.client.post(self.list_url, payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertFalse(User.objects.filter(username=payload["username"]).exists())

    def test_branch_manager_without_branch_staff_and_anonymous_cannot_create(self):
        self.client.force_authenticate(self.manager_without_branch)
        response = self.client.post(
            self.list_url,
            self.create_payload("unassigned-manager-created"),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        staff_actor = self.actor(User.Role.STAFF, "write-staff-actor", branch=self.branch_a)
        denied = self.client.post(
            self.list_url,
            self.create_payload("staff-created-account"),
            format="json",
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        self.assertIsNotNone(staff_actor.pk)

        self.client.force_authenticate(user=None)
        anonymous = self.client.post(
            self.list_url,
            self.create_payload("anonymous-created-account"),
            format="json",
        )
        self.assertEqual(anonymous.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_create_rejects_privilege_fields_and_invalid_assignments(self):
        self.actor(User.Role.SUPER_ADMIN, "write-super-create-validation")
        protected_payloads = (
            {"is_superuser": True},
            {"is_staff": True},
            {"groups": []},
            {"user_permissions": []},
            {"is_active": False},
            {"capabilities": {"can_edit": True}},
        )
        for index, extra in enumerate(protected_payloads):
            with self.subTest(extra=extra):
                payload = self.create_payload(f"protected-create-{index}", **extra)
                response = self.client.post(self.list_url, payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertFalse(User.objects.filter(username=payload["username"]).exists())

        no_branch_manager = self.create_payload("manager-no-branch", User.Role.BRANCH_MANAGER)
        invalid_branch = self.create_payload("invalid-branch", branch=999999)
        invalid_role = self.create_payload("invalid-role", role="OWNER", branch=self.branch_a)
        short_password = self.create_payload("short-password", branch=self.branch_a, password="123")
        for payload in (no_branch_manager, invalid_branch, invalid_role, short_password):
            with self.subTest(payload=payload["username"]):
                response = self.client.post(self.list_url, payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertFalse(User.objects.filter(username=payload["username"]).exists())

    def test_create_rejects_case_insensitive_username_and_email_collisions(self):
        self.actor(User.Role.SUPER_ADMIN, "write-super-unique")
        duplicate_username = self.create_payload("WRITE-STAFF-A", branch=self.branch_a)
        duplicate_email = self.create_payload(
            "new-email-collision", branch=self.branch_a,
            email="WRITE-STAFF-A@EXAMPLE.TEST",
        )
        username_matches_existing_email = self.create_payload(
            "write-staff-a@example.test", branch=self.branch_a,
        )

        for payload in (duplicate_username, duplicate_email, username_matches_existing_email):
            with self.subTest(username=payload["username"]):
                response = self.client.post(self.list_url, payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_super_admin_can_update_across_branches_and_change_role_and_branch(self):
        self.actor(User.Role.SUPER_ADMIN, "write-super-update")
        response = self.client.patch(
            self.detail_url(self.staff_b),
            {"first_name": "Updated", "role": User.Role.BRANCH_MANAGER, "branch": self.branch_a.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.staff_b.refresh_from_db()
        self.assertEqual(self.staff_b.first_name, "Updated")
        self.assertEqual(self.staff_b.role, User.Role.BRANCH_MANAGER)
        self.assertEqual(self.staff_b.branch, self.branch_a)
        self.assertFalse(self.staff_b.is_staff)
        self.assertFalse(self.staff_b.is_superuser)

    def test_super_admin_can_use_put_for_full_profile_update(self):
        self.actor(User.Role.SUPER_ADMIN, "write-super-put")
        response = self.client.put(
            self.detail_url(self.staff_b),
            {
                "username": self.staff_b.username,
                "email": self.staff_b.email,
                "first_name": "Put Updated",
                "last_name": "Profile",
                "role": User.Role.STAFF,
                "branch": self.branch_b.pk,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.staff_b.refresh_from_db()
        self.assertEqual(self.staff_b.first_name, "Put Updated")

    def test_admin_can_update_ordinary_staff_across_branches(self):
        self.actor(User.Role.ADMIN, "write-admin-update")
        response = self.client.patch(
            self.detail_url(self.staff_b),
            {"first_name": "Changed by Admin", "branch": self.branch_a.pk},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.staff_b.refresh_from_db()
        self.assertEqual(self.staff_b.first_name, "Changed by Admin")
        self.assertEqual(self.staff_b.branch, self.branch_a)

    def test_admin_cannot_manage_application_super_admin_or_django_superuser(self):
        app_super_admin = User.objects.create_user(
            username="target-app-super", password="test", role=User.Role.SUPER_ADMIN,
        )
        django_superuser = User.objects.create_user(
            username="target-django-super", password="test", role=User.Role.STAFF,
            is_staff=True, is_superuser=True,
        )
        self.actor(User.Role.ADMIN, "write-admin-target-denial")

        for target in (app_super_admin, django_superuser):
            with self.subTest(target=target.username):
                response = self.client.patch(self.detail_url(target), {"first_name": "Attempt"}, format="json")
                self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
                target.refresh_from_db()
                self.assertNotEqual(target.first_name, "Attempt")

    def test_admin_cannot_promote_or_modify_django_privileges_and_rejection_is_atomic(self):
        self.actor(User.Role.ADMIN, "write-admin-promotion-denial")
        for index, role in enumerate((User.Role.ADMIN, User.Role.SUPER_ADMIN)):
            with self.subTest(role=role):
                response = self.client.patch(
                    self.detail_url(self.staff_a),
                    {"first_name": f"Should not persist {index}", "role": role},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.staff_a.refresh_from_db()
                self.assertNotEqual(self.staff_a.first_name, f"Should not persist {index}")

        for index, field_payload in enumerate((
            {"is_superuser": True},
            {"is_staff": True},
            {"groups": []},
            {"user_permissions": []},
            {"password": "Another-strong-password-459!"},
        )):
            with self.subTest(field=next(iter(field_payload))):
                response = self.client.patch(
                    self.detail_url(self.staff_a),
                    {"first_name": f"Should not persist protected {index}", **field_payload},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.staff_a.refresh_from_db()
                self.assertNotEqual(self.staff_a.first_name, f"Should not persist protected {index}")

    def test_super_admin_and_admin_cannot_change_their_own_role_or_branch(self):
        for role in (User.Role.SUPER_ADMIN, User.Role.ADMIN):
            with self.subTest(role=role):
                actor = self.actor(role, f"self-change-{role.lower()}", branch=self.branch_a)
                original = (actor.role, actor.branch_id)
                response = self.client.patch(
                    self.detail_url(actor),
                    {"role": User.Role.STAFF, "branch": self.branch_b.pk},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                actor.refresh_from_db()
                self.assertEqual((actor.role, actor.branch_id), original)

    def test_branch_manager_updates_own_branch_staff_only(self):
        self.client.force_authenticate(self.manager_a)
        own_update = self.client.patch(
            self.detail_url(self.staff_a), {"first_name": "Manager Update"}, format="json",
        )
        other_update = self.client.patch(
            self.detail_url(self.staff_b), {"first_name": "Cross Branch Attempt"}, format="json",
        )
        self_update = self.client.patch(
            self.detail_url(self.manager_a), {"first_name": "Self Attempt"}, format="json",
        )

        self.assertEqual(own_update.status_code, status.HTTP_200_OK, own_update.data)
        self.assertEqual(other_update.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self_update.status_code, status.HTTP_404_NOT_FOUND)
        self.staff_a.refresh_from_db()
        self.assertEqual(self.staff_a.first_name, "Manager Update")
        self.staff_b.refresh_from_db()
        self.assertNotEqual(self.staff_b.first_name, "Cross Branch Attempt")

    def test_branch_manager_cannot_submit_role_or_branch_even_for_own_branch(self):
        self.client.force_authenticate(self.manager_a)
        for field_payload in (
            {"role": User.Role.BRANCH_MANAGER},
            {"branch": self.branch_b.pk},
            {"branch": self.branch_a.pk},
        ):
            with self.subTest(field_payload=field_payload):
                response = self.client.patch(
                    self.detail_url(self.staff_a),
                    {"first_name": "No Partial Change", **field_payload},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.staff_a.refresh_from_db()
                self.assertNotEqual(self.staff_a.first_name, "No Partial Change")

    def test_staff_and_anonymous_users_cannot_update(self):
        self.actor(User.Role.STAFF, "write-staff-update-denied", branch=self.branch_a)
        denied = self.client.patch(self.detail_url(self.staff_b), {"first_name": "No"}, format="json")
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=None)
        anonymous = self.client.patch(self.detail_url(self.staff_b), {"first_name": "No"}, format="json")
        self.assertEqual(anonymous.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_super_admin_cannot_change_django_privilege_fields_or_password_via_profile_update(self):
        self.actor(User.Role.SUPER_ADMIN, "write-super-protected-update")
        protected_payloads = (
            {"is_superuser": True},
            {"is_staff": True},
            {"groups": []},
            {"user_permissions": []},
            {"password": "Another-strong-password-459!"},
            {"capabilities": {"can_edit": True}},
        )
        for index, extra in enumerate(protected_payloads):
            with self.subTest(extra=extra):
                response = self.client.patch(
                    self.detail_url(self.staff_b),
                    {"first_name": f"No Partial Change {index}", **extra},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.staff_b.refresh_from_db()
                self.assertNotEqual(self.staff_b.first_name, f"No Partial Change {index}")
                self.assertFalse(self.staff_b.is_staff)
                self.assertFalse(self.staff_b.is_superuser)


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class StaffActivationAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.branch_a = Branch.objects.create(
            name="Activation Branch A", city="Zanzibar", address="Address A",
            whatsapp_number="255700000301",
        )
        self.branch_b = Branch.objects.create(
            name="Activation Branch B", city="Pemba", address="Address B",
            whatsapp_number="255700000302",
        )
        self.super_admin = User.objects.create_user(
            username="activation-super-admin", password="test", role=User.Role.SUPER_ADMIN,
        )
        self.admin = User.objects.create_user(
            username="activation-admin", password="test", role=User.Role.ADMIN,
        )
        self.manager = User.objects.create_user(
            username="activation-manager", password="test", role=User.Role.BRANCH_MANAGER,
            branch=self.branch_a,
        )
        self.staff_a = User.objects.create_user(
            username="activation-staff-a", email="activation-a@example.test",
            password="Strong-Activation-123!", role=User.Role.STAFF, branch=self.branch_a,
        )
        self.staff_b = User.objects.create_user(
            username="activation-staff-b", email="activation-b@example.test",
            password="Strong-Activation-123!", role=User.Role.STAFF, branch=self.branch_b,
        )
        self.inactive_staff = User.objects.create_user(
            username="activation-inactive", password="Strong-Activation-123!",
            role=User.Role.STAFF, branch=self.branch_a, is_active=False,
        )
        self.branch_manager_target = User.objects.create_user(
            username="activation-target-manager", password="test",
            role=User.Role.BRANCH_MANAGER, branch=self.branch_a,
        )
        self.admin_target = User.objects.create_user(
            username="activation-target-admin", password="test",
            role=User.Role.ADMIN, branch=self.branch_b,
        )
        self.app_super_admin_target = User.objects.create_user(
            username="activation-target-super-role", password="test",
            role=User.Role.SUPER_ADMIN, is_active=False,
        )
        self.django_superuser_target = User.objects.create_user(
            username="activation-target-django-super", password="test",
            role=User.Role.STAFF, is_staff=True, is_superuser=True, is_active=False,
        )
        self.customer = Customer.objects.create(
            full_name="Activation Test Customer", phone_number="255700000399",
        )
        self.historical_order = Order.objects.create(
            customer=self.customer,
            branch=self.branch_b,
            managed_by=self.staff_b,
        )
        self.activate_url = lambda user: reverse("staff-activate", args=[user.pk])
        self.deactivate_url = lambda user: reverse("staff-deactivate", args=[user.pk])

    def set_actor(self, user):
        self.client.force_authenticate(user)

    def action(self, user, *, activate, data=None, client=None):
        request_client = client or self.client
        url = self.activate_url(user) if activate else self.deactivate_url(user)
        return request_client.post(url, data=data or {}, format="json")

    def test_super_admin_can_activate_and_deactivate_across_branches(self):
        self.set_actor(self.super_admin)
        original = (
            self.staff_b.role,
            self.staff_b.branch_id,
            self.staff_b.is_staff,
            self.staff_b.is_superuser,
            self.staff_b.password,
        )

        deactivated = self.action(self.staff_b, activate=False)
        self.assertEqual(deactivated.status_code, status.HTTP_200_OK)
        self.assertEqual(deactivated.data["message"], "Account deactivated.")
        self.assertFalse(deactivated.data["user"]["is_active"])
        self.assertEqual(set(deactivated.data), {"message", "user"})
        self.assertNotIn("password", deactivated.data["user"])
        self.assertNotIn("access", deactivated.data)
        self.assertNotIn("refresh", deactivated.data)

        reactivated = self.action(self.staff_b, activate=True)
        self.assertEqual(reactivated.status_code, status.HTTP_200_OK)
        self.assertEqual(reactivated.data["message"], "Account activated.")
        self.staff_b.refresh_from_db()
        self.assertTrue(self.staff_b.is_active)
        self.assertEqual(
            (
                self.staff_b.role,
                self.staff_b.branch_id,
                self.staff_b.is_staff,
                self.staff_b.is_superuser,
                self.staff_b.password,
            ),
            original,
        )
        self.assertTrue(Order.objects.filter(pk=self.historical_order.pk, managed_by=self.staff_b).exists())

    def test_admin_can_manage_ordinary_accounts_across_branches(self):
        self.set_actor(self.admin)
        deactivated = self.action(self.staff_b, activate=False)
        self.assertEqual(deactivated.status_code, status.HTTP_200_OK)
        self.assertFalse(deactivated.data["user"]["is_active"])
        reactivated = self.action(self.staff_b, activate=True)
        self.assertEqual(reactivated.status_code, status.HTTP_200_OK)
        self.assertTrue(reactivated.data["user"]["is_active"])

    def test_admin_can_manage_eligible_branch_manager_and_admin_targets(self):
        self.set_actor(self.admin)
        allowed_capabilities = {
            "can_view": True,
            "can_edit": True,
            "can_activate": True,
            "can_deactivate": True,
        }

        for target in (self.branch_manager_target, self.admin_target):
            with self.subTest(target=target.username):
                detail = self.client.get(reverse("staff-detail", args=[target.pk]))
                self.assertEqual(detail.status_code, status.HTTP_200_OK)
                self.assertEqual(detail.data["capabilities"], allowed_capabilities)

                edited = self.client.patch(
                    reverse("staff-detail", args=[target.pk]),
                    {"first_name": "Updated by Admin"},
                    format="json",
                )
                self.assertEqual(edited.status_code, status.HTTP_200_OK, edited.data)
                self.assertEqual(edited.data["capabilities"], allowed_capabilities)

                deactivated = self.action(target, activate=False)
                self.assertEqual(deactivated.status_code, status.HTTP_200_OK)
                self.assertFalse(deactivated.data["user"]["is_active"])
                self.assertEqual(deactivated.data["user"]["capabilities"], allowed_capabilities)

                activated = self.action(target, activate=True)
                self.assertEqual(activated.status_code, status.HTTP_200_OK)
                self.assertTrue(activated.data["user"]["is_active"])
                self.assertEqual(activated.data["user"]["capabilities"], allowed_capabilities)

    def test_admin_cannot_manage_application_super_admin_or_django_superuser(self):
        self.set_actor(self.admin)
        for target in (self.app_super_admin_target, self.django_superuser_target):
            with self.subTest(target=target.username):
                for activate in (True, False):
                    response = self.action(target, activate=activate)
                    self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
                target.refresh_from_db()
                self.assertFalse(target.is_active)

    def test_branch_manager_can_manage_staff_in_own_branch(self):
        self.set_actor(self.manager)
        deactivated = self.action(self.staff_a, activate=False)
        self.assertEqual(deactivated.status_code, status.HTTP_200_OK)
        self.assertFalse(deactivated.data["user"]["is_active"])
        reactivated = self.action(self.staff_a, activate=True)
        self.assertEqual(reactivated.status_code, status.HTTP_200_OK)
        self.assertTrue(reactivated.data["user"]["is_active"])

    def test_branch_manager_cannot_manage_other_branches_or_elevated_roles(self):
        self.set_actor(self.manager)
        targets = (
            self.staff_b,
            self.branch_manager_target,
            self.admin,
            self.app_super_admin_target,
            self.django_superuser_target,
        )
        for target in targets:
            with self.subTest(target=target.username):
                before = target.is_active
                for activate in (True, False):
                    response = self.action(target, activate=activate)
                    self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
                target.refresh_from_db()
                self.assertEqual(target.is_active, before)

    def test_staff_and_anonymous_users_cannot_manage_accounts(self):
        self.set_actor(self.staff_a)
        for activate in (True, False):
            response = self.action(self.staff_b, activate=activate)
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=None)
        for activate in (True, False):
            response = self.action(self.staff_b, activate=activate)
            self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_users_cannot_deactivate_themselves(self):
        self.set_actor(self.super_admin)
        response = self.action(self.super_admin, activate=False)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.super_admin.refresh_from_db()
        self.assertTrue(self.super_admin.is_active)

        self.set_actor(self.admin)
        response = self.action(self.admin, activate=False)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.is_active)

        self.set_actor(self.manager)
        manager_response = self.action(self.manager, activate=False)
        self.assertEqual(manager_response.status_code, status.HTTP_404_NOT_FOUND)
        self.manager.refresh_from_db()
        self.assertTrue(self.manager.is_active)

        self.set_actor(self.staff_a)
        staff_response = self.action(self.staff_a, activate=False)
        self.assertEqual(staff_response.status_code, status.HTTP_403_FORBIDDEN)
        self.staff_a.refresh_from_db()
        self.assertTrue(self.staff_a.is_active)

    def test_django_superuser_flag_alone_does_not_grant_status_management(self):
        role_staff_superuser = User.objects.create_user(
            username="activation-role-staff-superuser",
            password="test",
            role=User.Role.STAFF,
            is_staff=True,
            is_superuser=True,
        )
        self.set_actor(role_staff_superuser)

        for activate in (True, False):
            response = self.action(self.staff_a, activate=activate)
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.staff_a.refresh_from_db()
        self.assertTrue(self.staff_a.is_active)

    def test_repeated_activation_and_deactivation_are_idempotent(self):
        self.set_actor(self.super_admin)
        already_active = self.action(self.staff_a, activate=True)
        self.assertEqual(already_active.status_code, status.HTTP_200_OK)
        self.assertEqual(already_active.data["message"], "Account is already active.")

        already_inactive = self.action(self.inactive_staff, activate=False)
        self.assertEqual(already_inactive.status_code, status.HTTP_200_OK)
        self.assertEqual(already_inactive.data["message"], "Account is already inactive.")
        self.inactive_staff.refresh_from_db()
        self.assertFalse(self.inactive_staff.is_active)

    def test_action_rejects_arbitrary_fields_and_changes_only_active_status(self):
        self.set_actor(self.super_admin)
        group = Group.objects.create(name="activation-test-group")
        self.staff_a.groups.add(group)
        before = {
            "role": self.staff_a.role,
            "branch_id": self.staff_a.branch_id,
            "is_staff": self.staff_a.is_staff,
            "is_superuser": self.staff_a.is_superuser,
            "password": self.staff_a.password,
            "groups": set(self.staff_a.groups.values_list("pk", flat=True)),
            "user_permissions": set(self.staff_a.user_permissions.values_list("pk", flat=True)),
        }
        rejected = self.action(
            self.staff_a,
            activate=False,
            data={"is_active": False, "role": User.Role.ADMIN, "branch": self.branch_b.pk},
        )
        self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)
        self.staff_a.refresh_from_db()
        self.assertTrue(self.staff_a.is_active)
        self.assertEqual(self.staff_a.role, before["role"])
        self.assertEqual(self.staff_a.branch_id, before["branch_id"])
        self.assertEqual(self.staff_a.is_staff, before["is_staff"])
        self.assertEqual(self.staff_a.is_superuser, before["is_superuser"])
        self.assertEqual(self.staff_a.password, before["password"])
        self.assertEqual(set(self.staff_a.groups.values_list("pk", flat=True)), before["groups"])
        self.assertEqual(set(self.staff_a.user_permissions.values_list("pk", flat=True)), before["user_permissions"])

    def test_denied_request_does_not_change_any_user_fields(self):
        self.set_actor(self.manager)
        target = self.staff_b
        before = (
            target.is_active,
            target.role,
            target.branch_id,
            target.is_staff,
            target.is_superuser,
            target.password,
        )
        response = self.action(target, activate=False)
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        target.refresh_from_db()
        self.assertEqual(
            (
                target.is_active,
                target.role,
                target.branch_id,
                target.is_staff,
                target.is_superuser,
                target.password,
            ),
            before,
        )

    def test_deactivated_users_cannot_login_refresh_or_use_existing_access_tokens(self):
        auth_client = APIClient()
        login_url = reverse("auth-login")
        me_url = reverse("auth-me")
        refresh_url = reverse("auth-refresh")
        tokens_response = auth_client.post(
            login_url,
            {"username_or_email": self.staff_b.username, "password": "Strong-Activation-123!"},
            format="json",
        )
        self.assertEqual(tokens_response.status_code, status.HTTP_200_OK)
        access = tokens_response.data["access"]
        refresh = tokens_response.data["refresh"]

        self.set_actor(self.super_admin)
        self.assertEqual(self.action(self.staff_b, activate=False).status_code, status.HTTP_200_OK)

        auth_client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        self.assertEqual(auth_client.get(me_url).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(
            auth_client.post(refresh_url, {"refresh": refresh}, format="json").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        inactive_login = auth_client.post(
            login_url,
            {"username_or_email": self.staff_b.username, "password": "Strong-Activation-123!"},
            format="json",
        )
        self.assertEqual(inactive_login.status_code, status.HTTP_401_UNAUTHORIZED)

        self.assertEqual(self.action(self.staff_b, activate=True).status_code, status.HTTP_200_OK)
        self.assertEqual(auth_client.get(me_url).status_code, status.HTTP_200_OK)
        reactivated_refresh = auth_client.post(refresh_url, {"refresh": refresh}, format="json")
        self.assertEqual(reactivated_refresh.status_code, status.HTTP_200_OK)
        reactivated_login = auth_client.post(
            login_url,
            {"username_or_email": self.staff_b.username, "password": "Strong-Activation-123!"},
            format="json",
        )
        self.assertEqual(reactivated_login.status_code, status.HTTP_200_OK)


class DjangoAdminSecurityTests(TestCase):
    def setUp(self):
        self.branch = Branch.objects.create(
            name="Admin Security Branch", city="Zanzibar", address="Admin test address",
            whatsapp_number="255700009901",
        )
        category = Category.objects.create(name="Admin Test Category", slug="admin-test-category")
        self.product = Product.objects.create(
            category=category,
            name="Admin test product",
            sku="ADMIN-TEST-001",
            price_tzs=1000,
            price_usd=1,
        )
        customer = Customer.objects.create(
            full_name="Admin Test Customer",
            phone_number="255700009902",
        )
        self.order = Order.objects.create(customer=customer, branch=self.branch)

        self.app_super_admin = User.objects.create_user(
            username="admin-policy-app-super-admin",
            password="Admin-test-pass-489!",
            role=User.Role.SUPER_ADMIN,
            is_staff=True,
        )
        self.app_admin = User.objects.create_user(
            username="admin-policy-app-admin",
            password="Admin-test-pass-489!",
            role=User.Role.ADMIN,
            is_staff=True,
        )
        self.branch_manager = User.objects.create_user(
            username="admin-policy-manager",
            password="Admin-test-pass-489!",
            role=User.Role.BRANCH_MANAGER,
            branch=self.branch,
            is_staff=True,
        )
        self.staff = User.objects.create_user(
            username="admin-policy-staff",
            password="Admin-test-pass-489!",
            role=User.Role.STAFF,
            branch=self.branch,
            is_staff=True,
        )
        # The Admin policy is based on Django superuser status, independently
        # of both application role and Django's separate is_staff flag.
        self.active_superuser = User.objects.create_user(
            username="admin-policy-superuser",
            password="Admin-test-pass-489!",
            role=User.Role.STAFF,
            is_staff=False,
            is_superuser=True,
        )
        self.inactive_superuser = User.objects.create_user(
            username="admin-policy-inactive-superuser",
            password="Admin-test-pass-489!",
            role=User.Role.ADMIN,
            is_active=False,
            is_staff=True,
            is_superuser=True,
        )
        self.protected_urls = [
            reverse("admin:index"),
            reverse("admin:accounts_user_changelist"),
            reverse("admin:accounts_user_add"),
            reverse("admin:accounts_user_change", args=[self.staff.pk]),
            reverse("admin:products_product_changelist"),
            reverse("admin:orders_order_changelist"),
        ]

    def test_anonymous_users_are_redirected_from_admin_pages(self):
        for url in self.protected_urls:
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, 302)
                self.assertIn(reverse("admin:login"), response.url)

        self.assertEqual(self.client.get(reverse("admin:login")).status_code, 200)

    def test_inactive_superuser_is_denied_admin_access(self):
        self.client.force_login(self.inactive_superuser)
        for url in self.protected_urls:
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, 302)
                self.assertIn(reverse("admin:login"), response.url)

    def test_active_non_superuser_is_denied_even_when_is_staff(self):
        for user in (
            self.app_super_admin,
            self.app_admin,
            self.branch_manager,
            self.staff,
        ):
            with self.subTest(role=user.role):
                self.client.force_login(user)
                for url in self.protected_urls:
                    with self.subTest(url=url):
                        response = self.client.get(url)
                        self.assertEqual(response.status_code, 302)
                        self.assertIn(reverse("admin:login"), response.url)

    def test_active_django_superuser_can_access_admin_without_is_staff(self):
        self.assertFalse(self.active_superuser.is_staff)
        self.client.force_login(self.active_superuser)

        for url in self.protected_urls:
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url).status_code, 200)

    def test_admin_login_accepts_only_active_django_superusers(self):
        login_url = reverse("admin:login")

        denied = self.client.post(login_url, {
            "username": self.app_admin.username,
            "password": "Admin-test-pass-489!",
            "next": reverse("admin:index"),
        })
        self.assertEqual(denied.status_code, 200)
        self.assertIsNone(self.client.session.get("_auth_user_id"))

        allowed = self.client.post(login_url, {
            "username": self.active_superuser.username,
            "password": "Admin-test-pass-489!",
            "next": reverse("admin:index"),
        })
        self.assertEqual(allowed.status_code, 302)
        self.assertEqual(self.client.session.get("_auth_user_id"), str(self.active_superuser.pk))

    def test_logout_is_superuser_gated_and_clears_an_authorized_session(self):
        logout_url = reverse("admin:logout")

        self.client.force_login(self.app_admin)
        denied = self.client.post(logout_url)
        self.assertEqual(denied.status_code, 302)
        # Django's AdminSite redirects unauthorized logout requests to index;
        # the next request is then sent to login by the same site boundary.
        self.assertEqual(denied.url, reverse("admin:index"))
        self.assertEqual(self.client.session.get("_auth_user_id"), str(self.app_admin.pk))

        self.client.force_login(self.active_superuser)
        allowed = self.client.post(logout_url)
        self.assertEqual(allowed.status_code, 200)
        self.assertIsNone(self.client.session.get("_auth_user_id"))

    def test_bulk_delete_action_remains_restricted_by_the_site_boundary(self):
        self.client.force_login(self.app_admin)
        response = self.client.post(reverse("admin:products_product_changelist"), {
            "action": "delete_selected",
            "_selected_action": [str(self.product.pk)],
            "index": "0",
        })
        self.assertEqual(response.status_code, 302)
        self.product.refresh_from_db()

        self.client.force_login(self.active_superuser)
        actions_response = self.client.get(reverse("admin:products_product_changelist"))
        self.assertEqual(actions_response.status_code, 200)
        self.assertContains(actions_response, "delete_selected")
        self.assertTrue(Product.objects.filter(pk=self.product.pk).exists())

    def test_admin_boundary_does_not_change_account_state_or_delete_records(self):
        users = (
            self.app_super_admin,
            self.app_admin,
            self.branch_manager,
            self.staff,
            self.active_superuser,
            self.inactive_superuser,
        )
        before = {
            user.pk: (
                user.role,
                user.branch_id,
                user.is_active,
                user.is_staff,
                user.is_superuser,
                user.password,
            )
            for user in users
        }
        record_counts = (
            User.objects.count(),
            Product.objects.count(),
            Order.objects.count(),
        )

        self.client.force_login(self.app_admin)
        for url in self.protected_urls:
            self.client.get(url)

        for user in users:
            user.refresh_from_db()
            self.assertEqual(
                (
                    user.role,
                    user.branch_id,
                    user.is_active,
                    user.is_staff,
                    user.is_superuser,
                    user.password,
                ),
                before[user.pk],
            )
        self.assertEqual(
            (User.objects.count(), Product.objects.count(), Order.objects.count()),
            record_counts,
        )

    def test_staff_management_api_remains_role_authorized(self):
        api_client = APIClient()
        api_client.force_authenticate(self.app_admin)
        self.assertEqual(api_client.get(reverse("staff-list")).status_code, status.HTTP_200_OK)

        api_client.force_authenticate(self.staff)
        self.assertEqual(api_client.get(reverse("staff-list")).status_code, status.HTTP_403_FORBIDDEN)
