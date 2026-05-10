import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { CheckCircle2, XCircle } from 'lucide-react';

export const MyAttendance = () => {
  const { user } = useAuth();
  const displayName = user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'Student';
  
  const [records, setRecords] = useState([]);
  const [stats, setStats] = useState({ total: 0, present: 0, pct: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        // Because of RLS, we can just query 'attendance' and we will only get our own rows
        const { data, error } = await supabase
          .from('attendance')
          .select('id, present, sessions(id, date, topic)')
          .order('sessions(date)', { ascending: false });

        if (error) throw error;

        const att = data || [];
        setRecords(att);

        const total = att.length;
        const present = att.filter(r => r.present).length;
        const pct = total > 0 ? Math.round((present / total) * 100) : 0;

        setStats({ total, present, pct });
      } catch (err) {
        console.error('Failed to fetch attendance:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto space-y-8 animate-pulse">
        <div className="h-24 bg-surface rounded-xl"></div>
        <div className="grid grid-cols-2 gap-6">
          <div className="h-40 bg-surface rounded-xl"></div>
          <div className="h-40 bg-surface rounded-xl"></div>
        </div>
        <div className="h-64 bg-surface rounded-xl"></div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-24">
      {/* Hero */}
      <section className="bg-surface-raised border border-subtle rounded-2xl p-8 relative overflow-hidden">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-accent-glow blur-[100px] opacity-20 rounded-full pointer-events-none"></div>
        <h1 className="text-display-md text-primary mb-2">Hello, {displayName}!</h1>
        <p className="text-body-lg text-secondary">Here is your attendance summary for The Forge bootcamp.</p>
      </section>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="card">
          <div className="text-label text-tertiary mb-4 uppercase tracking-wider">Overall Attendance</div>
          <div className="flex items-end gap-3">
            <div className={`text-display-lg tabular-nums leading-none ${stats.pct >= 75 ? 'text-success-fg' : stats.pct >= 60 ? 'text-warning-fg' : 'text-danger-fg'}`}>
              {stats.pct}%
            </div>
            <div className="text-body text-secondary pb-1">
              Minimum requirement is 75%
            </div>
          </div>
          <div className="w-full h-2 bg-surface-inset rounded-full overflow-hidden mt-6">
            <div 
              className={`h-full ${stats.pct >= 75 ? 'bg-success-fg' : stats.pct >= 60 ? 'bg-warning-fg' : 'bg-danger-fg'}`} 
              style={{ width: `${stats.pct}%` }}
            ></div>
          </div>
        </div>

        <div className="card">
          <div className="text-label text-tertiary mb-4 uppercase tracking-wider">Sessions Attended</div>
          <div className="flex items-end gap-2">
            <span className="text-display-lg text-primary leading-none tabular-nums">{stats.present}</span>
            <span className="text-h2 text-tertiary leading-none tabular-nums pb-0.5">/ {stats.total}</span>
          </div>
          <p className="text-body text-secondary mt-4">
            You have missed {stats.total - stats.present} sessions.
          </p>
        </div>
      </div>

      {/* History Table */}
      <div className="card p-0 overflow-hidden">
        <div className="p-6 border-b border-subtle">
          <h2 className="text-h3 text-primary">Session History</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="table w-full">
            <thead>
              <tr>
                <th>Date</th>
                <th>Topic</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {records.length === 0 ? (
                <tr><td colSpan="3" className="text-center text-tertiary py-8">No attendance records found.</td></tr>
              ) : (
                records.map(record => (
                  <tr key={record.id}>
                    <td className="font-mono text-caption text-secondary">
                      {new Date(record.sessions?.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </td>
                    <td className="text-body font-medium text-primary">
                      {record.sessions?.topic}
                    </td>
                    <td>
                      {record.present ? (
                        <span className="flex items-center gap-2 text-success-fg text-body-sm font-medium">
                          <CheckCircle2 size={16} /> Present
                        </span>
                      ) : (
                        <span className="flex items-center gap-2 text-danger-fg text-body-sm font-medium">
                          <XCircle size={16} /> Absent
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
