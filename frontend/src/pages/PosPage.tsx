import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, Plus, Printer, ShoppingCart, Trash2 } from 'lucide-react';
import { api, Paginated } from '@/lib/api';
import { formatDate, formatPKR, formatQty } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

interface Product {
  product_id: number;
  product_name: string;
  category_name: string;
  unit: string;
  selling_price: number;
  stock_qty: number;
  stock_status: string;
}

interface CartItem {
  product: Product;
  quantity: number;
}

interface SaleReceipt {
  sale_id: number;
  sale_type: string;
  sale_date: string;
  payment_method: string;
  subtotal: number;
  discount: number;
  net_total: number;
  created_by_name: string;
  items: { item_id: number; product_name: string; unit: string; quantity: number; unit_price: number; line_total: number }[];
}

export function PosPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discount, setDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'CARD' | 'MOBILE' | 'BANK'>('CASH');
  const [receipt, setReceipt] = useState<SaleReceipt | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['products-pos', search],
    queryFn: () =>
      api.get<Paginated<Product>>(
        `/products?active_only=true&limit=100&search=${encodeURIComponent(search)}`,
      ),
  });

  const products = data?.data ?? [];

  const subtotal = cart.reduce((sum, i) => sum + i.quantity * Number(i.product.selling_price), 0);
  const discNum = Math.max(0, Number(discount) || 0);
  const netTotal = Math.max(0, subtotal - discNum);

  const addToCart = (product: Product) => {
    if (Number(product.stock_qty) <= 0) {
      toast.error(`${product.product_name} is out of stock.`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.product.product_id === product.product_id);
      if (existing) {
        if (existing.quantity + 1 > Number(product.stock_qty)) {
          toast.error(`Only ${formatQty(product.stock_qty)} available in stock.`);
          return prev;
        }
        return prev.map((i) =>
          i.product.product_id === product.product_id ? { ...i, quantity: i.quantity + 1 } : i,
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQty = (productId: number, newQty: number) => {
    if (newQty <= 0) {
      setCart((prev) => prev.filter((i) => i.product.product_id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((i) => {
        if (i.product.product_id !== productId) return i;
        if (newQty > Number(i.product.stock_qty)) {
          toast.error(`Only ${formatQty(i.product.stock_qty)} available for ${i.product.product_name}`);
          return i;
        }
        return { ...i, quantity: newQty };
      }),
    );
  };

  const saleMutation = useMutation({
    mutationFn: () =>
      api.post<SaleReceipt>('/sales', {
        sale_type: 'WALKIN',
        discount: discNum,
        payment_method: paymentMethod,
        items: cart.map((i) => ({ product_id: i.product.product_id, quantity: i.quantity })),
      }),
    onSuccess: (created) => {
      toast.success(`Sale #${created.sale_id} completed (${formatPKR(created.net_total)})`);
      setReceipt(created);
      setCart([]);
      setDiscount('0');
      qc.invalidateQueries({ queryKey: ['products-pos'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleCheckout = () => {
    if (cart.length === 0) {
      toast.error('Add at least one item to the cart.');
      return;
    }
    if (discNum > subtotal) {
      toast.error('Discount cannot exceed subtotal.');
      return;
    }
    saleMutation.mutate();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Point of Sale (Walk-in)"
        description="Select products, adjust quantities, apply discount and print receipt"
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Product Grid */}
        <div className="space-y-4 lg:col-span-2">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search products by name or category..."
            className="sm:w-full"
          />

          {isLoading ? (
            <div className="text-sm text-muted-foreground">Loading products...</div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {products.map((p) => {
                const out = Number(p.stock_qty) <= 0;
                return (
                  <button
                    key={p.product_id}
                    type="button"
                    disabled={out}
                    onClick={() => addToCart(p)}
                    className="flex flex-col justify-between rounded-xl border bg-card p-4 text-left shadow-sm transition-all hover:border-primary hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold leading-tight">{p.product_name}</span>
                        <StatusBadge status={p.stock_status} />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {p.category_name} • {p.unit}
                      </p>
                    </div>
                    <div className="mt-3 flex items-end justify-between border-t pt-2.5">
                      <span className="text-base font-bold tabular-nums text-primary">
                        {formatPKR(p.selling_price)}
                      </span>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        Stock: {formatQty(p.stock_qty)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Cart Panel */}
        <Card className="flex h-fit flex-col lg:sticky lg:top-20">
          <CardHeader className="border-b">
            <CardTitle className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-primary" /> Current Cart
              </span>
              <Badge variant="neutral">{cart.length} items</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            {cart.length === 0 ? (
              <div className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                Click any product card to add it to the cart.
              </div>
            ) : (
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {cart.map((item) => (
                  <div
                    key={item.product.product_id}
                    className="flex items-center justify-between gap-2 rounded-lg border p-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold">{item.product.product_name}</div>
                      <div className="text-[11px] tabular-nums text-muted-foreground">
                        {formatPKR(item.product.selling_price)} each
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => updateQty(item.product.product_id, item.quantity - 1)}
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <Input
                        type="number"
                        min={1}
                        step="any"
                        value={item.quantity}
                        onChange={(e) =>
                          updateQty(item.product.product_id, Number(e.target.value) || 0)
                        }
                        className="h-7 w-14 px-1.5 text-center text-xs tabular-nums"
                      />
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => updateQty(item.product.product_id, item.quantity + 1)}
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-red-500"
                        onClick={() => updateQty(item.product.product_id, 0)}
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 border-t pt-3">
              <div>
                <Label htmlFor="pos-discount">Discount (PKR)</Label>
                <Input
                  id="pos-discount"
                  type="number"
                  min={0}
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="mt-1 tabular-nums"
                />
              </div>
              <div>
                <Label htmlFor="pos-method">Payment Method</Label>
                <Select
                  id="pos-method"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as 'CASH' | 'CARD' | 'MOBILE' | 'BANK')}
                  className="mt-1"
                >
                  <option value="CASH">Cash</option>
                  <option value="CARD">Card</option>
                  <option value="MOBILE">Mobile Wallet</option>
                  <option value="BANK">Bank Transfer</option>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="tabular-nums">{formatPKR(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Discount</span>
                <span className="tabular-nums text-red-600">-{formatPKR(discNum)}</span>
              </div>
              <div className="flex justify-between border-t pt-2 text-base font-bold">
                <span>Total</span>
                <span className="tabular-nums text-primary">{formatPKR(netTotal)}</span>
              </div>
            </div>

            <Button
              size="lg"
              className="w-full"
              disabled={cart.length === 0 || saleMutation.isPending}
              onClick={handleCheckout}
            >
              {saleMutation.isPending ? 'Processing...' : 'Complete Sale'}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Printable Receipt Modal */}
      <Modal
        open={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        title={`Sale Receipt #${receipt?.sale_id ?? ''}`}
        maxWidth="max-w-md"
      >
        {receipt && (
          <div className="space-y-4">
            <div className="rounded-lg border bg-muted/30 p-4 text-sm">
              <div className="text-center">
                <div className="text-base font-bold">Pure Dairy Shop (DSMS)</div>
                <div className="text-xs text-muted-foreground">Walk-in Sales Receipt</div>
              </div>
              <div className="mt-3 flex justify-between border-y py-2 text-xs">
                <span>Receipt #: <strong>{receipt.sale_id}</strong></span>
                <span>Date: <strong>{formatDate(receipt.sale_date)}</strong></span>
              </div>
              <table className="mt-3 w-full text-xs">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-1">Item</th>
                    <th className="py-1 text-right">Qty</th>
                    <th className="py-1 text-right">Rate</th>
                    <th className="py-1 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {receipt.items.map((item) => (
                    <tr key={item.item_id} className="border-b last:border-0">
                      <td className="py-1.5">{item.product_name}</td>
                      <td className="py-1.5 text-right tabular-nums">{formatQty(item.quantity)}</td>
                      <td className="py-1.5 text-right tabular-nums">{formatPKR(item.unit_price)}</td>
                      <td className="py-1.5 text-right tabular-nums">{formatPKR(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 space-y-1 border-t pt-2 text-xs">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatPKR(receipt.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Discount</span>
                  <span className="tabular-nums">-{formatPKR(receipt.discount)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold">
                  <span>Total Paid ({receipt.payment_method})</span>
                  <span className="tabular-nums">{formatPKR(receipt.net_total)}</span>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print Receipt
              </Button>
              <Button onClick={() => setReceipt(null)}>New Sale</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
