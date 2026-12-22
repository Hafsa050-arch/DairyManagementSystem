import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api, Paginated } from '@/lib/api';
import { formatDate, formatPKR, todayIso } from '@/lib/format';
import {
  Button,
  Card,
  Input,
  Label,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  TableSkeleton,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

interface PurchaseRow {
  purchase_id: number;
  supplier_name: string;
  purchase_date: string;
  invoice_no: string | null;
  total_amount: number;
  paid_amount: number;
  payable_amount: number;
  item_count: number;
}

export function PurchasesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayIso());
  const [invoiceNo, setInvoiceNo] = useState('');
  const [paidAmount, setPaidAmount] = useState('0');
  const [lines, setLines] = useState<{ product_id: number; quantity: number; unit_cost: number }[]>([]);

  const { data, isLoading } = useQuery({
    queryKey: ['purchases', page, search],
    queryFn: () =>
      api.get<Paginated<PurchaseRow>>(
        `/purchases?page=${page}&limit=15&search=${encodeURIComponent(search)}`,
      ),
  });
  const { data: suppliers } = useQuery({
    queryKey: ['suppliers-select'],
    queryFn: () => api.get<Paginated<{ supplier_id: number; supplier_name: string }>>('/suppliers?limit=100'),
  });
  const { data: products } = useQuery({
    queryKey: ['products-select'],
    queryFn: () =>
      api.get<Paginated<{ product_id: number; product_name: string; cost_price: number }>>('/products?limit=100'),
  });

  const prodList = products?.data ?? [];
  const runningTotal = lines.reduce((sum, l) => sum + l.quantity * l.unit_cost, 0);

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/purchases', {
        supplier_id: Number(supplierId),
        purchase_date: purchaseDate,
        invoice_no: invoiceNo || null,
        paid_amount: Number(paidAmount) || 0,
        items: lines,
      }),
    onSuccess: () => {
      toast.success('Purchase recorded — stock increased and cost price updated');
      setModalOpen(false);
      qc.invalidateQueries({ queryKey: ['purchases'] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const openModal = () => {
    setSupplierId(suppliers?.data[0] ? String(suppliers.data[0].supplier_id) : '');
    setInvoiceNo('');
    setPaidAmount('0');
    setPurchaseDate(todayIso());
    setLines(
      prodList[0]
        ? [{ product_id: prodList[0].product_id, quantity: 10, unit_cost: Number(prodList[0].cost_price) }]
        : [],
    );
    setModalOpen(true);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Purchases"
        description="Record supplier stock purchases (automatically increases stock & updates cost price)"
        actions={
          <Button onClick={openModal}>
            <Plus className="h-4 w-4" /> New Purchase
          </Button>
        }
      />

      <SearchInput value={search} onChange={setSearch} placeholder="Search supplier or invoice..." />

      <Card>
        {isLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3 text-right">Items</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Payable</th>
                </tr>
              </thead>
              <tbody>
                {(data?.data ?? []).map((p) => (
                  <tr key={p.purchase_id} className="border-b last:border-0">
                    <td className="px-4 py-3">{formatDate(p.purchase_date)}</td>
                    <td className="px-4 py-3 font-mono text-xs">{p.invoice_no ?? `#${p.purchase_id}`}</td>
                    <td className="px-4 py-3 font-medium">{p.supplier_name}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{p.item_count}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{formatPKR(p.total_amount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-600">{formatPKR(p.paid_amount)}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums text-red-600">{formatPKR(p.payable_amount)}</td>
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Supplier Purchase" maxWidth="max-w-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <Label>Supplier *</Label>
              <Select required value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="mt-1">
                <option value="">-- Choose supplier --</option>
                {(suppliers?.data ?? []).map((s) => (
                  <option key={s.supplier_id} value={s.supplier_id}>
                    {s.supplier_name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Purchase Date *</Label>
              <Input type="date" required value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label>Invoice No</Label>
              <Input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} placeholder="Optional" className="mt-1" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Purchase Lines *</Label>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    {
                      product_id: prodList[0]?.product_id ?? 1,
                      quantity: 1,
                      unit_cost: Number(prodList[0]?.cost_price ?? 100),
                    },
                  ])
                }
              >
                <Plus className="h-3 w-3" /> Add Line
              </Button>
            </div>
            {lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <Select
                  className="col-span-5"
                  value={line.product_id}
                  onChange={(e) => {
                    const pid = Number(e.target.value);
                    const p = prodList.find((x) => x.product_id === pid);
                    setLines((prev) =>
                      prev.map((x, i) =>
                        i === idx
                          ? { ...x, product_id: pid, unit_cost: p ? Number(p.cost_price) : x.unit_cost }
                          : x,
                      ),
                    );
                  }}
                >
                  {prodList.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.product_name}
                    </option>
                  ))}
                </Select>
                <Input
                  type="number"
                  step="any"
                  min={0.01}
                  placeholder="Qty"
                  className="col-span-3 tabular-nums"
                  value={line.quantity}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, quantity: Number(e.target.value) } : x)),
                    )
                  }
                />
                <Input
                  type="number"
                  step="0.01"
                  min={0.01}
                  placeholder="Unit Cost"
                  className="col-span-3 tabular-nums"
                  value={line.unit_cost}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, unit_cost: Number(e.target.value) } : x)),
                    )
                  }
                />
                <Button
                  size="icon"
                  variant="ghost"
                  className="col-span-1 text-red-500"
                  disabled={lines.length <= 1}
                  onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 items-end gap-3 border-t pt-3">
            <div>
              <Label>Paid Amount (PKR)</Label>
              <Input
                type="number"
                min={0}
                max={runningTotal}
                step="0.01"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
            <div className="text-right">
              <div className="text-xs text-muted-foreground">Running Total</div>
              <div className="text-xl font-bold tabular-nums text-primary">{formatPKR(runningTotal)}</div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Saving...' : 'Save Purchase'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
