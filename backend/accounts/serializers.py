from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken
from drf_spectacular.utils import extend_schema_field

from .permissions import get_staff_target_capabilities
from branches.models import Branch


User = get_user_model()

PROTECTED_ACCOUNT_FIELDS = {
    "is_superuser",
    "is_staff",
    "groups",
    "user_permissions",
    "is_active",
    "last_login",
    "date_joined",
    "password",
    "branch_id",
    "capabilities",
}


def validate_login_identifier(value, instance=None):
    if not value:
        return

    matches = User.objects.filter(
        Q(username__iexact=value) | Q(email__iexact=value)
    )
    if instance is not None:
        matches = matches.exclude(pk=instance.pk)
    if matches.exists():
        raise serializers.ValidationError(
            "Username and email must not match another account's login identifier."
        )


def reject_protected_fields(initial_data, *, extra=(), allow=()):
    submitted = set(initial_data.keys())
    blocked = submitted & ((PROTECTED_ACCOUNT_FIELDS - set(allow)) | set(extra))
    if blocked:
        raise serializers.ValidationError({
            field: "This field cannot be changed through this endpoint."
            for field in sorted(blocked)
        })


class CurrentUserSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(source="get_full_name", read_only=True)
    branch_id = serializers.IntegerField(read_only=True, allow_null=True)
    branch_name = serializers.CharField(source="branch.name", read_only=True, allow_null=True)
    is_superuser = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = (
            "id", "username", "full_name", "email", "role", "branch_id",
            "branch_name", "is_active", "is_superuser",
        )


class StaffCapabilitiesSerializer(serializers.Serializer):
    can_view = serializers.BooleanField(read_only=True)
    can_edit = serializers.BooleanField(read_only=True)
    can_activate = serializers.BooleanField(read_only=True)
    can_deactivate = serializers.BooleanField(read_only=True)


class StaffDirectorySerializer(serializers.ModelSerializer):
    """Safe read-only fields for authorized staff directory responses."""

    full_name = serializers.CharField(source="get_full_name", read_only=True)
    branch_id = serializers.IntegerField(read_only=True, allow_null=True)
    branch_name = serializers.CharField(source="branch.name", read_only=True, allow_null=True)
    capabilities = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id", "username", "full_name", "email", "role", "branch_id",
            "branch_name", "is_active", "date_joined", "capabilities",
        )
        read_only_fields = fields

    @extend_schema_field(StaffCapabilitiesSerializer)
    def get_capabilities(self, obj):
        request = self.context.get("request")
        actor = getattr(request, "user", None)
        return get_staff_target_capabilities(actor, obj)


class StaffStatusResponseSerializer(serializers.Serializer):
    message = serializers.CharField()
    user = StaffDirectorySerializer()


class StaffCreateSerializer(serializers.ModelSerializer):
    branch = serializers.PrimaryKeyRelatedField(
        queryset=Branch.objects.filter(is_active=True),
        required=False,
        allow_null=True,
    )
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    class Meta:
        model = User
        fields = (
            "username", "email", "first_name", "last_name", "role", "branch", "password",
        )
        extra_kwargs = {
            "email": {"required": False, "allow_blank": True},
            "first_name": {"required": False, "allow_blank": True},
            "last_name": {"required": False, "allow_blank": True},
        }

    def validate_username(self, value):
        validate_login_identifier(value)
        return value

    def validate_email(self, value):
        normalized = value.strip().lower()
        validate_login_identifier(normalized)
        return normalized

    def validate(self, attrs):
        reject_protected_fields(self.initial_data, allow=("password",))
        actor = self.context["request"].user
        role = attrs["role"]

        if actor.role == User.Role.ADMIN and role not in (User.Role.STAFF, User.Role.BRANCH_MANAGER):
            raise serializers.ValidationError({
                "role": "Administrators may create Staff or Branch Manager accounts only."
            })

        if actor.role == User.Role.BRANCH_MANAGER:
            if "branch" in self.initial_data:
                raise serializers.ValidationError({
                    "branch": "Branch managers cannot choose or override the assigned branch."
                })
            if role != User.Role.STAFF:
                raise serializers.ValidationError({
                    "role": "Branch managers may create Staff accounts only."
                })
            attrs["branch"] = actor.branch

        branch = attrs.get("branch")
        if role == User.Role.BRANCH_MANAGER and (branch is None or not branch.is_active):
            raise serializers.ValidationError({
                "branch": "An active branch is required for a Branch Manager account."
            })
        if "branch" in attrs and branch is not None and not branch.is_active:
            raise serializers.ValidationError({
                "branch": "Staff can only be assigned to an active branch."
            })

        prospective_user = User(username=attrs["username"], email=attrs.get("email", ""))
        try:
            validate_password(attrs["password"], user=prospective_user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)}) from exc

        return attrs

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user


