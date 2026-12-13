from rest_framework import generics
from rest_framework import status
from rest_framework.response import Response
from rest_framework.viewsets import ReadOnlyModelViewSet
from rest_framework.permissions import AllowAny

from .models import Branch, BranchStock, StockMovement
from .permissions import CanManageStockMovement, CanViewBranchInventory
from .serializers import (
    BranchSerializer,
    BranchStockSerializer,
    StockMovementCreateSerializer,
    StockMovementSerializer,
)


class BranchViewSet(ReadOnlyModelViewSet):

    queryset = Branch.objects.filter(is_active=True)

    serializer_class = BranchSerializer
    permission_classes = [AllowAny]


class BranchStockViewSet(ReadOnlyModelViewSet):

    queryset = BranchStock.objects.select_related(
        "branch",
        "product"
    )

    serializer_class = BranchStockSerializer
    permission_classes = [CanViewBranchInventory]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user.is_superuser or user.role in ["SUPER_ADMIN", "ADMIN"]:
            return queryset
        return queryset.filter(branch_id=user.branch_id)


class StockMovementListCreateView(generics.ListCreateAPIView):
    queryset = StockMovement.objects.select_related(
        "branch", "product", "performed_by", "order",
    )

    def get_permissions(self):
        permission = CanManageStockMovement if self.request.method == "POST" else CanViewBranchInventory
        return [permission()]

    def get_serializer_class(self):
        if self.request.method == "POST":
            return StockMovementCreateSerializer
        return StockMovementSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if not (user.is_superuser or user.role in {"SUPER_ADMIN", "ADMIN"}):
            queryset = queryset.filter(branch_id=user.branch_id)

        branch_id = self.request.query_params.get("branch")
        product_id = self.request.query_params.get("product")
        movement_type = self.request.query_params.get("movement_type")
        if branch_id:
            queryset = queryset.filter(branch_id=branch_id)
        if product_id:
            queryset = queryset.filter(product_id=product_id)
        if movement_type:
            queryset = queryset.filter(movement_type=movement_type)
        return queryset

    def get_serializer_context(self):
        return super().get_serializer_context()

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        movement = serializer.save()
        return Response(
            StockMovementSerializer(movement, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )
