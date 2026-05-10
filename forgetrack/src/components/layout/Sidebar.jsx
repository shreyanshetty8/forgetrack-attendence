import { NavLink } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import {
  LayoutDashboard,
  CheckSquare,
  Users,
  BookOpen,
  Upload,
  UserCheck,
  Calendar,
  LogOut,
  ChevronLeft
} from 'lucide-react';

export const Sidebar = () => {
  const { role, user, signOut } = useAuth();
  const displayName = user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'User';

  const mentorNav = [
    {
      label: 'Overview', items: [
        { to: '/dashboard', icon: LayoutDashboard, text: 'Dashboard' }
      ]
    },
    {
      label: 'Activity', items: [
        { to: '/attendance', icon: CheckSquare, text: 'Mark Attendance' },
        { to: '/history', icon: Users, text: 'Student History' },
        { to: '/students', icon: Users, text: 'Manage Students' },
        { to: '/materials', icon: BookOpen, text: 'Materials' },
      ]
    },
    {
      label: 'Data', items: [
        { to: '/upload', icon: Upload, text: 'Upload CSV' }
      ]
    }
  ];

  const studentNav = [
    {
      label: 'Overview', items: [
        { to: '/me/attendance', icon: UserCheck, text: 'My Attendance' },
        { to: '/me/upcoming', icon: Calendar, text: 'Upcoming' },
        { to: '/me/materials', icon: BookOpen, text: 'Materials' },
      ]
    }
  ];

  const navGroups = role === 'mentor' ? mentorNav : studentNav;

  return (
    <aside className="w-[260px] hidden md:flex flex-col bg-canvas border-r border-subtle min-h-screen relative z-10">
      {/* Header */}
      <div className="flex items-center justify-between p-6 h-[88px] border-b border-subtle">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-accent-glow flex items-center justify-center text-primary font-display font-bold">F</div>
          <span className="font-display font-bold text-lg tracking-tight">ForgeTrack</span>
        </div>
        <button className="text-tertiary hover:text-primary transition-colors">
          <ChevronLeft size={20} strokeWidth={1.75} />
        </button>
      </div>

      {/* Welcome Block */}
      <div className="p-6 border-b border-subtle">
        <h3 className="text-body font-medium text-primary mb-1 truncate">Welcome Back, {displayName}</h3>
        <p className="text-caption text-tertiary">Logged in as {role}</p>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto p-4 space-y-6">
        {navGroups.map((group, idx) => (
          <div key={idx}>
            <div className="text-label text-tertiary mb-3 px-2">{group.label}</div>
            <div className="space-y-1">
              {group.items.map((item, itemIdx) => (
                <NavLink
                  key={itemIdx}
                  to={item.to}
                  className={({ isActive }) => `
                    flex items-center gap-3 px-3 py-2.5 rounded-lg text-body transition-colors
                    ${isActive
                      ? 'bg-surface-raised text-primary shadow-[inset_2px_0_0_0_var(--accent-glow)]'
                      : 'text-secondary hover:bg-surface hover:text-primary'
                    }
                  `}
                >
                  <item.icon size={20} strokeWidth={1.75} className="shrink-0" />
                  <span>{item.text}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}

        <div>
          <div className="text-label text-tertiary mb-3 px-2">Account</div>
          <button
            onClick={signOut}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-body text-secondary hover:bg-surface hover:text-primary transition-colors"
          >
            <LogOut size={20} strokeWidth={1.75} className="shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </nav>
    </aside>
  );
};
