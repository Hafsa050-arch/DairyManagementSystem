import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api, Paginated } from '@/lib/api';
import { formatDate, formatPKR, todayIso } from '@/lib/format';
import {
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  Input,
  Label,
  Modal,
  PageHeader,
  Pagination,
  Select,
  TableSkeleton,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

interface Expense {
  expense_id: number;
  expense_date: string;
  category: string;
  amount: number;
  description: string | null;
}

interface ExpensesResponse extends Paginated<Expense> {
  totalAmount: number;
}

const EXPENSE_CATEGORIES = ['Shop Rent', 'Salaries', 'Electricity', 'Fuel', 'Packaging', 'Maintenance', 'Other'];

export function ExpensesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [form, setForm] = useState({
    expense_date: todayIso(),
    category: 'Electricity',
    amount: '',
    description: '',
  });

  const { data, isLoading } = useQuery({
    queryKey: ['expenses', page, category, from, to],
    queryFn: () =>
      api.get<ExpensesResponse>(
        `/expenses?page=${page}&limit=20&category=${encodeURIComponent(category)}&from=${from}&to=${to}`,
      ),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      editing
        ? api.patch(`/expenses/${editing.expense_id}`, { ...form, amount: Number(form.amount) })
        : api.post('/expenses', { ...form, amount: Number(form.amount) }),
    onSuccess: () => {
      toast.success(editing ? 'Expense updated' : 'Expense added');
      setModalOpen(false);
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const delMutation = useMutation({
    mutationFn: (id: number) => api.del(`/expenses/${id}`),
    onSuccess: () => {
      toast.success('Expense deleted');
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ['expenses'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Expenses"
        description="Track operating costs used in Profit & Loss calculations"
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setForm({ expense_date: todayIso(), category: 'Electricity', amount: '', description: '' });
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Expense
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-40">
            <option value="">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
        </div>
        <Card>
          <CardContent className="px-4 py-2 text-sm">
            Filtered Total: <strong className="tabular-nums text-red-600">{formatPKR(data?.totalAmount ?? 0)}</strong>
          </CardContent>
        </Card>
      </div>

      <Card>
        {isLoading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(data?.data ?? []).map((e) => (
                  <tr key={e.expense_id} className="border-b last:border-0">
                    <td className="px-4 py-3">{formatDate(e.expense_date)}</td>
                    <td className="px-4 py-3 font-medium">{e.category}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{e.description ?? '—'}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-red-600">{formatPKR(e.amount)}</td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setEditing(e);
                          setForm({
                            expense_date: String(e.expense_date).slice(0, 10),
                            category: e.category,
                            amount: String(e.amount),
                            description: e.description ?? '',
                          });
                          setModalOpen(true);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="text-red-500" onClick={() => setDeleteTarget(e)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Expense' : 'Add Expense'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Date *</Label>
              <Input type="date" required value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>Category *</Label>
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1">
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label>Amount (PKR) *</Label>
            <Input type="number" min={0.01} step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="mt-1 tabular-nums" />
          </div>
          <div>
            <Label>Description</Label>
            <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saveMutation.isPending}>Save Expense</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && delMutation.mutate(deleteTarget.expense_id)}
        title="Delete Expense"
        message={`Delete ${deleteTarget?.category} expense of ${formatPKR(deleteTarget?.amount)}?`}
        confirmLabel="Delete"
        destructive
      />
    </div>
  );
}
