import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Calendar as CalendarIcon, Clock } from 'lucide-react';

export const UpcomingSessions = () => {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchUpcoming = async () => {
      setLoading(true);
      try {
        const today = new Date().toISOString().split('T')[0];
        
        // Due to RLS, 'sessions_read_all' policy allows reading all sessions
        // We fetch sessions from today onwards
        const { data, error } = await supabase
          .from('sessions')
          .select('*')
          .gte('date', today)
          .order('date', { ascending: true })
          .limit(10);

        if (error) throw error;
        setSessions(data || []);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchUpcoming();
  }, []);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto space-y-6 animate-pulse">
        <div className="h-12 bg-surface rounded-xl max-w-sm mb-8"></div>
        <div className="card h-32"></div>
        <div className="card h-32"></div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-24">
      <div>
        <h1 className="text-h1 text-primary">Upcoming Sessions</h1>
        <p className="text-body text-secondary mt-2">Check the schedule for the next classes.</p>
      </div>

      {sessions.length === 0 ? (
        <div className="card h-64 flex flex-col items-center justify-center border-dashed border-2 bg-transparent border-subtle">
          <CalendarIcon size={32} className="text-tertiary mb-4" />
          <p className="text-body text-secondary">No upcoming sessions scheduled right now.</p>
        </div>
      ) : (
        <div className="space-y-4 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-surface-inset">
          {sessions.map((session, i) => (
            <div key={session.id} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
              {/* Timeline dot */}
              <div className="flex items-center justify-center w-10 h-10 rounded-full border-4 border-canvas bg-surface-raised text-secondary group-hover:text-primary group-hover:border-accent-glow/30 transition-colors shadow-sm shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 z-10">
                <CalendarIcon size={16} />
              </div>
              
              {/* Card */}
              <div className="w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)] p-4">
                <div className="card hover:bg-surface-raised transition-colors">
                  <div className="text-caption font-mono text-tertiary mb-2">
                    {new Date(session.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
                  </div>
                  <h3 className="text-h3 text-primary mb-4">{session.topic}</h3>
                  <div className="flex flex-wrap gap-3">
                    <span className="flex items-center gap-1.5 text-caption text-secondary pill bg-surface-inset">
                      <Clock size={14} /> {session.duration_hours}h
                    </span>
                    <span className="pill border-subtle text-secondary capitalize">
                      {session.session_type}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
