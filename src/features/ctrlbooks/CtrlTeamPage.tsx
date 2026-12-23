import { useMemo, useState } from 'react';
import { Plus, Trash2, Users } from 'lucide-react';
import { deleteCtrlTeamMember } from '../../data/repositories/ctrlbooksRepository';
import { CloudAccountPanel } from '../cloud/CloudAccountPanel';
import { useCtrlBooks } from './useCtrlBooks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export function CtrlTeamPage() {
  const { snapshot, openTeamModal, refresh } = useCtrlBooks();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    if (!snapshot) return [];
    const q = search.trim().toLowerCase();
    return snapshot.teamMembers.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q);
    });
  }, [snapshot, search, roleFilter]);

  if (!snapshot) {
    return (
      <div className="space-y-2 p-6" data-testid="ctrl-team-page">
        <h1 className="text-xl font-bold">Team Members</h1>
        <p className="text-sm text-muted-foreground">Select or create a company first.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5" data-testid="ctrl-team-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users className="size-6 text-primary" aria-hidden="true" />
          <h1 className="text-xl font-bold">Team Members</h1>
        </div>
        <Button
          type="button"
          className="min-h-[44px]"
          onClick={openTeamModal}
          data-testid="ctrl-open-create-team"
        >
          <Plus className="mr-1.5 size-4" aria-hidden="true" />
          Create Team Members
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
          placeholder="Search Team Members..."
          className="h-11 max-w-xs"
        />
        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
          }}
          className="h-11 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="all">All Roles</option>
          <option value="admin">Admin</option>
          <option value="sales">Sales</option>
          <option value="accountant">Accountant</option>
        </select>
      </div>

      <Card className="border-border shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Team Directory ({String(filtered.length)})</CardTitle>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No data found</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">Approval</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-3 font-medium">{m.name}</td>
                      <td className="py-2.5 pr-3">{m.email}</td>
                      <td className="py-2.5 pr-3">
                        <Badge variant="outline" className="capitalize">
                          {m.role}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        {m.approvalMode === 'with_approval' ? 'Approval Required' : 'Direct'}
                      </td>
                      <td className="py-2.5 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={() => {
                            void deleteCtrlTeamMember(snapshot.company.dbName, m.id).then(refresh);
                          }}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Supabase Email OTP + 3-Device Access Control */}
      <CloudAccountPanel onDataSynced={refresh} />
    </div>
  );
}
