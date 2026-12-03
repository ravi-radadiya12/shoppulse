import type { Product } from '@shoppulse/shared';
import { Badge } from '../../components/ui/Badge';

export function StockBadge({ product }: { product: Product }) {
  if (!product.isActive) return <Badge tone="slate">Discontinued</Badge>;
  if (product.stockQty === 0) return <Badge tone="red">Out of stock</Badge>;
  if (product.stockQty <= product.reorderLevel) return <Badge tone="amber">Low stock</Badge>;
  return <Badge tone="green">In stock</Badge>;
}
