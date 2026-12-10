from rest_framework.viewsets import ReadOnlyModelViewSet
from rest_framework.permissions import AllowAny
from accounts.permissions import IsBranchStockMember

from .models import Branch, BranchStock
from .serializers import BranchSerializer, BranchStockSerializer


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
    permission_classes = [IsBranchStockMember]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user.is_superuser or user.role in ["SUPER_ADMIN", "ADMIN"]:
            return queryset
        return queryset.filter(branch_id=user.branch_id)
