import { useAuth } from '../../contexts/AuthContext';
import { Search } from 'lucide-react';
import { useLocation } from 'react-router-dom';

export const TopBar = () => {
  const { user } = useAuth();
  const location = useLocation();
  const displayName = user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'U';
  const initial = displayName.charAt(0).toUpperCase();

  // Create a simple breadcrumb from the path
  const path = location.pathname.split('/').filter(Boolean);
  let breadcrumb = "Overview / Dashboard";
  
  if (path.length > 0) {
    if (path[0] === 'me') {
       breadcrumb = `Student / ${path[1] ? path[1].charAt(0).toUpperCase() + path[1].slice(1) : 'Portal'}`;
    } else {
       breadcrumb = `Overview / ${path[0].charAt(0).toUpperCase() + path[0].slice(1)}`;
    }
  }

  return (
    <header className="h-[88px] px-6 lg:px-12 flex items-center justify-between relative z-10 border-b border-subtle md:border-transparent">
      <div className="text-body-sm text-tertiary hidden md:block">
        {breadcrumb}
      </div>

      <div className="flex items-center gap-6 ml-auto">
        <div className="relative hidden sm:block">
          <Search size={16} strokeWidth={1.75} className="absolute left-3 top-1/2 -translate-y-1/2 text-tertiary" />
          <input 
            type="text" 
            placeholder="Search..." 
            className="input pl-9 h-9 w-[200px] text-body-sm rounded-full bg-surface-inset border-subtle focus:border-accent-glow"
          />
        </div>
        
        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <div className="text-body-sm text-primary font-medium">{displayName}</div>
          </div>
          <div className="w-9 h-9 rounded-full bg-surface-raised border border-subtle flex items-center justify-center text-body font-medium text-primary">
            {initial}
          </div>
        </div>
      </div>
    </header>
  );
};
