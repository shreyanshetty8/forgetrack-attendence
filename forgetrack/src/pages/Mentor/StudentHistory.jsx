import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Search } from 'lucide-react';

export const StudentHistory = () => {
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [stats, setStats] = useState({ total: 0, present: 0, pct: 0, currentStreak: 0, maxStreak: 0 });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const init = async () => {
      const { data } = await supabase.from('students').select('*').order('name');
      setStudents(data || []);
      const { data: sessData } = await supabase.from('sessions').select('*').order('date', { ascending: true });
      setSessions(sessData || []);
    };
    init();
  }, []);

  useEffect(() => {
    if (!selectedStudent) return;

    const fetchHistory = async () => {
      setLoading(true);
      const { data } = await supabase.from('attendance')
        .select('*, sessions(*)')
        .eq('student_id', selectedStudent.id)
        .order('sessions(date)', { ascending: true });
      
      const records = data || [];
      setAttendanceRecords(records);

      let present = 0;
      let currentStreak = 0;
      let maxStreak = 0;

      records.forEach(r => {
        if (r.present) {
          present++;
          currentStreak++;
          if (currentStreak > maxStreak) maxStreak = currentStreak;
        } else {
          currentStreak = 0;
        }
      });

      const total = records.length;
      setStats({
        total,
        present,
        pct: total > 0 ? Math.round((present / total) * 100) : 0,
        currentStreak,
        maxStreak
      });

      setLoading(false);
    };
    
    fetchHistory();
  }, [selectedStudent]);

  const filteredStudents = search.trim() === '' 
    ? [] 
    : students.filter(s => s.name.toLowerCase().includes(search.toLowerCase()) || s.usn.toLowerCase().includes(search.toLowerCase())).slice(0, 5);

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <h1 className="text-h1 text-primary">Student History</h1>

      {/* Search Bar */}
      <div className="relative z-20">
        <div className="relative">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-tertiary" />
          <input 
            type="text" 
            placeholder="Search by student name or USN..." 
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="input w-full pl-11 bg-surface"
          />
        </div>
        
        {search.trim() !== '' && !selectedStudent && (
          <div className="absolute top-full left-0 right-0 mt-2 card p-2 shadow-raised max-h-[300px] overflow-y-auto">
            {filteredStudents.length > 0 ? (
              filteredStudents.map(student => (
                <button 
                  key={student.id} 
                  onClick={() => { setSelectedStudent(student); setSearch(''); }}
                  className="w-full text-left p-3 hover:bg-surface-raised rounded-lg flex justify-between items-center"
                >
                  <span className="text-body font-medium text-primary">{student.name}</span>
                  <span className="text-caption font-mono text-tertiary">{student.usn}</span>
                </button>
              ))
            ) : (
              <div className="p-3 text-secondary text-body-sm">No students found.</div>
            )}
          </div>
        )}
      </div>

      {selectedStudent && (
        <button onClick={() => setSelectedStudent(null)} className="text-accent-glow text-body-sm hover:underline">
          ← Clear selection
        </button>
      )}

      {selectedStudent && !loading && (
        <div className="grid grid-cols-1 md:grid-cols-[300px_1fr] gap-6">
          {/* Profile Card */}
          <div className="card h-fit">
            <h2 className="text-display-sm text-primary mb-1">{selectedStudent.name}</h2>
            <div className="text-caption font-mono text-secondary mb-6">{selectedStudent.usn}</div>
            
            <div className="flex gap-2 mb-8">
              <span className="pill bg-surface-inset text-secondary">{selectedStudent.branch_code}</span>
              <span className="pill bg-surface-inset text-secondary">{selectedStudent.batch}</span>
            </div>

            <div className="border-t border-subtle pt-6">
              <div className="text-label text-tertiary mb-2">OVERALL ATTENDANCE</div>
              <div className={`text-display-md tabular-nums mb-1 ${stats.pct >= 75 ? 'text-success-fg' : stats.pct >= 60 ? 'text-warning-fg' : 'text-danger-fg'}`}>
                {stats.pct}%
              </div>
              <div className="text-caption text-secondary">
                {stats.present} of {stats.total} sessions
              </div>
            </div>
            
            <div className="mt-6 flex justify-between">
              <div>
                <div className="text-label text-tertiary">STREAK</div>
                <div className="text-body font-bold text-primary">{stats.currentStreak} 🔥</div>
              </div>
              <div>
                <div className="text-label text-tertiary">BEST</div>
                <div className="text-body font-bold text-primary">{stats.maxStreak} 🔥</div>
              </div>
            </div>
          </div>

          {/* Right Pane: Table */}
          <div className="card p-0 overflow-hidden">
            <div className="p-6 border-b border-subtle">
              <h3 className="text-h3 text-primary">Session History</h3>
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
                  {attendanceRecords.length === 0 ? (
                    <tr><td colSpan="3" className="text-center text-tertiary">No records found.</td></tr>
                  ) : (
                    attendanceRecords.map(record => (
                      <tr key={record.id}>
                        <td className="font-mono text-caption text-secondary whitespace-nowrap">
                          {record.sessions?.date}
                        </td>
                        <td className="text-body font-medium">
                          {record.sessions?.topic}
                        </td>
                        <td>
                          {record.present ? (
                            <span className="pill pill-success">Present</span>
                          ) : (
                            <span className="pill pill-danger">Absent</span>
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
      )}
      
      {!selectedStudent && (
        <div className="card h-64 flex items-center justify-center border-dashed border-2 bg-transparent border-subtle">
          <p className="text-tertiary text-body">Search and select a student to view their history.</p>
        </div>
      )}
    </div>
  );
};
