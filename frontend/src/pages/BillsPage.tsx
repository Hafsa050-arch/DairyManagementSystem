import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CreditCard, FilePlus2, Eye, Trash2 } from 'lucide-react';
import { api, Paginated } from '@/lib/api';
import { currentMonthIso, formatMonth, formatPKR } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import {
  Button,
  Card,
  ConfirmDialog,
  Input,
  Label,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  StatusBadge,
  TableSkeleton,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

interface Bill {
  bill_id: number;
  customer_id: number;
  customer_name: string;
  customer_phone: string;
  bill_month: string;
  delivery_charge: number;
  total_amount: number;
  paid_amount: number;
  balance: number;
  status: string;
}

export function BillsPage() {
  const { hasRole } = useAuth();
  const canGenerate = hasRole('ADMIN', 'MANAGER');
  const qc = useQueryClient();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [month, setMonth] = useState('');
  const [page, setPage] = useState(1);

  const [genOpen, setGenOpen] = useState(false);
  const [genMonth, setGenMonth] = useState(currentMonthIso());
  const [payBill, setPayBill] = useState<Bill | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'CASH' | 'CARD' | 'MOBILE' | 'BANK'>('CASH');
  const [deleteTarget, setDeleteTarget] = useState<Bill | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['bills', page, search, status, month],
    queryFn: () =>
      api.get<Paginated<Bill>>(
        `/bills?page=${page}&limit=15&search=${encodeURIComponent(search)}&status=${status}&month=${month}`,
      ),
  });

  const generateMutation = useMutation({
    mutationFn: () =>
      api.post<{ bill_month: string; created: number; skipped_existing: number; skipped_zero: number }>(
        '/bills/generate',
        { month: genMonth },
      ),
    onSuccess: (res) => {
      toast.success(
        `Generated ${res.created} bill(s) for ${formatMonth(res.bill_month)}. Skipped ${res.skipped_existing} existing, ${res.skipped_zero} zero-amount.`,
      );
      setGenOpen(false);
      qc.invalidateQueries({ queryKey: ['bills'] });
      qc.invalidateQueries({ queryKey: ['outstanding'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const payMutation = useMutation({
    mutationFn: () =>
      api.post('/payments', {
        bill_id: payBill!.bill_id,
        amount: Number(payAmount),
        method: payMethod,
      }),
    onSuccess: () => {
      toast.success('Payment recorded successfully');
      setPayBill(null);
      qc.invalidateQueries({ queryKey: ['bills'] });
      qc.invalidateQueries({ queryKey: ['outstanding'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.del(`/bills/${id}`),
    onSuccess: () => {
      toast.success('Bill deleted');
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ['bills'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Monthly Bills"
        description="Generate monthly customer statements and record full or partial payments"
        actions={
          canGenerate && (
            <Button onClick={() => setGenOpen(true)}>
              <FilePlus2 className="h-4 w-4" /> Generate Monthly Bills
            </Button>
          )
        }
      />

      <div className="flex flex-wrap gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Search customer..." />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-36">
          <option value="">All Status</option>
          <option value="UNPAID">Unpaid</option>
          <option value="PARTIAL">Partial</option>
          <option value="PAID">Paid</option>
        </Select>
        <Input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="w-44"
        />
      </div>

      <Card>
        {isLoading ? (
          <TableSkeleton rows={6} cols={7} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Bill #</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Month</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(data?.data ?? []).map((b) => (
                  <tr key={b.bill_id} className="border-b last:border-0 hover:bg-muted/20">
                    <td className="px-4 py-3 font-mono text-xs">#{b.bill_id}</td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/customers/${b.customer_id}`}
                        className="font-medium text-primary hover:underline"
                      >
                        {b.customer_name}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{formatMonth(b.bill_month)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatPKR(b.total_amount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-600">
                      {formatPKR(b.paid_amount)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {formatPKR(b.balance)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={b.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Link to={`/bills/${b.bill_id}`}>
                          <Button variant="ghost" size="icon" title="View printable bill">
                            <Eye className="h-4 w-4" />
                          </Button>
                        </Link>
                        {Number(b.balance) > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setPayBill(b);
                              setPayAmount(String(b.balance));
                            }}
                          >
                            <CreditCard className="h-3.5 w-3.5" /> Pay
                          </Button>
                        )}
                        {canGenerate && Number(b.paid_amount) === 0 && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-red-500"
                            title="Delete unpaid bill"
                            onClick={() => setDeleteTarget(b)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && (
          <Pagination
            page={data.pagination.page}
            totalPages={data.pagination.totalPages}
            total={data.pagination.total}
            onPageChange={setPage}
          />
        )}
      </Card>

      {/* Generate Monthly Bills Modal */}
      <Modal
        open={genOpen}
        onClose={() => setGenOpen(false)}
        title="Generate Monthly Bills"
        description="Combines delivered subscription items, additional purchases (minus discounts), and plan delivery charges. Existing bills are never duplicated."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            generateMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label htmlFor="gen-month">Select Month</Label>
            <Input
              id="gen-month"
              type="month"
              required
              value={genMonth}
              onChange={(e) => setGenMonth(e.target.value)}
              className="mt-1"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setGenOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={generateMutation.isPending}>
              {generateMutation.isPending ? 'Generating...' : 'Generate Bills'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payBill)}
        onClose={() => setPayBill(null)}
        title={`Record Payment — ${payBill?.customer_name ?? ''}`}
        description={payBill ? `Bill #${payBill.bill_id} (${formatMonth(payBill.bill_month)})` : ''}
      >
        {payBill && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              payMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-3 text-center text-xs">
              <div>
                <div className="text-muted-foreground">Total</div>
                <div className="font-bold tabular-nums">{formatPKR(payBill.total_amount)}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Paid</div>
                <div className="font-bold tabular-nums text-emerald-600">{formatPKR(payBill.paid_amount)}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Balance</div>
                <div className="font-bold tabular-nums text-red-600">{formatPKR(payBill.balance)}</div>
              </div>
            </div>
            <div>
              <Label htmlFor="pay-amount">Payment Amount (PKR)</Label>
              <Input
                id="pay-amount"
                type="number"
                step="0.01"
                min={0.01}
                max={payBill.balance}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="mt-1 tabular-nums"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Partial payments allowed. Max: {formatPKR(payBill.balance)}
              </p>
            </div>
            <div>
              <Label htmlFor="pay-method">Payment Method</Label>
              <Select
                id="pay-method"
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
              <Button variant="outline" onClick={() => setPayBill(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={payMutation.isPending}>
                {payMutation.isPending ? 'Recording...' : 'Record Payment'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.bill_id)}
        title="Delete Unpaid Bill"
        message={`Delete bill #${deleteTarget?.bill_id} for ${deleteTarget?.customer_name}? Only bills with zero payments can be deleted.`}
        confirmLabel="Delete Bill"
        destructive
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
