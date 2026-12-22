import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle, Input, PageHeader } from '@/components/ui/Primitives';

interface PerformanceResponse {
  byRider: {
    rider_id: number;
    rider_name: string;
    total_deliveries: number;
    delivered_count: number;
    missed_count: number;
    pending_count: number;
    completion_rate: number | null;
  }[];
  monthlyTrend: { month: string; delivered: number; missed: number; pending: number }[];
}

export function DeliveryPerformancePage() {
  const [month, setMonth] = useState('');

  const { data } = useQuery({
    queryKey: ['delivery-performance', month],
    queryFn: () =>
      api.get<PerformanceResponse>(`/deliveries/performance${month ? `?month=${month}` : ''}`),
  });

  const byRider = data?.byRider ?? [];
  const monthlyTrend = data?.monthlyTrend ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Delivery Performance"
        description="On-time vs missed delivery rates per rider and month"
        actions={
          <Input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="w-44"
          />
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Delivered vs Missed by Rider</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byRider}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="rider_name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="delivered_count" name="Delivered" fill="#16a34a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="missed_count" name="Missed" fill="#dc2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Monthly Delivery Trend</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyTrend}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="month" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="delivered" name="Delivered" stackId="a" fill="#16a34a" />
                <Bar dataKey="missed" name="Missed" stackId="a" fill="#dc2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                <th className="px-4 py-3">Rider</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Delivered</th>
                <th className="px-4 py-3 text-right">Missed</th>
                <th className="px-4 py-3 text-right">Pending</th>
                <th className="px-4 py-3 text-right">Success Rate</th>
              </tr>
            </thead>
            <tbody>
              {byRider.map((r) => (
                <tr key={r.rider_id} className="border-b last:border-0">
                  <td className="px-4 py-3 font-medium">{r.rider_name}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.total_deliveries}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-emerald-600">{r.delivered_count}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-red-600">{r.missed_count}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-amber-600">{r.pending_count}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {r.completion_rate !== null ? `${r.completion_rate}%` : '—'}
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
