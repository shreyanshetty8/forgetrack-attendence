import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export const AppShell = () => {
  return (
    <div className="flex min-h-screen bg-canvas">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 app-main">
        <TopBar />
        <main className="flex-1 p-6 lg:p-12 relative z-10 pt-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
