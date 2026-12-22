import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SlidersHorizontal, AlertTriangle } from 'lucide-react';
import { api, Paginated } from '@/lib/api';
import { formatDate, formatPKR, formatQty } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import {
  Badge,
  Button,
  Card,
  CardContent,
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

interface InvItem {
  product_id: number;
  product_name: string;
  category_name: string;
  unit: string;
  cost_price: number;
  reorder_level: number;
  stock_qty: number;
  stock_value: number;
  status: string;
}

interface InvResponse extends Paginated<InvItem> {
  summary: {
    total_products: number;
    out_count: number;
    low_count: number;
    ok_count: number;
    total_stock_value: number;
  };
}

export function InventoryPage() {
  const { hasRole } = useAuth();
  const canAdjust = hasRole('ADMIN', 'MANAGER');
  const qc = useQueryClient();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [adjustTarget, setAdjustTarget] = useState<InvItem | null>(null);
  const [qtyChange, setQtyChange] = useState('');
  const [reason, setReason] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['inventory', page, search, status],
    queryFn: () =>
      api.get<InvResponse>(
        `/inventory?page=${page}&limit=20&search=${encodeURIComponent(search)}&status=${status}`,
      ),
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      api.post('/inventory/adjust', {
        product_id: adjustTarget!.product_id,
        qty_change: Number(qtyChange),
        reason,
      }),
    onSuccess: () => {
      toast.success('Stock adjusted and logged to ledger');
      setAdjustTarget(null);
      setQtyChange('');
      setReason('');
      qc.invalidateQueries({ queryKey: ['inventory'] });
      qc.invalidateQueries({ queryKey: ['low-stock'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const summary = data?.summary;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inventory Status"
        description="Real-time stock quantities, valuation, and manual adjustments"
      />

      {summary && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Total Stock Value</div><div className="mt-1 text-xl font-bold tabular-nums">{formatPKR(summary.total_stock_value)}</div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">OK Items</div><div className="mt-1 text-xl font-bold tabular-nums text-emerald-600">{summary.ok_count}</div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Low Stock</div><div className="mt-1 text-xl font-bold tabular-nums text-amber-600">{summary.low_count}</div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Out of Stock</div><div className="mt-1 text-xl font-bold tabular-nums text-red-600">{summary.out_count}</div></CardContent></Card>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Search product..." />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-36">
          <option value="">All Status</option>
          <option value="OK">OK</option>
          <option value="LOW">LOW</option>
          <option value="OUT">OUT</option>
        </Select>
      </div>

      <Card>
        {isLoading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Stock Qty</th>
                  <th className="px-4 py-3 text-right">Reorder Level</th>
                  <th className="px-4 py-3 text-right">Cost Price</th>
                  <th className="px-4 py-3 text-right">Stock Value</th>
                  <th className="px-4 py-3">Status</th>
                  {canAdjust && <th className="px-4 py-3 text-right">Adjust</th>}
                </tr>
              </thead>
              <tbody>
                {(data?.data ?? []).map((item) => (
                  <tr key={item.product_id} className="border-b last:border-0">
                    <td className="px-4 py-3 font-medium">{item.product_name}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{item.category_name}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {formatQty(item.stock_qty)} {item.unit}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                      {formatQty(item.reorder_level)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatPKR(item.cost_price)}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {formatPKR(item.stock_value)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.status} />
                    </td>
                    {canAdjust && (
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setAdjustTarget(item);
                            setQtyChange('');
                            setReason('');
                          }}
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" /> Adjust
                        </Button>
                      </td>
                    )}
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

      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={`Adjust Stock — ${adjustTarget?.product_name ?? ''}`}
        description={`Current stock: ${formatQty(adjustTarget?.stock_qty)} ${adjustTarget?.unit ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            adjustMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Quantity Change (use negative for spoilage/damage)</Label>
            <Input
              type="number"
              step="any"
              required
              placeholder="e.g. -2 or +10"
              value={qtyChange}
              onChange={(e) => setQtyChange(e.target.value)}
              className="mt-1 tabular-nums"
            />
          </div>
          <div>
            <Label>Reason (required) *</Label>
            <Input
              required
              minLength={3}
              placeholder="e.g. Spoiled batch, physical count correction"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAdjustTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={adjustMutation.isPending}>
              Apply Adjustment
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function LowStockPage() {
  const { data } = useQuery({
    queryKey: ['low-stock'],
    queryFn: () =>
      api.get<{
        data: {
          product_id: number;
          product_name: string;
          category_name: string;
          unit: string;
          stock_qty: number;
          reorder_level: number;
          deficit: number;
          status: string;
        }[];
      }>('/inventory/low-stock'),
  });
  const items = data?.data ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Low Stock Alerts"
        description="Products at or below their reorder level requiring restock"
      />
      <Card>
        {items.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            Great news! No low-stock alerts right now.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Current Stock</th>
                  <th className="px-4 py-3 text-right">Reorder Level</th>
                  <th className="px-4 py-3 text-right">Shortage</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.product_id} className="border-b last:border-0">
                    <td className="px-4 py-3 font-medium">
                      <span className="inline-flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-500" />
                        {i.product_name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{i.category_name}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums text-red-600">
                      {formatQty(i.stock_qty)} {i.unit}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatQty(i.reorder_level)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatQty(Math.max(0, i.deficit))} {i.unit}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={i.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function StockLedgerPage() {
  const [page, setPage] = useState(1);
  const [movementType, setMovementType] = useState('');
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['stock-ledger', page, movementType, search],
    queryFn: () =>
      api.get<
        Paginated<{
          movement_id: number;
          product_name: string;
          unit: string;
          movement_type: string;
          qty_change: number;
          stock_before: number;
          stock_after: number;
          reason: string | null;
          created_by_name: string | null;
          created_at: string;
        }>
      >(
        `/inventory/movements?page=${page}&limit=20&movement_type=${movementType}&search=${encodeURIComponent(search)}`,
      ),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stock Movement Ledger"
        description="Complete audit trail of purchases, sales, deliveries, and manual adjustments"
      />
      <div className="flex flex-wrap gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Search product or reason..." />
        <Select value={movementType} onChange={(e) => setMovementType(e.target.value)} className="w-40">
          <option value="">All Types</option>
          <option value="PURCHASE">Purchase</option>
          <option value="SALE">Sale</option>
          <option value="DELIVERY">Delivery</option>
          <option value="ADJUSTMENT">Adjustment</option>
        </Select>
      </div>
      <Card>
        {isLoading ? (
          <TableSkeleton rows={8} cols={6} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Change</th>
                  <th className="px-4 py-3 text-right">Before → After</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">By</th>
                </tr>
              </thead>
              <tbody>
                {(data?.data ?? []).map((m) => (
                  <tr key={m.movement_id} className="border-b last:border-0">
                    <td className="px-4 py-2.5 text-xs">{formatDate(m.created_at)}</td>
                    <td className="px-4 py-2.5 font-medium">{m.product_name}</td>
                    <td className="px-4 py-2.5">
                      <Badge
                        variant={
                          m.movement_type === 'PURCHASE'
                            ? 'green'
                            : m.movement_type === 'ADJUSTMENT'
                              ? 'amber'
                              : 'blue'
                        }
                      >
                        {m.movement_type}
                      </Badge>
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-bold tabular-nums ${
                        Number(m.qty_change) > 0 ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {Number(m.qty_change) > 0 ? '+' : ''}
                      {formatQty(m.qty_change)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-xs text-muted-foreground">
                      {formatQty(m.stock_before)} → {formatQty(m.stock_after)}
                    </td>
                    <td className="px-4 py-2.5 text-xs">{m.reason ?? '—'}</td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{m.created_by_name ?? '—'}</td>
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
    </div>
  );
}
