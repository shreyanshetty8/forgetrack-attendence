import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { AlertCircle } from 'lucide-react';

export const Login = () => {
  const [isStudent, setIsStudent] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  
  const navigate = useNavigate();
  const { user, role } = useAuth();

  // If already logged in, redirect based on role
  if (user && role) {
    return <Navigate to={role === 'mentor' ? '/dashboard' : '/me/attendance'} replace />;
  }

  const handleLogin = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const email = isStudent ? `${identifier.toLowerCase()}@forge.local` : identifier;
      
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authError) throw authError;

      // First-time student login check
      if (isStudent && password.toLowerCase() === identifier.toLowerCase()) {
        navigate('/change-password', { replace: true });
      }
      // The AuthContext will handle the role redirection when user state updates otherwise
      
    } catch (err) {
      console.error(err);
      setError(err.message || 'Failed to login');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-void flex items-center justify-center p-6 app-main">
      <div className="card w-full max-w-[440px] p-12 relative z-10">
        <div className="flex flex-col items-center mb-8">
          <div className="w-12 h-12 rounded-xl bg-accent-glow flex items-center justify-center text-primary font-display font-bold text-xl mb-4">F</div>
          <h1 className="text-h2 text-primary">ForgeTrack</h1>
        </div>

        <div className="flex gap-2 mb-8 bg-surface-inset p-1 rounded-lg">
          <button
            type="button"
            className={`flex-1 py-2 text-body-sm font-medium rounded-md transition-colors ${!isStudent ? 'bg-surface-raised text-primary shadow-card' : 'text-secondary hover:text-primary'}`}
            onClick={() => { setIsStudent(false); setIdentifier(''); setError(null); }}
          >
            Mentor Login
          </button>
          <button
            type="button"
            className={`flex-1 py-2 text-body-sm font-medium rounded-md transition-colors ${isStudent ? 'bg-surface-raised text-primary shadow-card' : 'text-secondary hover:text-primary'}`}
            onClick={() => { setIsStudent(true); setIdentifier(''); setError(null); }}
          >
            Student Login
          </button>
        </div>

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label className="block text-label text-secondary mb-2 uppercase tracking-wider">
              {isStudent ? 'USN' : 'Email Address'}
            </label>
            <input
              type={isStudent ? 'text' : 'email'}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={isStudent ? "e.g. 4SH24CS001" : "mentor@theboringpeople.in"}
              className={`input w-full ${error ? 'border-danger-border' : ''}`}
              required
            />
          </div>

          <div>
            <label className="block text-label text-secondary mb-2 uppercase tracking-wider">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={`input w-full ${error ? 'border-danger-border' : ''}`}
              required
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 text-danger-fg text-caption bg-danger-bg p-3 rounded-md">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !identifier || !password}
            className="btn-primary w-full mt-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
};
