import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, downloadCsv } from '@/lib/api';
import { currentMonthIso, formatPKR, todayIso } from '@/lib/format';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, PageHeader } from '@/components/ui/Primitives';

interface ReportDef {
  id: string;
  label: string;
  filter: 'none' | 'date' | 'range' | 'month';
}

const REPORTS: ReportDef[] = [
  { id: 'today-sales', label: "Today's Sales", filter: 'date' },
  { id: 'product-sales', label: 'Product Sales', filter: 'range' },
  { id: 'monthly-revenue', label: 'Monthly Revenue', filter: 'none' },
  { id: 'suppliers', label: 'Suppliers Report', filter: 'none' },
  { id: 'inventory', label: 'Inventory Report', filter: 'none' },
  { id: 'pending-payments', label: 'Pending Payments', filter: 'none' },
  { id: 'customer-purchases', label: 'Customer Purchases', filter: 'range' },
  { id: 'customer-performance', label: 'Customer Performance', filter: 'month' },
  { id: 'delivery-tracking', label: 'Delivery Tracking', filter: 'range' },
  { id: 'profit-loss', label: 'Profit & Loss', filter: 'range' },
];

export function ReportsPage() {
  const [active, setActive] = useState<string>('profit-loss');
  const [date, setDate] = useState(todayIso());
  const [from, setFrom] = useState(`${currentMonthIso()}-01`);
  const [to, setTo] = useState(todayIso());
  const [month, setMonth] = useState(currentMonthIso());

  const def = REPORTS.find((r) => r.id === active)!;
  const qs =
    def.filter === 'date'
      ? `?date=${date}`
      : def.filter === 'range'
        ? `?from=${from}&to=${to}`
        : def.filter === 'month'
          ? `?month=${month}`
          : '';

  const { data, isLoading } = useQuery({
    queryKey: ['report', active, qs],
    queryFn: () => api.get<Record<string, unknown>>(`/reports/${active}${qs}`),
  });

  const rows = ((data?.rows as Record<string, unknown>[] | undefined) ?? []);
  const columns = rows[0] ? Object.keys(rows[0]) : [];

  const isMoneyCol = (col: string) =>
    /(amount|revenue|sales|cost|profit|total|paid|payable|balance|discount|fees|value|spent|cogs|expenses|gross|net)/i.test(col) &&
    !/count|qty|orders|ratio/i.test(col);

  const handleCsv = () => {
    const sep = qs ? '&' : '?';
    downloadCsv(`/reports/${active}${qs}${sep}format=csv`, `${active}.csv`);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports Hub"
        description="10 live operational and financial reports with CSV export and print view"
        actions={
          <>
            <Button variant="outline" onClick={handleCsv}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Print
            </Button>
          </>
        }
      />

      {/* Report Tabs */}
      <div className="no-print flex flex-wrap gap-1.5 rounded-xl border bg-card p-2">
        {REPORTS.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setActive(r.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              active === r.id
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      {def.filter !== 'none' && (
        <div className="no-print flex flex-wrap items-center gap-2">
          {def.filter === 'date' && (
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" />
          )}
          {def.filter === 'month' && (
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44" />
          )}
          {def.filter === 'range' && (
            <>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-44" />
              <span className="text-xs text-muted-foreground">to</span>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-44" />
            </>
          )}
        </div>
      )}

      {/* Optional Chart for monthly-revenue & product-sales */}
      {active === 'monthly-revenue' && rows.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Monthly Revenue vs Net Profit</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="month" />
                <YAxis tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(val: number) => formatPKR(val)} />
                <Bar dataKey="total_revenue" name="Revenue" fill="#15803d" radius={[4, 4, 0, 0]} />
                <Bar dataKey="net_profit" name="Net Profit" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      <Card className="print-only-full">
        <CardHeader>
          <CardTitle>{def.label}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="py-8 text-center text-sm text-muted-foreground">Loading report...</div>
          ) : rows.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">No records for selected filters.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                    {columns.map((col) => (
                      <th key={col} className={`px-3 py-2.5 capitalize ${isMoneyCol(col) ? 'text-right' : ''}`}>
                        {col.replace(/_/g, ' ')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, idx) => (
                    <tr key={idx} className="border-b last:border-0">
                      {columns.map((col) => {
                        const val = row[col];
                        const isMoney = isMoneyCol(col);
                        return (
                          <td key={col} className={`px-3 py-2 ${isMoney ? 'text-right tabular-nums font-medium' : ''}`}>
                            {isMoney ? formatPKR(val as number) : String(val ?? '—')}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
