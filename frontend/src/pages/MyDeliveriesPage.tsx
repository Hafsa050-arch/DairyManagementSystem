import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bike, CheckCircle2, MapPin, Phone, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDate, formatQty, todayIso } from '@/lib/format';
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Label,
  Modal,
  PageHeader,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

interface MyDelivery {
  delivery_id: number;
  delivery_date: string;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  status: string;
  remarks: string | null;
  items: { product_name: string; quantity: number; unit: string }[];
}

export function MyDeliveriesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const today = todayIso();
  const [missedTarget, setMissedTarget] = useState<MyDelivery | null>(null);
  const [remarks, setRemarks] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['my-deliveries', today],
    queryFn: () => api.get<{ data: MyDelivery[] }>(`/deliveries/mine?date=${today}`),
  });

  const markMutation = useMutation({
    mutationFn: (payload: { id: number; status: 'DELIVERED' | 'MISSED'; remarks?: string }) =>
      api.patch(`/deliveries/${payload.id}`, { status: payload.status, remarks: payload.remarks }),
    onSuccess: (_, vars) => {
      toast.success(vars.status === 'DELIVERED' ? 'Marked as DELIVERED' : 'Marked as MISSED');
      setMissedTarget(null);
      setRemarks('');
      qc.invalidateQueries({ queryKey: ['my-deliveries'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deliveries = data?.data ?? [];
  const pendingCount = deliveries.filter((d) => d.status === 'PENDING').length;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader
        title="My Deliveries"
        description={`${formatDate(today)} — ${pendingCount} pending of ${deliveries.length} assigned`}
      />

      {isLoading ? (
        <div className="text-sm text-muted-foreground">Loading your route...</div>
      ) : deliveries.length === 0 ? (
        <EmptyState
          title="No deliveries assigned for today"
          description="Enjoy your break or check back after the manager generates today's route."
          icon={<Bike className="h-6 w-6" />}
        />
      ) : (
        <div className="space-y-4">
          {deliveries.map((d) => (
            <Card key={d.delivery_id} className="overflow-hidden shadow-sm">
              <CardContent className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold leading-snug">{d.customer_name}</h2>
                    <div className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                      <MapPin className="h-4 w-4 shrink-0" />
                      <span>{d.customer_address}</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Phone className="h-3.5 w-3.5 shrink-0" />
                      <a href={`tel:${d.customer_phone}`} className="text-primary hover:underline">
                        {d.customer_phone}
                      </a>
                    </div>
                  </div>
                  <StatusBadge status={d.status} />
                </div>

                <div className="rounded-lg bg-muted/60 p-3">
                  <div className="mb-1 text-[11px] font-semibold uppercase text-muted-foreground">
                    Items to Deliver
                  </div>
                  <div className="space-y-1 text-sm font-medium">
                    {d.items.map((item, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>{item.product_name}</span>
                        <span className="tabular-nums font-bold">
                          {formatQty(item.quantity)} {item.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {d.remarks && (
                  <p className="text-xs italic text-muted-foreground">Note: {d.remarks}</p>
                )}

                {d.status === 'PENDING' && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <Button
                      size="lg"
                      className="h-12 text-base"
                      disabled={markMutation.isPending}
                      onClick={() =>
                        markMutation.mutate({ id: d.delivery_id, status: 'DELIVERED' })
                      }
                    >
                      <CheckCircle2 className="h-5 w-5" /> Delivered
                    </Button>
                    <Button
                      size="lg"
                      variant="destructive"
                      className="h-12 text-base"
                      disabled={markMutation.isPending}
                      onClick={() => {
                        setMissedTarget(d);
                        setRemarks('');
                      }}
                    >
                      <XCircle className="h-5 w-5" /> Missed
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(missedTarget)}
        onClose={() => setMissedTarget(null)}
        title={`Mark Missed — ${missedTarget?.customer_name ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!missedTarget) return;
            markMutation.mutate({
              id: missedTarget.delivery_id,
              status: 'MISSED',
              remarks: remarks || 'Customer unavailable',
            });
          }}
          className="space-y-4"
        >
          <div>
            <Label htmlFor="miss-remarks">Remarks / Reason</Label>
            <Input
              id="miss-remarks"
              placeholder="e.g. Gate locked, customer out of town"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="mt-1"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setMissedTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={markMutation.isPending}>
              Confirm Missed
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
