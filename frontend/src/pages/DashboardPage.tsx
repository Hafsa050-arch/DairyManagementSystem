import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarCheck,
  DollarSign,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/lib/api';
import { formatPKR, formatQty } from '@/lib/format';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  PageHeader,
  Skeleton,
  StatusBadge,
} from '@/components/ui/Primitives';

interface DashboardResponse {
  kpis: {
    today_sales: number;
    month_sales: number;
    month_net_profit: number;
    total_outstanding: number;
    low_stock_count: number;
    pending_deliveries: number;
    active_subscriptions: number;
  };
  charts: {
    revenueVsProfit: { month: string; label: string; revenue: number; net_profit: number; expenses: number }[];
    salesByCategory: { name: string; value: number }[];
    dailySales: { date: string; label: string; sales: number }[];
    deliveryStatus7Days: { date: string; label: string; delivered: number; missed: number; pending: number }[];
    stockVsReorder: { product_name: string; stock_qty: number; reorder_level: number }[];
    topOutstanding: { customer_id: number; full_name: string; outstanding: number }[];
    expensesByCategory: { name: string; value: number }[];
  };
  lowStockAlerts: {
    product_id: number;
    product_name: string;
    stock_qty: number;
    reorder_level: number;
    unit: string;
    status: string;
  }[];
}

const PIE_COLORS = ['#15803d', '#0ea5e9', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6'];

export function DashboardPage() {
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<DashboardResponse>('/dashboard'),
    refetchInterval: 60_000, // Auto-refresh every 60 seconds
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  const { kpis, charts, lowStockAlerts } = data;

  const kpiCards = [
    { label: "Today's Sales", value: formatPKR(kpis.today_sales), icon: ShoppingCart, color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60' },
    { label: 'Month Sales', value: formatPKR(kpis.month_sales), icon: DollarSign, color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/60' },
    {
      label: 'Month Net Profit',
      value: formatPKR(kpis.month_net_profit),
      icon: TrendingUp,
      color: kpis.month_net_profit >= 0 ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60' : 'text-red-600 bg-red-50 dark:bg-red-950/60',
    },
    { label: 'Total Outstanding', value: formatPKR(kpis.total_outstanding), icon: Wallet, color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/60' },
    { label: 'Low Stock Items', value: String(kpis.low_stock_count), icon: AlertTriangle, color: kpis.low_stock_count > 0 ? 'text-red-600 bg-red-50 dark:bg-red-950/60' : 'text-emerald-600 bg-emerald-50' },
    { label: 'Pending Deliveries', value: String(kpis.pending_deliveries), icon: Truck, color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60' },
    { label: 'Active Subscriptions', value: String(kpis.active_subscriptions), icon: CalendarCheck, color: 'text-teal-600 bg-teal-50 dark:bg-teal-950/60' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Live shop performance overview (auto-refreshes every 60 seconds)"
        actions={
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((k) => {
          const Icon = k.icon;
          return (
            <Card key={k.label} className="transition-shadow hover:shadow-md">
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">{k.label}</p>
                  <p className="mt-1.5 text-xl font-bold tabular-nums tracking-tight">{k.value}</p>
                </div>
                <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${k.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Row 1: Revenue vs Net Profit & Sales by Category */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Revenue vs Net Profit (Last 6 Months)</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.revenueVsProfit}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(val: number) => formatPKR(val)} />
                <Legend />
                <Bar dataKey="revenue" name="Revenue" fill="#15803d" radius={[4, 4, 0, 0]} />
                <Bar dataKey="net_profit" name="Net Profit" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sales by Category (90 Days)</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={charts.salesByCategory}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={3}
                >
                  {charts.salesByCategory.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: number) => formatPKR(val)} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Daily Sales 14d & Delivery Status 7d */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Daily Sales (Last 14 Days)</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.dailySales}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(val: number) => formatPKR(val)} />
                <Area
                  type="monotone"
                  dataKey="sales"
                  name="Sales"
                  stroke="#15803d"
                  fill="#15803d"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Delivery Status (Last 7 Days)</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.deliveryStatus7Days}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="delivered" name="Delivered" stackId="a" fill="#16a34a" />
                <Bar dataKey="pending" name="Pending" stackId="a" fill="#f59e0b" />
                <Bar dataKey="missed" name="Missed" stackId="a" fill="#dc2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Row 3: Stock vs Reorder & Top 10 Outstanding */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Stock vs Reorder Level</CardTitle>
          </CardHeader>
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.stockVsReorder} layout="vertical" margin={{ left: 30 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="product_name" width={120} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="stock_qty" name="Current Stock" fill="#15803d" radius={[0, 4, 4, 0]} />
                <Bar dataKey="reorder_level" name="Reorder Level" fill="#f59e0b" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top 10 Outstanding Customers</CardTitle>
          </CardHeader>
          <CardContent className="h-80">
            {charts.topOutstanding.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                No outstanding balances right now.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.topOutstanding} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="full_name" width={125} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: number) => formatPKR(val)} />
                  <Bar dataKey="outstanding" name="Outstanding" fill="#dc2626" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 4: Expenses by Category & Open Low-Stock Alerts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Expenses by Category (90 Days)</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={charts.expensesByCategory}
                  dataKey="value"
                  nameKey="name"
                  outerRadius={90}
                  label={({ name }) => name}
                >
                  {charts.expensesByCategory.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: number) => formatPKR(val)} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Open Low-Stock Alerts ({lowStockAlerts.length})
            </CardTitle>
            <Link to="/low-stock" className="text-xs font-medium text-primary hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {lowStockAlerts.length === 0 ? (
              <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
                All products are well stocked above reorder levels.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2">Product</th>
                      <th className="py-2 text-right">Stock</th>
                      <th className="py-2 text-right">Reorder</th>
                      <th className="py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lowStockAlerts.map((item) => (
                      <tr key={item.product_id} className="border-b last:border-0">
                        <td className="py-2.5 font-medium">{item.product_name}</td>
                        <td className="py-2.5 text-right tabular-nums">
                          {formatQty(item.stock_qty)} {item.unit}
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                          {formatQty(item.reorder_level)}
                        </td>
                        <td className="py-2.5 text-right">
                          <StatusBadge status={item.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
