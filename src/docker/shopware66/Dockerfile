# Pre-seeded Shopware 6.6 image for Heron integration and functional testing.
#
# Based on dockware/play which ships with:
#   - Shopware 6.6 fully installed
#   - Demo catalog (products visible on listing page)
#   - Invoice payment method
#   - Standard shipping method
#   - Built-in Shopware cookie consent banner
#
# Published to Docker Hub as: yorvolabs/heron-shopware:6.6
# Rebuilt when a new Shopware 6.6 patch is released.

FROM dockware/play:6.6.10.6

COPY --chmod=755 boot_end.sh /var/www/boot_end.sh

EXPOSE 80
