import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { api, downloadCsv } from '@/lib/api';
import { formatMonth, formatPKR } from '@/lib/format';
import { Badge, Button, Card, CardContent, PageHeader, StatusBadge } from '@/components/ui/Primitives';

interface OutstandingResponse {
  buckets: {
    current: number;
    days_1_15: number;
    days_16_30: number;
    over_30: number;
    total_outstanding: number;
  };
  bills: {
    bill_id: number;
    customer_id: number;
    customer_name: string;
    customer_phone: string;
    bill_month: string;
    total_amount: number;
    paid_amount: number;
    balance: number;
    status: string;
    days_overdue: number;
    aging_bucket: string;
  }[];
}

export function OutstandingPage() {
  const { data } = useQuery({
    queryKey: ['outstanding'],
    queryFn: () => api.get<OutstandingResponse>('/bills/outstanding'),
  });

  const buckets = data?.buckets;
  const bills = data?.bills ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Outstanding Balances"
        description="Aging breakdown of all unpaid and partially paid customer bills"
        actions={
          <Button
            variant="outline"
            onClick={() => downloadCsv('/bills/outstanding?format=csv', 'outstanding-balances.csv')}
          >
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        }
      />

      {buckets && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { label: 'Total Outstanding', value: buckets.total_outstanding, tone: 'text-foreground' },
            { label: 'Current (0 days)', value: buckets.current, tone: 'text-emerald-600' },
            { label: '1–15 Days Overdue', value: buckets.days_1_15, tone: 'text-amber-600' },
            { label: '16–30 Days Overdue', value: buckets.days_16_30, tone: 'text-orange-600' },
            { label: 'Over 30 Days', value: buckets.over_30, tone: 'text-red-600' },
          ].map((b) => (
            <Card key={b.label}>
              <CardContent className="p-4">
                <div className="text-xs font-medium text-muted-foreground">{b.label}</div>
                <div className={`mt-1 text-xl font-bold tabular-nums ${b.tone}`}>
                  {formatPKR(b.value)}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Bill Month</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3 text-right">Days Overdue</th>
                <th className="px-4 py-3">Bucket</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {bills.map((b) => (
                <tr key={b.bill_id} className="border-b last:border-0">
                  <td className="px-4 py-3">
                    <Link
                      to={`/bills/${b.bill_id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {b.customer_name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-xs tabular-nums">{b.customer_phone}</td>
                  <td className="px-4 py-3">{formatMonth(b.bill_month)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatPKR(b.total_amount)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatPKR(b.paid_amount)}</td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums text-red-600 dark:text-red-400">
                    {formatPKR(b.balance)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{b.days_overdue}</td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        b.aging_bucket === '30+'
                          ? 'red'
                          : b.aging_bucket === 'CURRENT'
                            ? 'green'
                            : 'amber'
                      }
                    >
                      {b.aging_bucket}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={b.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
