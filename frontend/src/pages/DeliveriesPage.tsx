import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Check, X } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDate, formatPKR, formatQty, todayIso } from '@/lib/format';
import {
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
  StatusBadge,
  TableSkeleton,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

interface Delivery {
  delivery_id: number;
  delivery_date: string;
  customer_name: string;
  customer_address: string;
  plan_name: string;
  status: string;
  delivery_user_id: number | null;
  rider_name: string | null;
  total_amount: number;
  remarks: string | null;
  items: { product_name: string; quantity: number; unit: string }[];
}

export function DeliveriesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [date, setDate] = useState(todayIso());
  const [status, setStatus] = useState('');
  const [rider, setRider] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['deliveries', date, status, rider],
    queryFn: () =>
      api.get<{ data: Delivery[] }>(
        `/deliveries?date=${date}&status=${status}&rider=${rider}`,
      ),
  });

  const { data: ridersData } = useQuery({
    queryKey: ['riders'],
    queryFn: () => api.get<{ data: { user_id: number; full_name: string }[] }>('/riders'),
  });
  const riders = ridersData?.data ?? [];

  const generateMutation = useMutation({
    mutationFn: () =>
      api.post<{ created: number; skipped: number }>('/deliveries/generate', { date }),
    onSuccess: (res) => {
      toast.success(`Generated ${res.created} delivery(s). Skipped ${res.skipped} duplicate(s).`);
      qc.invalidateQueries({ queryKey: ['deliveries'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: number; body: Record<string, unknown> }) =>
      api.patch(`/deliveries/${payload.id}`, payload.body),
    onSuccess: () => {
      toast.success('Delivery updated');
      qc.invalidateQueries({ queryKey: ['deliveries'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deliveries = data?.data ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Delivery Schedule"
        description="Generate daily deliveries from active subscriptions and assign riders"
        actions={
          <Button onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending}>
            <CalendarPlus className="h-4 w-4" />
            {generateMutation.isPending ? 'Generating...' : 'Generate Deliveries'}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="w-44"
        />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-36">
          <option value="">All Status</option>
          <option value="PENDING">Pending</option>
          <option value="DELIVERED">Delivered</option>
          <option value="MISSED">Missed</option>
        </Select>
        <Select value={rider} onChange={(e) => setRider(e.target.value)} className="w-48">
          <option value="">All Riders</option>
          {riders.map((r) => (
            <option key={r.user_id} value={r.user_id}>
              {r.full_name}
            </option>
          ))}
        </Select>
      </div>

      {isLoading ? (
        <Card>
          <TableSkeleton rows={6} cols={6} />
        </Card>
      ) : deliveries.length === 0 ? (
        <EmptyState
          title={`No deliveries scheduled for ${formatDate(date)}`}
          description="Click 'Generate Deliveries' to create deliveries for all active subscriptions."
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Rider</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {deliveries.map((d) => (
                  <tr key={d.delivery_id} className="border-b last:border-0">
                    <td className="px-4 py-3">
                      <div className="font-medium">{d.customer_name}</div>
                      <div className="text-xs text-muted-foreground">{d.customer_address}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {d.items.map((i, idx) => (
                        <div key={idx}>
                          {formatQty(i.quantity)} {i.unit} {i.product_name}
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3">
                      {d.status === 'PENDING' ? (
                        <Select
                          value={d.delivery_user_id ?? ''}
                          onChange={(e) =>
                            updateMutation.mutate({
                              id: d.delivery_id,
                              body: { delivery_user_id: Number(e.target.value) || null },
                            })
                          }
                          className="h-8 w-44 text-xs"
                        >
                          <option value="">Unassigned</option>
                          {riders.map((r) => (
                            <option key={r.user_id} value={r.user_id}>
                              {r.full_name}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <span className="text-xs">{d.rider_name ?? '—'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {formatPKR(d.total_amount)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={d.status} />
                      {d.remarks && (
                        <div className="mt-1 text-[11px] text-muted-foreground">{d.remarks}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {d.status === 'PENDING' && (
                        <div className="inline-flex gap-1">
                          <Button
                            size="sm"
                            onClick={() =>
                              updateMutation.mutate({
                                id: d.delivery_id,
                                body: { status: 'DELIVERED' },
                              })
                            }
                          >
                            <Check className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() =>
                              updateMutation.mutate({
                                id: d.delivery_id,
                                body: { status: 'MISSED', remarks: 'Marked missed by manager' },
                              })
                            }
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
