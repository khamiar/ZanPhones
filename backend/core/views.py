from rest_framework.viewsets import ReadOnlyModelViewSet
from rest_framework.permissions import AllowAny

from .models import CurrencyConfig
from .serializers import CurrencyConfigSerializer


class CurrencyConfigViewSet(ReadOnlyModelViewSet):

    queryset = CurrencyConfig.objects.all()

    serializer_class = CurrencyConfigSerializer
    permission_classes = [AllowAny]
