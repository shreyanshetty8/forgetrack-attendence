import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { RoleGuard } from './components/auth/RoleGuard';
import { AppShell } from './components/layout/AppShell';
import { Login } from './pages/Login';
import { Forbidden } from './pages/Forbidden';
import { ChangePassword } from './pages/ChangePassword';

// Mentor Pages
import { Dashboard } from './pages/Mentor/Dashboard';
import { MarkAttendance } from './pages/Mentor/MarkAttendance';
import { StudentHistory } from './pages/Mentor/StudentHistory';
import { MaterialsLibrary } from './pages/Mentor/MaterialsLibrary';
import { CSVUpload } from './pages/Mentor/CSVUpload';
import { ManageStudents } from './pages/Mentor/ManageStudents';

// Student Pages
import { MyAttendance } from './pages/Student/MyAttendance';
import { UpcomingSessions } from './pages/Student/UpcomingSessions';

// Dummy component to verify routing works before we build Phase 3
const Placeholder = ({ title }) => (
  <div className="card h-64 flex items-center justify-center">
    <div className="text-center">
      <h1 className="text-display-sm text-primary mb-2">{title}</h1>
      <p className="text-secondary">This page will be built in the next phase.</p>
    </div>
  </div>
);

// Root redirect based on role
const RootRedirect = () => {
  const { role, user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={role === 'mentor' ? '/dashboard' : '/me/attendance'} replace />;
};

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/403" element={<Forbidden />} />
      <Route path="/" element={<RootRedirect />} />

      {/* Mentor Routes */}
      <Route element={<RoleGuard allowedRoles={['mentor']} />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/attendance" element={<MarkAttendance />} />
          <Route path="/history" element={<StudentHistory />} />
          <Route path="/materials" element={<MaterialsLibrary />} />
          <Route path="/students" element={<ManageStudents />} />
          <Route path="/upload" element={<CSVUpload />} />
        </Route>
      </Route>

      {/* Student Routes */}
      <Route element={<RoleGuard allowedRoles={['student']} />}>
        <Route path="/change-password" element={<ChangePassword />} />
        <Route element={<AppShell />}>
          <Route path="/me/attendance" element={<MyAttendance />} />
          <Route path="/me/upcoming" element={<UpcomingSessions />} />
          <Route path="/me/materials" element={<MaterialsLibrary readOnly />} />
        </Route>
      </Route>

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