class StaffUpdateSerializer(serializers.ModelSerializer):
    branch = serializers.PrimaryKeyRelatedField(
        queryset=Branch.objects.filter(is_active=True),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = User
        fields = ("username", "email", "first_name", "last_name", "role", "branch")
        extra_kwargs = {
            "email": {"required": False, "allow_blank": True},
            "first_name": {"required": False, "allow_blank": True},
            "last_name": {"required": False, "allow_blank": True},
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        actor = self.context["request"].user
        if actor.role == User.Role.BRANCH_MANAGER:
            self.fields.pop("role")
            self.fields.pop("branch")

    def validate_username(self, value):
        validate_login_identifier(value, self.instance)
        return value

    def validate_email(self, value):
        normalized = value.strip().lower()
        validate_login_identifier(normalized, self.instance)
        return normalized

    def validate(self, attrs):
        actor = self.context["request"].user
        reject_protected_fields(
            self.initial_data,
            extra=("role", "branch") if actor.role == User.Role.BRANCH_MANAGER else (),
        )

        if actor.pk == self.instance.pk and {"role", "branch"} & set(self.initial_data.keys()):
            raise serializers.ValidationError({
                field: "You cannot change your own role or branch."
                for field in ("role", "branch")
                if field in self.initial_data
            })

        if actor.role == User.Role.ADMIN and attrs.get("role") in (
            User.Role.ADMIN,
            User.Role.SUPER_ADMIN,
        ):
            raise serializers.ValidationError({
                "role": "Administrators cannot assign Admin or Super Admin roles."
            })

        role = attrs.get("role", self.instance.role)
        branch = attrs.get("branch", self.instance.branch)
        if role == User.Role.BRANCH_MANAGER and (branch is None or not branch.is_active):
            raise serializers.ValidationError({
                "branch": "An active branch is required for a Branch Manager account."
            })
        if "branch" in attrs and branch is not None and not branch.is_active:
            raise serializers.ValidationError({
                "branch": "Staff can only be assigned to an active branch."
            })

        return attrs


class StaffLoginResponseSerializer(serializers.Serializer):
    refresh = serializers.CharField()
    access = serializers.CharField()
    user = CurrentUserSerializer()


class StaffLogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class StaffTokenRefreshSerializer(TokenRefreshSerializer):
    """Return a normal token error if the account was removed after issuance."""

    def validate(self, attrs):
        try:
            return super().validate(attrs)
        except User.DoesNotExist as exc:
            raise AuthenticationFailed("Invalid or expired refresh token.") from exc


class StaffLoginSerializer(serializers.Serializer):
    username_or_email = serializers.CharField(trim_whitespace=True)
    password = serializers.CharField(write_only=True, trim_whitespace=False, style={"input_type": "password"})

    default_error_messages = {"invalid_credentials": "Invalid username/email or password."}

    def validate(self, attrs):
        identifier = attrs["username_or_email"]
        matches = User.objects.filter(
            Q(username__iexact=identifier) | Q(email__iexact=identifier)
        ).distinct()
        # Emails are not unique in the current user model. Reject ambiguous
        # identifiers instead of authenticating an arbitrary account.
        if matches.count() != 1:
            # Match the password-hashing cost of a normal failed login so
            # account existence is not exposed through an easy timing probe.
            User().set_password(attrs["password"])
            raise AuthenticationFailed(self.error_messages["invalid_credentials"])

        candidate = matches.first()
        user = authenticate(
            request=self.context.get("request"),
            username=candidate.get_username(),
            password=attrs["password"],
        )
        if user is None or not user.is_active:
            raise AuthenticationFailed(self.error_messages["invalid_credentials"])

        refresh = RefreshToken.for_user(user)
        return {
            "refresh": str(refresh),
            "access": str(refresh.access_token),
            "user": CurrentUserSerializer(user).data,
        }
