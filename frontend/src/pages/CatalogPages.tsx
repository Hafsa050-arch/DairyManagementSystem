import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LayoutGrid, List, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, Paginated } from '@/lib/api';
import { formatDate, formatPKR, formatQty } from '@/lib/format';
import {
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

interface Category {
  category_id: number;
  category_name: string;
  product_count: number;
}

interface Product {
  product_id: number;
  category_id: number;
  category_name: string;
  product_name: string;
  unit: 'LITRE' | 'KG' | 'PIECE' | 'PACK';
  selling_price: number;
  cost_price: number;
  reorder_level: number;
  stock_qty: number;
  is_active: boolean;
  stock_status: string;
}

export function ProductsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [view, setView] = useState<'table' | 'cards'>('table');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState({
    category_id: '',
    product_name: '',
    unit: 'LITRE' as 'LITRE' | 'KG' | 'PIECE' | 'PACK',
    selling_price: '',
    cost_price: '',
    reorder_level: '10',
    is_active: true,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['products', page, search],
    queryFn: () =>
      api.get<Paginated<Product>>(
        `/products?page=${page}&limit=20&search=${encodeURIComponent(search)}`,
      ),
  });
  const { data: catData } = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.get<{ data: Category[] }>('/categories'),
  });
  const categories = catData?.data ?? [];

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        category_id: Number(form.category_id),
        product_name: form.product_name,
        unit: form.unit,
        selling_price: Number(form.selling_price),
        cost_price: Number(form.cost_price),
        reorder_level: Number(form.reorder_level),
        ...(editing ? { is_active: form.is_active } : {}),
      };
      return editing
        ? api.patch(`/products/${editing.product_id}`, payload)
        : api.post('/products', payload);
    },
    onSuccess: () => {
      toast.success(
        editing
          ? 'Product updated (price changes are recorded automatically in Price History)'
          : 'Product created',
      );
      setModalOpen(false);
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['price-history'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      category_id: categories[0] ? String(categories[0].category_id) : '',
      product_name: '',
      unit: 'LITRE',
      selling_price: '',
      cost_price: '',
      reorder_level: '10',
      is_active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      category_id: String(p.category_id),
      product_name: p.product_name,
      unit: p.unit,
      selling_price: String(p.selling_price),
      cost_price: String(p.cost_price),
      reorder_level: String(p.reorder_level),
      is_active: Boolean(p.is_active),
    });
    setModalOpen(true);
  };

  const products = data?.data ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Products"
        description="Manage catalog items, pricing (with automatic price history), and active status"
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New Product
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Search product or category..." />
        <div className="flex items-center gap-1 rounded-md border bg-card p-0.5">
          <Button variant={view === 'table' ? 'secondary' : 'ghost'} size="sm" onClick={() => setView('table')}>
            <List className="h-4 w-4" />
          </Button>
          <Button variant={view === 'cards' ? 'secondary' : 'ghost'} size="sm" onClick={() => setView('cards')}>
            <LayoutGrid className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {isLoading ? (
        <Card><TableSkeleton rows={6} cols={6} /></Card>
      ) : view === 'table' ? (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Unit</th>
                  <th className="px-4 py-3 text-right">Selling Price</th>
                  <th className="px-4 py-3 text-right">Cost Price</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Edit</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.product_id} className="border-b last:border-0">
                    <td className="px-4 py-3 font-medium">
                      {p.product_name}
                      {!p.is_active && <span className="ml-2 text-xs text-red-500">(Inactive)</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{p.category_name}</td>
                    <td className="px-4 py-3 text-xs">{p.unit}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-primary">{formatPKR(p.selling_price)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{formatPKR(p.cost_price)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatQty(p.stock_qty)}</td>
                    <td className="px-4 py-3"><StatusBadge status={p.stock_status} /></td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(p)} aria-label={`Edit ${p.product_name}`}>
                        <Pencil className="h-4 w-4" />
                      </Button>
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
          {products.map((p) => (
            <Card key={p.product_id}>
              <CardContent className="space-y-3 p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-semibold">{p.product_name}</div>
                    <div className="text-xs text-muted-foreground">{p.category_name} • {p.unit}</div>
                  </div>
                  <StatusBadge status={p.stock_status} />
                </div>
                <div className="flex justify-between text-sm">
                  <span className="font-bold tabular-nums text-primary">{formatPKR(p.selling_price)}</span>
                  <span className="tabular-nums text-muted-foreground">Stock: {formatQty(p.stock_qty)}</span>
                </div>
                <div className="flex justify-end">
                  <Button size="sm" variant="outline" onClick={() => openEdit(p)}>Edit</Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Product' : 'New Product'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label htmlFor="prod-name">Product Name *</Label>
            <Input id="prod-name" required value={form.product_name} onChange={(e) => setForm({ ...form, product_name: e.target.value })} className="mt-1" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="prod-cat">Category *</Label>
              <Select id="prod-cat" required value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="mt-1">
                {categories.map((c) => (
                  <option key={c.category_id} value={c.category_id}>{c.category_name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="prod-unit">Unit *</Label>
              <Select id="prod-unit" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value as 'LITRE' | 'KG' | 'PIECE' | 'PACK' })} className="mt-1">
                <option value="LITRE">LITRE</option>
                <option value="KG">KG</option>
                <option value="PIECE">PIECE</option>
                <option value="PACK">PACK</option>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label htmlFor="prod-sell">Selling Price *</Label>
              <Input id="prod-sell" type="number" step="0.01" min={0.01} required value={form.selling_price} onChange={(e) => setForm({ ...form, selling_price: e.target.value })} className="mt-1 tabular-nums" />
            </div>
            <div>
              <Label htmlFor="prod-cost">Cost Price *</Label>
              <Input id="prod-cost" type="number" step="0.01" min={0.01} required value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: e.target.value })} className="mt-1 tabular-nums" />
            </div>
            <div>
              <Label htmlFor="prod-reorder">Reorder Level</Label>
              <Input id="prod-reorder" type="number" step="any" min={0} required value={form.reorder_level} onChange={(e) => setForm({ ...form, reorder_level: e.target.value })} className="mt-1 tabular-nums" />
            </div>
          </div>
          {editing && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              />
              Product is active (available for sales & plans)
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saveMutation.isPending}>Save Product</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function CategoriesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const { data } = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.get<{ data: Category[] }>('/categories'),
  });

  const addMutation = useMutation({
    mutationFn: () => api.post('/categories', { category_name: name }),
    onSuccess: () => {
      toast.success('Category added');
      setName('');
      qc.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const delMutation = useMutation({
    mutationFn: (id: number) => api.del(`/categories/${id}`),
    onSuccess: () => {
      toast.success('Category deleted');
      qc.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-4">
      <PageHeader title="Categories" description="Product categories (Milk, Yogurt, Butter, Desi Ghee)" />
      <Card>
        <CardContent className="pt-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addMutation.mutate();
            }}
            className="flex max-w-md gap-2"
          >
            <Input required placeholder="New category name" value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" disabled={addMutation.isPending}>
              <Plus className="h-4 w-4" /> Add
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3 text-right">Products</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(data?.data ?? []).map((c) => (
              <tr key={c.category_id} className="border-b last:border-0">
                <td className="px-4 py-3 font-medium">{c.category_name}</td>
                <td className="px-4 py-3 text-right tabular-nums">{c.product_count}</td>
                <td className="px-4 py-3 text-right">
                  <Button variant="ghost" size="icon" className="text-red-500" onClick={() => delMutation.mutate(c.category_id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export function PriceHistoryPage() {
  const { data } = useQuery({
    queryKey: ['price-history'],
    queryFn: () =>
      api.get<{
        data: {
          history_id: number;
          product_name: string;
          category_name: string;
          old_price: number;
          new_price: number;
          changed_on: string;
          changed_by_name: string | null;
        }[];
      }>('/products/price-history'),
  });

  return (
    <div className="space-y-4">
      <PageHeader title="Price History" description="Automatic audit log of every selling price update" />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">Old Price</th>
                <th className="px-4 py-3 text-right">New Price</th>
                <th className="px-4 py-3">Changed By</th>
              </tr>
            </thead>
            <tbody>
              {(data?.data ?? []).map((h) => (
                <tr key={h.history_id} className="border-b last:border-0">
                  <td className="px-4 py-3 text-xs">{formatDate(h.changed_on)}</td>
                  <td className="px-4 py-3 font-medium">{h.product_name}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{h.category_name}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{formatPKR(h.old_price)}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-primary">{formatPKR(h.new_price)}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{h.changed_by_name ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function SuppliersPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<{ supplier_id: number; supplier_name: string; phone: string; city: string | null } | null>(null);
  const [form, setForm] = useState({ supplier_name: '', phone: '', city: '' });

  const { data } = useQuery({
    queryKey: ['suppliers', search],
    queryFn: () =>
      api.get<
        Paginated<{
          supplier_id: number;
          supplier_name: string;
          phone: string;
          city: string | null;
          purchase_count: number;
          total_purchased: number;
          total_paid: number;
          payable_balance: number;
        }>
      >(`/suppliers?limit=50&search=${encodeURIComponent(search)}`),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      editing
        ? api.patch(`/suppliers/${editing.supplier_id}`, form)
        : api.post('/suppliers', form),
    onSuccess: () => {
      toast.success(editing ? 'Supplier updated' : 'Supplier added');
      setModalOpen(false);
      qc.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Suppliers"
        description="Manage dairy suppliers with purchase totals, paid amounts, and payable balances"
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setForm({ supplier_name: '', phone: '', city: '' });
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> New Supplier
          </Button>
        }
      />

      <SearchInput value={search} onChange={setSearch} placeholder="Search supplier, phone, city..." />

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">City</th>
                <th className="px-4 py-3 text-right">Purchases</th>
                <th className="px-4 py-3 text-right">Total Purchased</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Payable</th>
                <th className="px-4 py-3 text-right">Edit</th>
              </tr>
            </thead>
            <tbody>
              {(data?.data ?? []).map((s) => (
                <tr key={s.supplier_id} className="border-b last:border-0">
                  <td className="px-4 py-3 font-medium">{s.supplier_name}</td>
                  <td className="px-4 py-3 tabular-nums">{s.phone}</td>
                  <td className="px-4 py-3 text-xs">{s.city ?? '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{s.purchase_count}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatPKR(s.total_purchased)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-emerald-600">{formatPKR(s.total_paid)}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-red-600">{formatPKR(s.payable_balance)}</td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setEditing(s);
                        setForm({ supplier_name: s.supplier_name, phone: s.phone, city: s.city ?? '' });
                        setModalOpen(true);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Supplier' : 'New Supplier'}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Supplier Name *</Label>
            <Input required value={form.supplier_name} onChange={(e) => setForm({ ...form, supplier_name: e.target.value })} className="mt-1" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Phone *</Label>
              <Input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>City</Label>
              <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="mt-1" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={saveMutation.isPending}>Save Supplier</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
