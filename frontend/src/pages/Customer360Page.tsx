import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Phone, MapPin, ShoppingBag, CreditCard } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDate, formatMonth, formatPKR, formatQty } from '@/lib/format';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

interface SummaryResponse {
  customer: {
    customer_id: number;
    full_name: string;
    phone: string;
    address: string;
    customer_type: string;
    status: string;
  };
  activeSubscription: {
    subscription_id: number;
    plan_name: string;
    delivery_charge: number;
    start_date: string;
    status: string;
    items: { product_name: string; daily_qty: number; unit: string; selling_price: number }[];
  } | null;
  lastDeliveries: {
    delivery_id: number;
    delivery_date: string;
    status: string;
    rider_name: string | null;
    delivery_total: number;
  }[];
  bills: {
    bill_id: number;
    bill_month: string;
    total_amount: number;
    paid_amount: number;
    balance: number;
    status: string;
  }[];
  payments: {
    payment_id: number;
    bill_month: string;
    payment_date: string;
    amount: number;
    method: string;
  }[];
  outstandingBalance: number;
}

export function Customer360Page() {
  const { id } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const [payBill, setPayBill] = useState<{ bill_id: number; balance: number; bill_month: string } | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'CASH' | 'CARD' | 'MOBILE' | 'BANK'>('CASH');

  const { data, isLoading } = useQuery({
    queryKey: ['customer-summary', id],
    queryFn: () => api.get<SummaryResponse>(`/customers/${id}/summary`),
  });

  const payMutation = useMutation({
    mutationFn: () =>
      api.post('/payments', {
        bill_id: payBill!.bill_id,
        amount: Number(payAmount),
        method: payMethod,
      }),
    onSuccess: () => {
      toast.success('Payment recorded');
      setPayBill(null);
      qc.invalidateQueries({ queryKey: ['customer-summary', id] });
      qc.invalidateQueries({ queryKey: ['bills'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const { customer, activeSubscription, lastDeliveries, bills, payments, outstandingBalance } = data;
  const firstOpenBill = bills.find((b) => Number(b.balance) > 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title={customer.full_name}
        description="Customer 360° profile — subscription, deliveries, bills & payments"
        actions={
          <>
            <Link to="/customers">
              <Button variant="outline">
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
            </Link>
            <Link to="/additional-purchase">
              <Button variant="secondary">
                <ShoppingBag className="h-4 w-4" /> Additional Purchase
              </Button>
            </Link>
            {firstOpenBill && (
              <Button
                onClick={() => {
                  setPayBill(firstOpenBill);
                  setPayAmount(String(firstOpenBill.balance));
                }}
              >
                <CreditCard className="h-4 w-4" /> Record Payment
              </Button>
            )}
          </>
        }
      />

      {/* Profile & Outstanding */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>Profile</span>
              <StatusBadge status={customer.status} />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex items-center gap-2">
              <Phone className="h-4 w-4 text-muted-foreground" /> {customer.phone}
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-muted-foreground" /> {customer.address}
            </div>
            <div className="text-xs text-muted-foreground">Type: {customer.customer_type}</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex h-full flex-col justify-center p-5">
            <span className="text-xs font-medium text-muted-foreground">Outstanding Balance</span>
            <span
              className={`mt-1 text-3xl font-bold tabular-nums ${
                outstandingBalance > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600'
              }`}
            >
              {formatPKR(outstandingBalance)}
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Active Subscription */}
      <Card>
        <CardHeader>
          <CardTitle>Subscription Plan</CardTitle>
        </CardHeader>
        <CardContent>
          {!activeSubscription ? (
            <p className="text-sm text-muted-foreground">No active or recent subscription.</p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-base font-semibold">{activeSubscription.plan_name}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    Started {formatDate(activeSubscription.start_date)} • Delivery Charge{' '}
                    {formatPKR(activeSubscription.delivery_charge)}/mo
                  </span>
                </div>
                <StatusBadge status={activeSubscription.status} />
              </div>
              <div className="flex flex-wrap gap-2">
                {activeSubscription.items?.map((i, idx) => (
                  <div key={idx} className="rounded-lg border bg-muted/40 px-3 py-1.5 text-xs">
                    <strong>{i.product_name}</strong>: {formatQty(i.daily_qty)} {i.unit}/day
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Bills & Payments */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Monthly Bills</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {bills.length === 0 ? (
              <p className="text-sm text-muted-foreground">No bills generated yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2">Month</th>
                    <th className="py-2 text-right">Total</th>
                    <th className="py-2 text-right">Balance</th>
                    <th className="py-2 text-right">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map((b) => (
                    <tr key={b.bill_id} className="border-b last:border-0">
                      <td className="py-2.5">
                        <Link to={`/bills/${b.bill_id}`} className="font-medium text-primary hover:underline">
                          {formatMonth(b.bill_month)}
                        </Link>
                      </td>
                      <td className="py-2.5 text-right tabular-nums">{formatPKR(b.total_amount)}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatPKR(b.balance)}</td>
                      <td className="py-2.5 text-right">
                        <StatusBadge status={b.status} />
                      </td>
                      <td className="py-2.5 text-right">
                        {Number(b.balance) > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setPayBill(b);
                              setPayAmount(String(b.balance));
                            }}
                          >
                            Pay
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Last 10 Deliveries</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {lastDeliveries.length === 0 ? (
              <p className="text-sm text-muted-foreground">No deliveries recorded.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2">Date</th>
                    <th className="py-2">Rider</th>
                    <th className="py-2 text-right">Value</th>
                    <th className="py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {lastDeliveries.map((d) => (
                    <tr key={d.delivery_id} className="border-b last:border-0">
                      <td className="py-2.5">{formatDate(d.delivery_date)}</td>
                      <td className="py-2.5 text-xs text-muted-foreground">{d.rider_name ?? '—'}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatPKR(d.delivery_total)}</td>
                      <td className="py-2.5 text-right">
                        <StatusBadge status={d.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Payment History */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Payments</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2">Payment Date</th>
                    <th className="py-2">Bill Month</th>
                    <th className="py-2">Method</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.payment_id} className="border-b last:border-0">
                      <td className="py-2">{formatDate(p.payment_date)}</td>
                      <td className="py-2">{formatMonth(p.bill_month)}</td>
                      <td className="py-2 text-xs">{p.method}</td>
                      <td className="py-2 text-right font-medium tabular-nums text-emerald-600">
                        {formatPKR(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={Boolean(payBill)}
        onClose={() => setPayBill(null)}
        title={`Record Payment (${payBill ? formatMonth(payBill.bill_month) : ''})`}
      >
        {payBill && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              payMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="rounded-lg bg-muted/50 p-3 text-sm">
              Remaining Balance: <strong className="tabular-nums">{formatPKR(payBill.balance)}</strong>
            </div>
            <div>
              <Label htmlFor="c360-pay-amt">Amount (PKR)</Label>
              <Input
                id="c360-pay-amt"
                type="number"
                step="0.01"
                min={0.01}
                max={payBill.balance}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor="c360-pay-method">Method</Label>
              <Select
                id="c360-pay-method"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as 'CASH' | 'CARD' | 'MOBILE' | 'BANK')}
                className="mt-1"
              >
                <option value="CASH">Cash</option>
                <option value="CARD">Card</option>
                <option value="MOBILE">Mobile</option>
                <option value="BANK">Bank</option>
              </Select>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPayBill(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={payMutation.isPending}>
                Save Payment
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
