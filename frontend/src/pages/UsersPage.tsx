import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, UserCheck, UserX } from 'lucide-react';
import { api, Paginated } from '@/lib/api';
import { UserRole } from '@/lib/auth';
import {
  Badge,
  Button,
  Card,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  TableSkeleton,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

interface UserRow {
  user_id: number;
  username: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
}

export function UsersPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [form, setForm] = useState({
    username: '',
    full_name: '',
    password: '',
    role: 'CASHIER' as UserRole,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get<Paginated<UserRow>>('/users?limit=50'),
  });

  const createMutation = useMutation({
    mutationFn: () => api.post('/users', form),
    onSuccess: () => {
      toast.success('User created');
      setModalOpen(false);
      qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: number; body: Record<string, unknown> }) =>
      api.patch(`/users/${id}`, body),
    onSuccess: () => {
      toast.success('User updated');
      setResetTarget(null);
      setNewPassword('');
      qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="User Management"
        description="Manage staff accounts, roles (ADMIN, MANAGER, CASHIER, DELIVERY), and passwords"
        actions={
          <Button
            onClick={() => {
              setForm({ username: '', full_name: '', password: '', role: 'CASHIER' });
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> New User
          </Button>
        }
      />

      <Card>
        {isLoading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Full Name</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(data?.data ?? []).map((u) => (
                  <tr key={u.user_id} className="border-b last:border-0">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{u.username}</td>
                    <td className="px-4 py-3">{u.full_name}</td>
                    <td className="px-4 py-3">
                      <Badge variant="blue">{u.role}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.is_active ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setResetTarget(u);
                            setNewPassword('');
                          }}
                        >
                          <KeyRound className="h-3.5 w-3.5" /> Reset Password
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            updateMutation.mutate({
                              id: u.user_id,
                              body: { is_active: !u.is_active },
                            })
                          }
                        >
                          {u.is_active ? (
                            <><UserX className="h-3.5 w-3.5 text-red-500" /> Deactivate</>
                          ) : (
                            <><UserCheck className="h-3.5 w-3.5 text-emerald-600" /> Activate</>
                          )}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create New User">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Username *</Label>
            <Input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="mt-1" />
          </div>
          <div>
            <Label>Full Name *</Label>
            <Input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="mt-1" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Role *</Label>
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })} className="mt-1">
                <option value="ADMIN">ADMIN</option>
                <option value="MANAGER">MANAGER</option>
                <option value="CASHIER">CASHIER</option>
                <option value="DELIVERY">DELIVERY</option>
              </Select>
            </div>
            <div>
              <Label>Password (min 6) *</Label>
              <Input type="password" minLength={6} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="mt-1" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>Create User</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(resetTarget)} onClose={() => setResetTarget(null)} title={`Reset Password — ${resetTarget?.username ?? ''}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!resetTarget) return;
            updateMutation.mutate({ id: resetTarget.user_id, body: { password: newPassword } });
          }}
          className="space-y-4"
        >
          <div>
            <Label>New Password (min 6 characters)</Label>
            <Input type="password" minLength={6} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="mt-1" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setResetTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={updateMutation.isPending}>Save Password</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
