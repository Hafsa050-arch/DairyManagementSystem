import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pause, Play, Plus, XCircle } from 'lucide-react';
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
  StatusBadge,
  TableSkeleton,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

interface Subscription {
  subscription_id: number;
  customer_id: number;
  customer_name: string;
  plan_name: string;
  delivery_charge: number;
  start_date: string;
  end_date: string | null;
  status: string;
}

export function SubscriptionsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ customer_id: '', plan_id: '', start_date: todayIso(), end_date: '' });

  const { data, isLoading } = useQuery({
    queryKey: ['subscriptions', page, search, status],
    queryFn: () =>
      api.get<Paginated<Subscription>>(
        `/subscriptions?page=${page}&limit=15&search=${encodeURIComponent(search)}&status=${status}`,
      ),
  });

  const { data: customers } = useQuery({
    queryKey: ['customers-for-sub'],
    queryFn: () => api.get<Paginated<{ customer_id: number; full_name: string; status: string }>>('/customers?status=ACTIVE&limit=100'),
  });
  const { data: plans } = useQuery({
    queryKey: ['plans-for-sub'],
    queryFn: () => api.get<{ data: { plan_id: number; plan_name: string }[] }>('/plans'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post('/subscriptions', {
        customer_id: Number(form.customer_id),
        plan_id: Number(form.plan_id),
        start_date: form.start_date,
        end_date: form.end_date || null,
      }),
    onSuccess: () => {
      toast.success('Subscription created');
      setModalOpen(false);
      qc.invalidateQueries({ queryKey: ['subscriptions'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action }: { id: number; action: 'pause' | 'resume' | 'cancel' }) =>
      api.post(`/subscriptions/${id}/${action}`),
    onSuccess: (_, vars) => {
      toast.success(`Subscription ${vars.action}d`);
      qc.invalidateQueries({ queryKey: ['subscriptions'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Subscriptions"
        description="Assign daily plans to ACTIVE customers (max 1 active subscription per customer)"
        actions={
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" /> Assign Plan
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Search customer or plan..." />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-40">
          <option value="">All Status</option>
          <option value="ACTIVE">Active</option>
          <option value="PAUSED">Paused</option>
          <option value="CANCELLED">Cancelled</option>
        </Select>
      </div>

      <Card>
        {isLoading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3 text-right">Delivery Fee</th>
                  <th className="px-4 py-3">Start Date</th>
                  <th className="px-4 py-3">End Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(data?.data ?? []).map((s) => (
                  <tr key={s.subscription_id} className="border-b last:border-0">
                    <td className="px-4 py-3 font-medium">{s.customer_name}</td>
                    <td className="px-4 py-3">{s.plan_name}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatPKR(s.delivery_charge)}</td>
                    <td className="px-4 py-3">{formatDate(s.start_date)}</td>
                    <td className="px-4 py-3">{formatDate(s.end_date)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        {s.status === 'ACTIVE' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => actionMutation.mutate({ id: s.subscription_id, action: 'pause' })}
                          >
                            <Pause className="h-3.5 w-3.5" /> Pause
                          </Button>
                        )}
                        {s.status === 'PAUSED' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => actionMutation.mutate({ id: s.subscription_id, action: 'resume' })}
                          >
                            <Play className="h-3.5 w-3.5" /> Resume
                          </Button>
                        )}
                        {s.status !== 'CANCELLED' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-600"
                            onClick={() => actionMutation.mutate({ id: s.subscription_id, action: 'cancel' })}
                          >
                            <XCircle className="h-3.5 w-3.5" /> Cancel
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Assign Subscription Plan">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Active Customer *</Label>
            <Select
              required
              value={form.customer_id}
              onChange={(e) => setForm({ ...form, customer_id: e.target.value })}
              className="mt-1"
            >
              <option value="">-- Choose customer --</option>
              {(customers?.data ?? []).map((c) => (
                <option key={c.customer_id} value={c.customer_id}>
                  {c.full_name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Plan *</Label>
            <Select
              required
              value={form.plan_id}
              onChange={(e) => setForm({ ...form, plan_id: e.target.value })}
              className="mt-1"
            >
              <option value="">-- Choose plan --</option>
              {(plans?.data ?? []).map((p) => (
                <option key={p.plan_id} value={p.plan_id}>
                  {p.plan_name}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Start Date *</Label>
              <Input
                type="date"
                required
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>End Date (optional)</Label>
              <Input
                type="date"
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                className="mt-1"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              Assign Plan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
