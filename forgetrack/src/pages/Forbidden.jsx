import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ShieldAlert } from 'lucide-react';

export const Forbidden = () => {
  const navigate = useNavigate();
  const { role } = useAuth();

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-6 app-main">
      <div className="card max-w-md w-full text-center p-12">
        <div className="w-16 h-16 rounded-full bg-danger-bg flex items-center justify-center mx-auto mb-6 border border-danger-border">
          <ShieldAlert size={32} className="text-danger-fg" />
        </div>
        
        <h1 className="text-display-sm text-primary mb-3">Access Denied</h1>
        <p className="text-body-lg text-secondary mb-8">
          You don't have permission to access this page. This area is restricted to specific roles.
        </p>

        <button 
          onClick={() => navigate(role === 'mentor' ? '/dashboard' : '/me/attendance', { replace: true })}
          className="btn-primary w-full"
        >
          Return to Dashboard
        </button>
      </div>
    </div>
  );
};
