import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api, Paginated } from '@/lib/api';
import { formatPKR, formatQty } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

interface PlanItem {
  product_id: number;
  product_name?: string;
  unit?: string;
  daily_qty: number;
}

interface Plan {
  plan_id: number;
  plan_name: string;
  delivery_charge: number;
  active_subscribers: number;
  estimated_daily_value: number;
  items: PlanItem[];
}

interface Product {
  product_id: number;
  product_name: string;
  unit: string;
}

export function PlansPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [planName, setPlanName] = useState('');
  const [deliveryCharge, setDeliveryCharge] = useState('250');
  const [items, setItems] = useState<{ product_id: number; daily_qty: number }[]>([]);

  const { data: plansData } = useQuery({
    queryKey: ['plans'],
    queryFn: () => api.get<{ data: Plan[] }>('/plans'),
  });
  const { data: prodsData } = useQuery({
    queryKey: ['products-all'],
    queryFn: () => api.get<Paginated<Product>>('/products?active_only=true&limit=100'),
  });
  const products = prodsData?.data ?? [];

  const saveMutation = useMutation({
    mutationFn: () =>
      editing
        ? api.patch(`/plans/${editing.plan_id}`, {
            plan_name: planName,
            delivery_charge: Number(deliveryCharge),
            items,
          })
        : api.post('/plans', {
            plan_name: planName,
            delivery_charge: Number(deliveryCharge),
            items,
          }),
    onSuccess: () => {
      toast.success(editing ? 'Plan updated' : 'Plan created');
      setModalOpen(false);
      qc.invalidateQueries({ queryKey: ['plans'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const openCreate = () => {
    setEditing(null);
    setPlanName('');
    setDeliveryCharge('300');
    setItems(products[0] ? [{ product_id: products[0].product_id, daily_qty: 1 }] : []);
    setModalOpen(true);
  };

  const openEdit = (p: Plan) => {
    setEditing(p);
    setPlanName(p.plan_name);
    setDeliveryCharge(String(p.delivery_charge));
    setItems(p.items.map((i) => ({ product_id: i.product_id, daily_qty: Number(i.daily_qty) })));
    setModalOpen(true);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Subscription Plans"
        description="Define daily dairy bundles and monthly delivery charges"
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New Plan
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {(plansData?.data ?? []).map((pl) => (
          <Card key={pl.plan_id} className="flex flex-col">
            <CardHeader className="flex flex-row items-start justify-between">
              <div>
                <CardTitle>{pl.plan_name}</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  Delivery Charge: <strong className="tabular-nums">{formatPKR(pl.delivery_charge)}</strong>/month
                </p>
              </div>
              <Badge variant="green">{pl.active_subscribers} active</Badge>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col justify-between space-y-4">
              <div className="space-y-1.5">
                {pl.items.map((i, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-1.5 text-xs"
                  >
                    <span className="font-medium">{i.product_name}</span>
                    <span className="tabular-nums">
                      {formatQty(i.daily_qty)} {i.unit}/day
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between border-t pt-3">
                <div className="text-xs text-muted-foreground">
                  Est. daily: <strong className="tabular-nums text-foreground">{formatPKR(pl.estimated_daily_value)}</strong>
                </div>
                <Button size="sm" variant="outline" onClick={() => openEdit(pl)}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Plan' : 'New Subscription Plan'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Plan Name *</Label>
              <Input
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Monthly Delivery Charge (PKR)</Label>
              <Input
                type="number"
                min={0}
                required
                value={deliveryCharge}
                onChange={(e) => setDeliveryCharge(e.target.value)}
                className="mt-1 tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Daily Items *</Label>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    { product_id: products[0]?.product_id ?? 1, daily_qty: 1 },
                  ])
                }
              >
                <Plus className="h-3 w-3" /> Add Item
              </Button>
            </div>
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Select
                  value={item.product_id}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, product_id: Number(e.target.value) } : x)),
                    )
                  }
                  className="flex-1"
                >
                  {products.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.product_name} ({p.unit})
                    </option>
                  ))}
                </Select>
                <Input
                  type="number"
                  min={0.1}
                  step="any"
                  value={item.daily_qty}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, daily_qty: Number(e.target.value) } : x)),
                    )
                  }
                  className="w-24 tabular-nums"
                />
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-red-500"
                  disabled={items.length <= 1}
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              Save Plan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
