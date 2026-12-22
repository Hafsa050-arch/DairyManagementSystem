import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Minus, ShoppingBag, Trash2 } from 'lucide-react';
import { api, Paginated } from '@/lib/api';
import { formatPKR, formatQty } from '@/lib/format';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  PageHeader,
  SearchInput,
  Select,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

interface Customer {
  customer_id: number;
  full_name: string;
  phone: string;
  status: string;
  outstanding_balance: number;
}

interface Product {
  product_id: number;
  product_name: string;
  unit: string;
  selling_price: number;
  stock_qty: number;
}

export function AdditionalPurchasePage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [discount, setDiscount] = useState('0');
  const [cart, setCart] = useState<{ product: Product; quantity: number }[]>([]);

  const { data: custData } = useQuery({
    queryKey: ['active-customers', customerSearch],
    queryFn: () =>
      api.get<Paginated<Customer>>(
        `/customers?status=ACTIVE&limit=100&search=${encodeURIComponent(customerSearch)}`,
      ),
  });
  const customers = custData?.data ?? [];
  const selectedCustomer = customers.find((c) => String(c.customer_id) === selectedCustomerId);

  const { data: prodData } = useQuery({
    queryKey: ['products-additional'],
    queryFn: () => api.get<Paginated<Product>>('/products?active_only=true&limit=100'),
  });
  const products = prodData?.data ?? [];

  const subtotal = cart.reduce((s, i) => s + i.quantity * Number(i.product.selling_price), 0);
  const discNum = Math.max(0, Number(discount) || 0);
  const netTotal = Math.max(0, subtotal - discNum);

  const addItem = (p: Product) => {
    if (Number(p.stock_qty) <= 0) {
      toast.error(`${p.product_name} is out of stock.`);
      return;
    }
    setCart((prev) => {
      const ex = prev.find((i) => i.product.product_id === p.product_id);
      if (ex) {
        if (ex.quantity + 1 > Number(p.stock_qty)) {
          toast.error('Not enough stock available.');
          return prev;
        }
        return prev.map((i) =>
          i.product.product_id === p.product_id ? { ...i, quantity: i.quantity + 1 } : i,
        );
      }
      return [...prev, { product: p, quantity: 1 }];
    });
  };

  const mutation = useMutation({
    mutationFn: () =>
      api.post('/sales', {
        sale_type: 'ADDITIONAL',
        customer_id: Number(selectedCustomerId),
        discount: discNum,
        items: cart.map((i) => ({ product_id: i.product.product_id, quantity: i.quantity })),
      }),
    onSuccess: () => {
      toast.success('Additional purchase saved and will appear on the customer’s monthly bill.');
      setCart([]);
      setDiscount('0');
      qc.invalidateQueries({ queryKey: ['products-additional'] });
      qc.invalidateQueries({ queryKey: ['active-customers'] });
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Additional Purchase"
        description="Record extra items for an ACTIVE customer — billed on their monthly statement"
      />

      <Card>
        <CardContent className="grid grid-cols-1 gap-4 pt-5 md:grid-cols-3">
          <div>
            <Label>Filter Active Customers</Label>
            <SearchInput
              value={customerSearch}
              onChange={setCustomerSearch}
              placeholder="Name or phone..."
              className="mt-1 sm:w-full"
            />
          </div>
          <div>
            <Label htmlFor="add-customer">Select Customer *</Label>
            <Select
              id="add-customer"
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="mt-1"
            >
              <option value="">-- Choose active customer --</option>
              {customers.map((c) => (
                <option key={c.customer_id} value={c.customer_id}>
                  {c.full_name} ({c.phone})
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col justify-center rounded-lg border bg-muted/40 px-4 py-2">
            <span className="text-xs text-muted-foreground">Current Outstanding Balance</span>
            <span className="text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {selectedCustomer ? formatPKR(selectedCustomer.outstanding_balance) : '—'}
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-2">
          {products.map((p) => (
            <button
              key={p.product_id}
              type="button"
              disabled={Number(p.stock_qty) <= 0}
              onClick={() => addItem(p)}
              className="flex items-center justify-between rounded-xl border bg-card p-3.5 text-left shadow-sm hover:border-primary disabled:opacity-50"
            >
              <div>
                <div className="text-sm font-semibold">{p.product_name}</div>
                <div className="text-xs text-muted-foreground">
                  Stock: {formatQty(p.stock_qty)} {p.unit}
                </div>
              </div>
              <div className="text-sm font-bold tabular-nums text-primary">
                {formatPKR(p.selling_price)}
              </div>
            </button>
          ))}
        </div>

        <Card className="h-fit">
          <CardHeader className="border-b">
            <CardTitle className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-primary" /> Order Summary
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            {cart.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">No items added yet.</p>
            ) : (
              <div className="space-y-2">
                {cart.map((item) => (
                  <div key={item.product.product_id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex-1 truncate font-medium">{item.product.product_name}</span>
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-6 w-6"
                        onClick={() =>
                          setCart((prev) =>
                            prev
                              .map((x) =>
                                x.product.product_id === item.product.product_id
                                  ? { ...x, quantity: x.quantity - 1 }
                                  : x,
                              )
                              .filter((x) => x.quantity > 0),
                          )
                        }
                      >
                        <Minus className="h-3 w-3" />
                      </Button>
                      <span className="w-6 text-center tabular-nums">{item.quantity}</span>
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-6 w-6"
                        onClick={() => addItem(item.product)}
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-red-500"
                        onClick={() =>
                          setCart((prev) =>
                            prev.filter((x) => x.product.product_id !== item.product.product_id),
                          )
                        }
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div>
              <Label htmlFor="add-disc">Discount (PKR)</Label>
              <Input
                id="add-disc"
                type="number"
                min={0}
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>

            <div className="space-y-1 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="tabular-nums">{formatPKR(subtotal)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>To Add to Monthly Bill</span>
                <span className="tabular-nums text-primary">{formatPKR(netTotal)}</span>
              </div>
            </div>

            <Button
              className="w-full"
              disabled={!selectedCustomerId || cart.length === 0 || mutation.isPending}
              onClick={() => {
                if (discNum > subtotal) {
                  toast.error('Discount cannot exceed subtotal');
                  return;
                }
                mutation.mutate();
              }}
            >
              {mutation.isPending ? 'Saving...' : 'Save to Monthly Bill'}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
