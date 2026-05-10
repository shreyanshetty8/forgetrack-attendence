import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { Check, X, AlertTriangle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const MarkAttendance = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [session, setSession] = useState(null);
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  
  // Create Session Form State
  const [topic, setTopic] = useState('');
  const [duration, setDuration] = useState('2.0');
  const [type, setType] = useState('offline');

  // Modal State
  const [showConfirm, setShowConfirm] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false); // True if we are overwriting existing records

  useEffect(() => {
    fetchData();
  }, [date]);

  const fetchData = async () => {
    setLoading(true);
    setSession(null);
    setIsUpdating(false);
    
    try {
      // Fetch students
      const { data: stdData } = await supabase.from('students').select('*').eq('is_active', true).order('name');
      setStudents(stdData || []);
      
      // Fetch session for date
      const { data: sessArray } = await supabase.from('sessions').select('*').eq('date', date).limit(1);
      const sessData = sessArray && sessArray.length > 0 ? sessArray[0] : null;
      
      if (sessData) {
        setSession(sessData);
        // Fetch existing attendance
        const { data: attData } = await supabase.from('attendance').select('*').eq('session_id', sessData.id);
        
        const initialAtt = {};
        if (attData && attData.length > 0) {
          setIsUpdating(true);
          attData.forEach(a => {
            initialAtt[a.student_id] = a.present;
          });
        }
        setAttendance(initialAtt);
      } else {
        setAttendance({});
      }
      
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSession = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const monthNumber = new Date(date).getMonth() + 1; // Basic calculation
      const { data, error } = await supabase.from('sessions').insert({
        date,
        topic,
        duration_hours: parseFloat(duration),
        session_type: type,
        month_number: monthNumber
      }).select().single();
      
      if (error) throw error;
      setSession(data);
    } catch (err) {
      console.error(err);
      alert('Failed to create session');
    } finally {
      setSaving(false);
    }
  };

  const toggleAll = (present) => {
    const newAtt = {};
    students.forEach(s => {
      newAtt[s.id] = present;
    });
    setAttendance(newAtt);
  };

  const handleSaveAttempt = () => {
    // Show confirmation if updating existing, otherwise save directly
    if (isUpdating) {
      setShowConfirm(true);
    } else {
      executeSave();
    }
  };

  const executeSave = async () => {
    setShowConfirm(false);
    setSaving(true);
    try {
      const displayName = user?.user_metadata?.display_name || 'System';
      const records = students.map(s => ({
        student_id: s.id,
        session_id: session.id,
        present: attendance[s.id] === undefined ? false : attendance[s.id], // default false if untouched
        marked_by: displayName
      }));

      const { error } = await supabase.from('attendance').upsert(records, { onConflict: 'student_id,session_id' });
      if (error) throw error;

      navigate('/dashboard');
    } catch (err) {
      console.error(err);
      alert('Failed to save attendance: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const today = new Date().toISOString().split('T')[0];
  const presentCount = Object.values(attendance).filter(Boolean).length;
  const absentCount = students.length - presentCount;

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-24 relative">
      <h1 className="text-h1 text-primary">Mark Attendance</h1>

      {/* Date Picker */}
      <div className="card">
        <label className="block text-label text-tertiary mb-2">DATE</label>
        <input 
          type="date" 
          value={date} 
          onChange={(e) => setDate(e.target.value)}
          min="2025-08-04"
          className="input w-full max-w-xs font-mono"
        />
      </div>

      {loading ? (
        <div className="h-64 card animate-pulse" />
      ) : !session ? (
        <div className="card">
          <h2 className="text-h3 text-primary mb-4">Create Session for {date}</h2>
          <form onSubmit={handleCreateSession} className="space-y-4 max-w-md">
            <div>
              <label className="block text-label text-tertiary mb-2">TOPIC</label>
              <input required type="text" value={topic} onChange={e => setTopic(e.target.value)} className="input w-full" placeholder="e.g. 8-Layer AI Stack" />
            </div>
            <div className="flex gap-4">
              <div className="flex-1">
                <label className="block text-label text-tertiary mb-2">DURATION (HRS)</label>
                <input type="number" step="0.5" value={duration} onChange={e => setDuration(e.target.value)} className="input w-full" />
              </div>
              <div className="flex-1">
                <label className="block text-label text-tertiary mb-2">TYPE</label>
                <select value={type} onChange={e => setType(e.target.value)} className="input w-full">
                  <option value="offline">Offline</option>
                  <option value="online">Online</option>
                </select>
              </div>
            </div>
            <button type="submit" disabled={saving || !topic} className="btn-primary w-full">Create Session</button>
          </form>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          {/* Header */}
          <div className="p-6 border-b border-subtle flex flex-wrap items-center justify-between gap-4 bg-surface-raised">
            <div>
              <h2 className="text-h3 text-primary">{session.topic}</h2>
              <p className="text-caption text-secondary mt-1">Duration: {session.duration_hours}h • {session.session_type}</p>
            </div>
            <div className="flex gap-3">
              <button type="button" onClick={() => toggleAll(true)} className="btn-secondary text-sm h-8 py-0">Select All Present</button>
              <button type="button" onClick={() => toggleAll(false)} className="btn-secondary text-sm h-8 py-0 border-danger-border text-danger-fg">Select All Absent</button>
            </div>
          </div>

          {/* Student List */}
          <div className="divide-y divide-subtle">
            {students.length === 0 ? (
              <div className="p-12 text-center">
                <p className="text-body text-secondary">No students found. Please check your database permissions or add students in the Manage Students page.</p>
              </div>
            ) : (
              students.map(student => (
                <label key={student.id} className="flex items-center justify-between p-4 hover:bg-surface-inset cursor-pointer transition-colors">
                <div className="flex items-center gap-4">
                  <div className="relative flex items-center justify-center w-6 h-6">
                    <input 
                      type="checkbox" 
                      className="peer appearance-none w-5 h-5 border border-strong rounded bg-surface-inset checked:bg-success-fg checked:border-success-border transition-all cursor-pointer"
                      checked={attendance[student.id] || false}
                      onChange={(e) => setAttendance(prev => ({...prev, [student.id]: e.target.checked}))}
                    />
                    <Check size={14} strokeWidth={3} className="absolute text-void opacity-0 peer-checked:opacity-100 pointer-events-none transition-opacity" />
                  </div>
                  <div>
                    <div className="text-body font-medium text-primary">{student.name}</div>
                    <div className="text-caption font-mono text-tertiary">{student.usn}</div>
                  </div>
                </div>
                  <span className="pill bg-surface-raised text-secondary border-subtle text-micro">{student.branch_code}</span>
                </label>
              ))
            )}
          </div>
        </div>
      )}

      {/* Sticky Action Bar */}
      {session && (
        <div className="fixed bottom-0 left-0 md:left-[260px] right-0 p-4 border-t border-subtle bg-surface/80 backdrop-blur-md z-20 flex justify-between items-center px-6 lg:px-12">
          <div className="text-body text-secondary">
            <span className="text-success-fg font-medium">{presentCount} present</span>, <span className="text-danger-fg font-medium">{absentCount} absent</span>
          </div>
          <button 
            onClick={handleSaveAttempt} 
            disabled={saving || Object.keys(attendance).length === 0} 
            className="btn-primary min-w-[140px]"
          >
            {saving ? 'Saving...' : isUpdating ? 'Update Attendance' : 'Save Attendance'}
          </button>
        </div>
      )}

      {/* Confirmation Modal */}
      {showConfirm && (
        <div className="modal-overlay z-50 flex items-center justify-center">
          <div className="modal">
            <div className="flex items-start gap-4 mb-6">
              <div className="w-12 h-12 rounded-full bg-warning-bg border border-warning-border flex items-center justify-center shrink-0">
                <AlertTriangle className="text-warning-fg" />
              </div>
              <div>
                <h2 className="text-h2 text-primary mb-2">Overwrite Existing Records?</h2>
                <p className="text-body-lg text-secondary">Attendance has already been marked for this session. Saving will overwrite the existing records.</p>
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-8">
              <button onClick={() => setShowConfirm(false)} className="btn-secondary">Cancel</button>
              <button onClick={executeSave} className="btn-primary bg-danger-fg text-primary border-transparent hover:bg-danger-fg/90">Proceed & Overwrite</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
