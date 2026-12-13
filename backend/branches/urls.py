from rest_framework.routers import DefaultRouter
from django.urls import path
from .views import BranchViewSet, BranchStockViewSet, StockMovementListCreateView

router = DefaultRouter()

router.register("branches", BranchViewSet)
router.register("stock", BranchStockViewSet)

urlpatterns = router.urls + [
    path("stock-movements/", StockMovementListCreateView.as_view(), name="stock-movement-list"),
]
