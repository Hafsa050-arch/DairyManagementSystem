import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CreditCard, Printer } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDate, formatMonth, formatPKR, formatQty } from '@/lib/format';
import {
  Button,
  Card,
  CardContent,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

interface BillDetailResponse {
  bill: {
    bill_id: number;
    customer_id: number;
    customer_name: string;
    customer_phone: string;
    customer_address: string;
    bill_month: string;
    delivery_charge: number;
    total_amount: number;
    paid_amount: number;
    balance: number;
    status: string;
  };
  deliveryLines: {
    product_id: number;
    product_name: string;
    unit: string;
    unit_price: number;
    days_count: number;
    total_qty: number;
    line_total: number;
  }[];
  additionalLines: {
    sale_id: number;
    sale_date: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    discount: number;
    line_total: number;
  }[];
  payments: {
    payment_id: number;
    payment_date: string;
    amount: number;
    method: string;
    recorded_by_name: string | null;
  }[];
  breakdown: {
    delivery_subtotal: number;
    additional_gross: number;
    additional_discount: number;
    additional_net: number;
    delivery_charge: number;
    total_amount: number;
    paid_amount: number;
    balance: number;
  };
}

export function BillDetailPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'CASH' | 'CARD' | 'MOBILE' | 'BANK'>('CASH');

  const { data, isLoading } = useQuery({
    queryKey: ['bill-detail', id],
    queryFn: () => api.get<BillDetailResponse>(`/bills/${id}`),
  });

  const payMutation = useMutation({
    mutationFn: () =>
      api.post('/payments', {
        bill_id: Number(id),
        amount: Number(payAmount),
        method: payMethod,
      }),
    onSuccess: () => {
      toast.success('Payment recorded');
      setPayOpen(false);
      qc.invalidateQueries({ queryKey: ['bill-detail', id] });
      qc.invalidateQueries({ queryKey: ['bills'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (isLoading || !data) {
    return <Skeleton className="h-96 w-full" />;
  }

  const { bill, deliveryLines, additionalLines, payments, breakdown } = data;

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Bill #${bill.bill_id} — ${formatMonth(bill.bill_month)}`}
        description={bill.customer_name}
        actions={
          <>
            <Link to="/bills">
              <Button variant="outline">
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
            </Link>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Print Bill
            </Button>
            {Number(bill.balance) > 0 && (
              <Button
                onClick={() => {
                  setPayAmount(String(bill.balance));
                  setPayOpen(true);
                }}
              >
                <CreditCard className="h-4 w-4" /> Record Payment
              </Button>
            )}
          </>
        }
      />

      <Card className="print-only-full mx-auto max-w-4xl">
        <CardContent className="space-y-6 p-6 sm:p-8">
          {/* Invoice Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
            <div>
              <h2 className="text-xl font-bold text-primary">Pure Dairy Shop (DSMS)</h2>
              <p className="text-xs text-muted-foreground">Monthly Customer Statement</p>
            </div>
            <div className="text-right text-sm">
              <div className="font-semibold">Bill #{bill.bill_id}</div>
              <div className="text-muted-foreground">Month: {formatMonth(bill.bill_month)}</div>
              <div className="mt-1">
                <StatusBadge status={bill.status} />
              </div>
            </div>
          </div>

          {/* Customer Block */}
          <div className="text-sm">
            <div className="text-xs font-semibold uppercase text-muted-foreground">Billed To</div>
            <div className="mt-1 font-semibold">{bill.customer_name}</div>
            <div className="text-muted-foreground">{bill.customer_address}</div>
            <div className="text-muted-foreground">{bill.customer_phone}</div>
          </div>

          {/* Delivered Subscription Lines */}
          <div>
            <h3 className="mb-2 text-sm font-semibold">Delivered Subscription Items</h3>
            {deliveryLines.length === 0 ? (
              <p className="text-xs text-muted-foreground">No delivered subscription items this month.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2 text-right">Days</th>
                    <th className="px-3 py-2 text-right">Total Qty</th>
                    <th className="px-3 py-2 text-right">Unit Price</th>
                    <th className="px-3 py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {deliveryLines.map((l, idx) => (
                    <tr key={idx} className="border-b last:border-0">
                      <td className="px-3 py-2">{l.product_name}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{l.days_count}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatQty(l.total_qty)} {l.unit}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatPKR(l.unit_price)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium">
                        {formatPKR(l.line_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Additional Purchases */}
          <div>
            <h3 className="mb-2 text-sm font-semibold">Additional Purchases</h3>
            {additionalLines.length === 0 ? (
              <p className="text-xs text-muted-foreground">No additional purchases this month.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Unit Price</th>
                    <th className="px-3 py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {additionalLines.map((l, idx) => (
                    <tr key={idx} className="border-b last:border-0">
                      <td className="px-3 py-2">{formatDate(l.sale_date)}</td>
                      <td className="px-3 py-2">{l.product_name}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatQty(l.quantity)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatPKR(l.unit_price)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium">
                        {formatPKR(l.line_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Totals Breakdown */}
          <div className="flex justify-end">
            <div className="w-full max-w-xs space-y-1.5 rounded-lg border bg-muted/30 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subscription Items</span>
                <span className="tabular-nums">{formatPKR(breakdown.delivery_subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Additional Purchases</span>
                <span className="tabular-nums">{formatPKR(breakdown.additional_gross)}</span>
              </div>
              {breakdown.additional_discount > 0 && (
                <div className="flex justify-between text-red-600">
                  <span>Discounts</span>
                  <span className="tabular-nums">-{formatPKR(breakdown.additional_discount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">Delivery Charge</span>
                <span className="tabular-nums">{formatPKR(breakdown.delivery_charge)}</span>
              </div>
              <div className="flex justify-between border-t pt-2 text-base font-bold">
                <span>Total Amount</span>
                <span className="tabular-nums">{formatPKR(breakdown.total_amount)}</span>
              </div>
              <div className="flex justify-between text-emerald-600">
                <span>Paid Amount</span>
                <span className="tabular-nums">{formatPKR(breakdown.paid_amount)}</span>
              </div>
              <div className="flex justify-between border-t pt-2 text-base font-bold text-red-600 dark:text-red-400">
                <span>Balance Due</span>
                <span className="tabular-nums">{formatPKR(breakdown.balance)}</span>
              </div>
            </div>
          </div>

          {/* Payment History */}
          <div>
            <h3 className="mb-2 text-sm font-semibold">Payment History</h3>
            {payments.length === 0 ? (
              <p className="text-xs text-muted-foreground">No payments recorded yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2">Payment #</th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Method</th>
                    <th className="px-3 py-2">Recorded By</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.payment_id} className="border-b last:border-0">
                      <td className="px-3 py-2 font-mono text-xs">#{p.payment_id}</td>
                      <td className="px-3 py-2">{formatDate(p.payment_date)}</td>
                      <td className="px-3 py-2 text-xs">{p.method}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{p.recorded_by_name ?? '—'}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-emerald-600">
                        {formatPKR(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </CardContent>
      </Card>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Record Payment">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            payMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="rounded-lg bg-muted/50 p-3 text-sm">
            Balance Due: <strong className="tabular-nums">{formatPKR(bill.balance)}</strong>
          </div>
          <div>
            <Label>Amount (PKR)</Label>
            <Input
              type="number"
              step="0.01"
              min={0.01}
              max={bill.balance}
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="mt-1 tabular-nums"
            />
          </div>
          <div>
            <Label>Method</Label>
            <Select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as 'CASH' | 'CARD' | 'MOBILE' | 'BANK')}
              className="mt-1"
            >
              <option value="CASH">Cash</option>
              <option value="CARD">Card</option>
              <option value="MOBILE">Mobile Wallet</option>
              <option value="BANK">Bank Transfer</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPayOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={payMutation.isPending}>
              Save Payment
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
