import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Eye, LayoutGrid, List, Pencil, Plus, Users } from 'lucide-react';
import { api, Paginated } from '@/lib/api';
import { formatPKR } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import {
  Button,
  Card,
  CardContent,
  EmptyState,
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

interface Customer {
  customer_id: number;
  full_name: string;
  phone: string;
  address: string;
  customer_type: 'MONTHLY' | 'REGULAR';
  status: 'ACTIVE' | 'SUSPENDED' | 'CLOSED';
  outstanding_balance: number;
  active_plan_name: string | null;
}

export function CustomersPage() {
  const { hasRole } = useAuth();
  const canEdit = hasRole('ADMIN', 'MANAGER');
  const qc = useQueryClient();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'table' | 'cards'>('table');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    address: '',
    customer_type: 'MONTHLY' as 'MONTHLY' | 'REGULAR',
    status: 'ACTIVE' as 'ACTIVE' | 'SUSPENDED' | 'CLOSED',
  });

  const { data, isLoading } = useQuery({
    queryKey: ['customers', page, search, statusFilter],
    queryFn: () =>
      api.get<Paginated<Customer>>(
        `/customers?page=${page}&limit=12&search=${encodeURIComponent(search)}&status=${statusFilter}`,
      ),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      editing
        ? api.patch(`/customers/${editing.customer_id}`, form)
        : api.post('/customers', form),
    onSuccess: () => {
      toast.success(editing ? 'Customer updated' : 'Customer created');
      setModalOpen(false);
      qc.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ full_name: '', phone: '', address: '', customer_type: 'MONTHLY', status: 'ACTIVE' });
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      full_name: c.full_name,
      phone: c.phone,
      address: c.address,
      customer_type: c.customer_type,
      status: c.status,
    });
    setModalOpen(true);
  };

  const customers = data?.data ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Customers"
        description="Manage monthly subscription and regular customers"
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New Customer
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search name, phone, address..."
          />
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-36"
          >
            <option value="">All Status</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="CLOSED">Closed</option>
          </Select>
        </div>
        <div className="flex items-center gap-1 rounded-md border bg-card p-0.5">
          <Button
            variant={view === 'table' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setView('table')}
          >
            <List className="h-4 w-4" />
          </Button>
          <Button
            variant={view === 'cards' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setView('cards')}
          >
            <LayoutGrid className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {isLoading ? (
        <Card>
          <TableSkeleton rows={6} cols={6} />
        </Card>
      ) : customers.length === 0 ? (
        <EmptyState
          title="No customers found"
          description="Try adjusting your search or create a new customer."
          icon={<Users className="h-6 w-6" />}
          action={
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add Customer
            </Button>
          }
        />
      ) : view === 'table' ? (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Active Plan</th>
                  <th className="px-4 py-3 text-right">Outstanding</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.customer_id} className="border-b last:border-0 hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <Link
                        to={`/customers/${c.customer_id}`}
                        className="font-semibold text-primary hover:underline"
                      >
                        {c.full_name}
                      </Link>
                      <div className="max-w-xs truncate text-xs text-muted-foreground">{c.address}</div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{c.phone}</td>
                    <td className="px-4 py-3 text-xs">{c.customer_type}</td>
                    <td className="px-4 py-3 text-xs">{c.active_plan_name ?? '—'}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      <span className={Number(c.outstanding_balance) > 0 ? 'text-red-600 dark:text-red-400' : ''}>
                        {formatPKR(c.outstanding_balance)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Link to={`/customers/${c.customer_id}`}>
                          <Button variant="ghost" size="icon" title="Customer 360">
                            <Eye className="h-4 w-4" />
                          </Button>
                        </Link>
                        {canEdit && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Edit customer"
                            onClick={() => openEdit(c)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data && (
            <Pagination
              page={data.pagination.page}
              totalPages={data.pagination.totalPages}
              total={data.pagination.total}
              onPageChange={setPage}
            />
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {customers.map((c) => (
            <Card key={c.customer_id} className="hover:shadow-md">
              <CardContent className="space-y-3 p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <Link
                      to={`/customers/${c.customer_id}`}
                      className="text-base font-semibold text-primary hover:underline"
                    >
                      {c.full_name}
                    </Link>
                    <p className="text-xs text-muted-foreground">{c.phone}</p>
                  </div>
                  <StatusBadge status={c.status} />
                </div>
                <p className="text-xs text-muted-foreground">{c.address}</p>
                <div className="flex items-center justify-between border-t pt-3 text-xs">
                  <span>Plan: <strong>{c.active_plan_name ?? 'None'}</strong></span>
                  <span className="font-semibold tabular-nums text-red-600 dark:text-red-400">
                    {formatPKR(c.outstanding_balance)}
                  </span>
                </div>
                <div className="flex justify-end gap-2">
                  <Link to={`/customers/${c.customer_id}`}>
                    <Button size="sm" variant="outline">
                      View 360°
                    </Button>
                  </Link>
                  {canEdit && (
                    <Button size="sm" variant="secondary" onClick={() => openEdit(c)}>
                      Edit
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Customer' : 'New Customer'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label htmlFor="cust-name">Full Name *</Label>
            <Input
              id="cust-name"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="mt-1"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="cust-phone">Phone *</Label>
              <Input
                id="cust-phone"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="cust-type">Customer Type</Label>
              <Select
                id="cust-type"
                value={form.customer_type}
                onChange={(e) =>
                  setForm({ ...form, customer_type: e.target.value as 'MONTHLY' | 'REGULAR' })
                }
                className="mt-1"
              >
                <option value="MONTHLY">Monthly</option>
                <option value="REGULAR">Regular</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="cust-address">Address *</Label>
            <Input
              id="cust-address"
              required
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="mt-1"
            />
          </div>
          {editing && (
            <div>
              <Label htmlFor="cust-status">Status</Label>
              <Select
                id="cust-status"
                value={form.status}
                onChange={(e) =>
                  setForm({
                    ...form,
                    status: e.target.value as 'ACTIVE' | 'SUSPENDED' | 'CLOSED',
                  })
                }
                className="mt-1"
              >
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="CLOSED">Closed</option>
              </Select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Customer'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
