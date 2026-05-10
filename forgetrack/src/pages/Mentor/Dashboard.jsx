import { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { Calendar, Users, Activity, Clock, Plus, BookOpen, Upload, CheckSquare } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const TickerItem = ({ icon: Icon, label, value }) => (
  <div className="flex items-center gap-3 shrink-0 pr-6 border-r border-subtle last:border-0 last:pr-0">
    <Icon size={16} className="text-secondary" />
    <span className="text-caption text-tertiary uppercase tracking-wider">{label}</span>
    <span className="text-body-lg font-bold text-primary tabular-nums">{value}</span>
  </div>
);

export const Dashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const displayName = user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'Mentor';

  // State for all dashboard sections
  const [tickerData, setTickerData] = useState({ totalSessions: '-', overallAtt: '-', activeStudents: '-', lastSession: '-' });
  const [todaySession, setTodaySession] = useState(null);
  const [todayAttendance, setTodayAttendance] = useState(null);
  const [overview, setOverview] = useState(null);
  const [recentActivity, setRecentActivity] = useState([]);
  const [loading, setLoading] = useState(true);

  // Formatting utils
  const formatDate = (dateString) => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(dateString));
  const formatRelTime = (dateString) => {
    const diffHours = Math.abs(new Date() - new Date(dateString)) / 36e5;
    if (diffHours < 24) return `${Math.floor(diffHours)}h ago`;
    return `${Math.floor(diffHours / 24)}d ago`;
  };

  useEffect(() => {
    const fetchDashboardData = async () => {
      setLoading(true);
      const today = new Date().toISOString().split('T')[0];

      try {
        // 1. Ticker Data
        const [
          { count: totalSessions },
          { count: activeStudents },
          { data: lastSessionData },
          { data: allAttendance }
        ] = await Promise.all([
          supabase.from('sessions').select('*', { count: 'exact', head: true }),
          supabase.from('students').select('*', { count: 'exact', head: true }).eq('is_active', true),
          supabase.from('sessions').select('date').lt('date', today).order('date', { ascending: false }).limit(1),
          supabase.from('attendance').select('present, student_id, students(name)')
        ]);

        let highest = 'N/A';
        let lowest = 'N/A';
        let overallPercentage = '-';
        
        if (allAttendance && allAttendance.length > 0) {
          const presentCount = allAttendance.filter(a => a.present).length;
          overallPercentage = `${Math.round((presentCount / allAttendance.length) * 100)}%`;

          const studentStats = {};
          allAttendance.forEach(a => {
            if (!a.students) return;
            const sid = a.student_id;
            if (!studentStats[sid]) studentStats[sid] = { name: a.students.name, present: 0, total: 0 };
            studentStats[sid].total++;
            if (a.present) studentStats[sid].present++;
          });
          
          const sorted = Object.values(studentStats).sort((a, b) => (b.present / b.total) - (a.present / a.total));
          if (sorted.length > 0) {
            highest = sorted[0].name;
            lowest = sorted[sorted.length - 1].name;
          }
        }

        setTickerData({
          totalSessions: totalSessions || 0,
          activeStudents: activeStudents || 0,
          lastSession: lastSessionData?.[0] ? formatDate(lastSessionData[0].date) : '-',
          overallAtt: overallPercentage
        });

        // 2. Today's Session
        const { data: tSessionArray } = await supabase.from('sessions').select('*').eq('date', today).limit(1);
        const tSession = tSessionArray && tSessionArray.length > 0 ? tSessionArray[0] : null;
        setTodaySession(tSession || null);

        // 3. Today's Attendance
        if (tSession) {
          const { data: tAtt } = await supabase.from('attendance')
            .select('*, students(name)')
            .eq('session_id', tSession.id);
            
          if (tAtt && tAtt.length > 0) {
            const present = tAtt.filter(a => a.present).length;
            const absentees = tAtt.filter(a => !a.present).map(a => a.students.name);
            setTodayAttendance({
              total: tAtt.length,
              present,
              percentage: Math.round((present / tAtt.length) * 100),
              absentees
            });
          }
        }

        // 4. Program Overview
        setOverview({
          avgAttendance: overallPercentage,
          highestStudent: highest,
          lowestStudent: lowest
        });

        // 5. Recent Activity
        const { data: recentAtt } = await supabase.from('attendance')
          .select('marked_at, marked_by, sessions(date)')
          .order('marked_at', { ascending: false })
          .limit(3);
          
        const { data: recentImports } = await supabase.from('import_log')
          .select('uploaded_at, filename, imported_rows')
          .order('uploaded_at', { ascending: false })
          .limit(2);

        const activities = [];
        if (recentAtt) {
          // Dedupe by session
          const seenSessions = new Set();
          recentAtt.forEach(att => {
            if (!seenSessions.has(att.sessions.date)) {
              seenSessions.add(att.sessions.date);
              activities.push({
                type: 'attendance',
                timestamp: att.marked_at,
                desc: `Attendance marked for session ${formatDate(att.sessions.date)} by ${att.marked_by}`
              });
            }
          });
        }
        if (recentImports) {
          recentImports.forEach(imp => {
            activities.push({
              type: 'import',
              timestamp: imp.uploaded_at,
              desc: `CSV Imported: ${imp.filename} (${imp.imported_rows} records)`
            });
          });
        }

        activities.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        setRecentActivity(activities.slice(0, 5));

      } catch (err) {
        console.error("Error fetching dashboard:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  if (loading) {
    return (
      <div className="space-y-12 animate-pulse">
        <div className="h-20 bg-surface rounded-xl max-w-lg"></div>
        <div className="h-12 bg-surface rounded-xl"></div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-64 bg-surface rounded-xl"></div>
          <div className="h-64 bg-surface rounded-xl"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-12">
      {/* Hero */}
      <section>
        <h1 className="text-display-lg text-primary mb-2">Welcome Back, {displayName}</h1>
        <p className="text-body-lg text-secondary">Here's the current state of The Forge bootcamp.</p>
      </section>

      {/* Ticker */}
      <section className="bg-surface-raised border border-subtle rounded-xl p-4 flex gap-6 overflow-x-auto hide-scrollbar">
        <TickerItem icon={Calendar} label="Total Sessions" value={tickerData.totalSessions} />
        <TickerItem icon={Activity} label="Overall Attendance" value={tickerData.overallAtt} />
        <TickerItem icon={Users} label="Active Students" value={tickerData.activeStudents} />
        <TickerItem icon={Clock} label="Last Session" value={tickerData.lastSession} />
      </section>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Card 1: Today's Session */}
        <div className="card flex flex-col justify-between rounded-2xl p-10 min-h-[300px]">
          <div>
            <div className="text-label text-tertiary mb-2 uppercase tracking-wider">LIVE UPDATES</div>
            <h2 className="text-h2 text-primary mb-6">Today's Session</h2>
            
            {todaySession ? (
              <div className="space-y-4">
                <div>
                  <div className="text-caption text-secondary">Topic</div>
                  <div className="text-display-sm text-primary">{todaySession.topic}</div>
                </div>
                <div className="flex gap-4">
                  <span className="pill pill-info">{todaySession.session_type}</span>
                  <span className="pill border-subtle text-secondary">{todaySession.duration_hours}h</span>
                </div>
              </div>
            ) : (
              <div className="text-body text-secondary mt-8">No session scheduled for today.</div>
            )}
          </div>
          
          <div className="mt-8">
            {!todaySession ? (
              <button onClick={() => navigate('/attendance')} className="btn-primary flex items-center gap-2">
                <Plus size={16} /> Create Session
              </button>
            ) : (
              <button onClick={() => navigate('/attendance')} className="btn-secondary w-full text-center">
                Manage Session
              </button>
            )}
          </div>
        </div>

        {/* Card 2: Today's Attendance */}
        <div className="card flex flex-col justify-between rounded-2xl p-10 min-h-[300px]">
          <div>
            <div className="text-label text-tertiary mb-2 uppercase tracking-wider">TODAY'S ATTENDANCE</div>
            
            {!todaySession ? (
              <div className="text-body text-secondary mt-8">Waiting for a session to be created.</div>
            ) : !todayAttendance ? (
              <div className="mt-8">
                <p className="text-h2 text-primary mb-4">Not yet marked</p>
                <button onClick={() => navigate('/attendance')} className="btn-primary w-full">Mark Attendance Now</button>
              </div>
            ) : (
              <div>
                <div className="flex items-end gap-2 mb-2">
                  <span className="text-display-md tabular-nums text-primary">{todayAttendance.present}</span>
                  <span className="text-body-lg text-secondary mb-1">/ {todayAttendance.total}</span>
                </div>
                <div className="w-full h-2 bg-surface-inset rounded-full overflow-hidden mb-6">
                  <div 
                    className={`h-full ${todayAttendance.percentage >= 75 ? 'bg-success-fg' : todayAttendance.percentage >= 60 ? 'bg-warning-fg' : 'bg-danger-fg'}`} 
                    style={{ width: `${todayAttendance.percentage}%` }}
                  ></div>
                </div>
                
                {todayAttendance.absentees.length > 0 && (
                  <div>
                    <div className="text-caption text-secondary mb-2">Absent Today:</div>
                    <div className="flex flex-wrap gap-2">
                      {todayAttendance.absentees.slice(0, 5).map((name, i) => (
                        <span key={i} className="pill bg-surface-raised border-subtle text-secondary text-micro">{name}</span>
                      ))}
                      {todayAttendance.absentees.length > 5 && (
                        <span className="pill bg-surface-raised border-subtle text-tertiary text-micro">+{todayAttendance.absentees.length - 5} more</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Card 3: Program Overview */}
        <div className="card">
          <div className="text-label text-tertiary mb-6 uppercase tracking-wider">Program Overview</div>
          <div className="space-y-6">
            <div className="flex justify-between items-center pb-4 border-b border-subtle">
              <span className="text-body text-secondary">Average Attendance</span>
              <span className="text-body-lg font-bold text-primary tabular-nums">{overview?.avgAttendance}</span>
            </div>
            <div className="flex justify-between items-center pb-4 border-b border-subtle">
              <span className="text-body text-secondary">Highest Attendance</span>
              <span className="text-body font-medium text-success-fg">{overview?.highestStudent}</span>
            </div>
            <div className="flex justify-between items-center pb-4 border-b border-subtle">
              <span className="text-body text-secondary">Lowest Attendance</span>
              <span className="text-body font-medium text-danger-fg">{overview?.lowestStudent}</span>
            </div>
          </div>
        </div>

        {/* Card 4: Recent Activity */}
        <div className="card">
          <div className="text-label text-tertiary mb-6 uppercase tracking-wider">Recent Activity</div>
          <div className="space-y-6">
            {recentActivity.length === 0 ? (
              <div className="text-body text-tertiary">No recent activity.</div>
            ) : (
              recentActivity.map((act, i) => (
                <div key={i} className="flex gap-4">
                  <div className="w-8 h-8 rounded-full bg-surface-inset border border-subtle flex items-center justify-center shrink-0">
                    {act.type === 'attendance' ? <CheckSquare size={14} className="text-success-fg" /> : <Upload size={14} className="text-info-fg" />}
                  </div>
                  <div>
                    <p className="text-body text-primary">{act.desc}</p>
                    <p className="text-caption text-tertiary mt-1">{formatRelTime(act.timestamp)}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
