from drf_spectacular.utils import extend_schema
from django.db import transaction
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.settings import api_settings as jwt_settings
from rest_framework_simplejwt.tokens import RefreshToken

from .serializers import (
    CurrentUserSerializer,
    StaffCreateSerializer,
    StaffDirectorySerializer,
    StaffLoginResponseSerializer,
    StaffLoginSerializer,
    StaffLogoutSerializer,
    StaffStatusResponseSerializer,
    StaffUpdateSerializer,
)
from .permissions import (
    CanCreateStaffAccount,
    CanManageStaffActivation,
    CanUpdateStaffAccount,
    CanViewStaffDirectory,
    scope_staff_targets,
)
from .models import User


class StaffLoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get_authenticate_header(self, request):
        # Keep login unauthenticated, while preserving DRF's 401 response for
        # failed credentials instead of downgrading it to 403.
        return 'Bearer realm="api"'

    @extend_schema(request=StaffLoginSerializer, responses={200: StaffLoginResponseSerializer})
    def post(self, request):
        serializer = StaffLoginSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        return Response(serializer.validated_data, status=status.HTTP_200_OK)


class CurrentUserView(APIView):
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=CurrentUserSerializer)
    def get(self, request):
        return Response(CurrentUserSerializer(request.user).data)


class StaffLogoutView(APIView):
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticated]

    @extend_schema(
        request=StaffLogoutSerializer,
        responses={205: None},
    )
    def post(self, request):
        serializer = StaffLogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        raw_refresh = serializer.validated_data["refresh"]

        try:
            refresh = RefreshToken(raw_refresh)
            if str(refresh.get(jwt_settings.USER_ID_CLAIM)) != str(request.user.pk):
                return Response({"detail": "Invalid refresh token."}, status=status.HTTP_400_BAD_REQUEST)
            refresh.blacklist()
        except TokenError:
            return Response({"detail": "Invalid refresh token."}, status=status.HTTP_400_BAD_REQUEST)

        return Response(status=status.HTTP_205_RESET_CONTENT)


class StaffDirectoryQuerysetMixin:
    """Apply the same role/branch boundaries to reads and writes."""

    def get_queryset(self):
        user = self.request.user
        queryset = User.objects.select_related("branch").order_by("id")
        operation = "edit" if self.request.method in ("PUT", "PATCH") else "view"
        return scope_staff_targets(queryset, user, operation=operation)


class StaffListView(StaffDirectoryQuerysetMixin, generics.ListCreateAPIView):
    def get_serializer_class(self):
        if self.request.method == "POST":
            return StaffCreateSerializer
        return StaffDirectorySerializer

    def get_permissions(self):
        role_permission = CanCreateStaffAccount if self.request.method == "POST" else CanViewStaffDirectory
        return [IsAuthenticated(), role_permission()]

    @extend_schema(responses=StaffDirectorySerializer(many=True))
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(request=StaffCreateSerializer, responses={201: StaffDirectorySerializer})
    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            StaffDirectorySerializer(user, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )


class StaffDetailView(StaffDirectoryQuerysetMixin, generics.RetrieveUpdateAPIView):
    lookup_url_kwarg = "pk"

    def get_serializer_class(self):
        if self.request.method in ("PUT", "PATCH"):
            return StaffUpdateSerializer
        return StaffDirectorySerializer

    def get_permissions(self):
        role_permission = CanUpdateStaffAccount if self.request.method in ("PUT", "PATCH") else CanViewStaffDirectory
        return [IsAuthenticated(), role_permission()]

    @extend_schema(responses=StaffDirectorySerializer)
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(request=StaffUpdateSerializer, responses=StaffDirectorySerializer)
    def put(self, request, *args, **kwargs):
        return super().put(request, *args, **kwargs)

    @extend_schema(request=StaffUpdateSerializer, responses=StaffDirectorySerializer)
    def patch(self, request, *args, **kwargs):
        return super().patch(request, *args, **kwargs)

    def update(self, request, *args, **kwargs):
        response = super().update(request, *args, **kwargs)
        return Response(
            StaffDirectorySerializer(
                self.get_object(), context=self.get_serializer_context(),
            ).data,
            status=response.status_code,
        )


class StaffAccountStatusView(generics.GenericAPIView):
    serializer_class = StaffDirectorySerializer
    permission_classes = [IsAuthenticated, CanManageStaffActivation]
    lookup_url_kwarg = "pk"
    activate = False

    def get_queryset(self):
        actor = self.request.user
        queryset = User.objects.select_for_update()
        operation = "activate" if self.activate else "deactivate"
        return scope_staff_targets(queryset, actor, operation=operation)

    @extend_schema(request=None, responses=StaffStatusResponseSerializer)
    @transaction.atomic
    def post(self, request, *args, **kwargs):
        if request.data:
            raise ValidationError({
                "detail": "This action does not accept account fields in the request body."
            })

        target = self.get_object()
        if target.is_active == self.activate:
            message = "Account is already active." if self.activate else "Account is already inactive."
        else:
            target.is_active = self.activate
            target.save(update_fields=["is_active"])
            message = "Account activated." if self.activate else "Account deactivated."

        return Response({
            "message": message,
            "user": StaffDirectorySerializer(
                target, context=self.get_serializer_context(),
            ).data,
        }, status=status.HTTP_200_OK)


class StaffActivateView(StaffAccountStatusView):
    activate = True


class StaffDeactivateView(StaffAccountStatusView):
    activate = False
