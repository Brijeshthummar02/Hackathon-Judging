import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { LogOut, Menu, X } from 'lucide-react';
import { useState } from 'react';

const ICON_BASE = 'https://cdn-icons-png.flaticon.com/128';

// ── Premium icon set – best matching Flaticon PNGs per section ──
const navItems = [
  {
    name: 'Dashboard',
    href: '/admin',
    // Speedometer / analytics dashboard
    icon: `${ICON_BASE}/1828/1828791.png`,
  },
  {
    name: 'Teams',
    href: '/admin/teams',
    // Group of people / team
    icon: `${ICON_BASE}/1534/1534938.png`,
  },
  {
    name: 'Judges',
    href: '/admin/judges',
    // Gavel / judge
    icon: `${ICON_BASE}/3176/3176366.png`,
  },
  {
    name: 'Assistants',
    href: '/admin/assistants',
    // Headset / support assistant
    icon: `${ICON_BASE}/4436/4436481.png`,
  },
  {
    name: 'Criteria',
    href: '/admin/criteria',
    // Checklist / criteria
    icon: `${ICON_BASE}/2541/2541988.png`,
  },
  {
    name: 'Assignments',
    href: '/admin/assignments',
    // Link / assign
    icon: `${ICON_BASE}/9068/9068642.png`,
  },
  {
    name: 'Attendance',
    href: '/admin/attendance',
    // QR scan / attendance sheet
    icon: `${ICON_BASE}/2910/2910791.png`,
  },
  {
    name: 'Results',
    href: '/admin/results',
    // Trophy / award
    icon: `${ICON_BASE}/2583/2583344.png`,
  },
];

/* Decorative SVG doodle for sidebar */
const SidebarDoodle = () => (
  <svg viewBox="0 0 200 60" className="w-full opacity-25" fill="none">
    <path d="M10 30 Q 50 5, 100 30 Q 150 55, 190 30" stroke="#A5CE00" strokeWidth="2" strokeLinecap="round" fill="none" />
    <circle cx="30" cy="20" r="3" fill="#A5CE00" opacity="0.4" />
    <circle cx="170" cy="40" r="2.5" fill="#10367D" opacity="0.3" />
    <circle cx="100" cy="10" r="2" fill="#A5CE00" opacity="0.5" />
  </svg>
);

export default function AdminLayout({ children }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#FAFBFE]">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ── Sidebar ── */}
      <aside
        className={`fixed top-0 left-0 h-full w-[260px] bg-white border-r border-[#EBEBEB] z-50 
        transition-transform duration-300 flex flex-col
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0`}
      >
        {/* Logo */}
        <div className="px-6 py-5 border-b border-[#EBEBEB]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#10367D] flex items-center justify-center shadow-md shadow-[#10367D]/20">
              {/* Render icon in native colors to preserve contrast and avoid faint white-on-light rendering. */}
              <img
                src={`${ICON_BASE}/2583/2583344.png`}
                alt="Logo"
                className="w-5 h-5 object-contain"
              />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#10367D] font-heading leading-tight">HackJudge</h1>
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-[#A5CE00]" />
                <p className="text-[10px] text-[#6B7280] uppercase tracking-[0.15em] font-medium">Admin Portal</p>
              </div>
            </div>
          </div>
        </div>

        {/* Close button (mobile) */}
        <button
          className="lg:hidden absolute top-4 right-4 p-1.5 rounded-lg hover:bg-[#F3F4F6] text-[#6B7280]"
          onClick={() => setSidebarOpen(false)}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-6 space-y-0.5 overflow-y-auto">
          <p className="px-4 pb-3 text-[10px] text-[#9CA3AF] uppercase tracking-[0.15em] font-semibold">
            Navigation
          </p>
          {navItems.map((item) => {
            const isActive = location.pathname === item.href;
            return (
              <Link
                key={item.name}
                to={item.href}
                data-testid={`admin-nav-${item.name.toLowerCase()}`}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-200 group relative ${isActive
                    ? 'bg-[#10367D] text-white shadow-md shadow-[#10367D]/20'
                    : 'text-[#4B5563] hover:bg-[#F5F6FA] hover:text-[#10367D]'
                  }`}
              >
                {/*
                  ── Icon visibility fix ──
                  PROBLEM: brightness-0 invert on a coloured PNG → pure-white blob on dark bg.
                  SOLUTION: wrap the icon in a small pill that's always white/light,
                  so the coloured icon stays fully visible regardless of active state.
                  Active  → white pill on dark blue bg  → icon clearly visible
                  Inactive → light-blue pill on white bg → icon clearly visible
                */}
                <span
                  className={`w-[30px] h-[30px] rounded-lg flex items-center justify-center flex-shrink-0 transition-all duration-200 ${isActive
                      ? 'bg-white/20'           // translucent white pill → coloured icon readable on dark blue
                      : 'bg-[#F0F4FF] group-hover:bg-[#E5EDFF]'  // soft blue pill on white bg
                    }`}
                >
                  <img
                    src={item.icon}
                    alt={item.name}
                    className="w-[17px] h-[17px] object-contain"
                  // No brightness/invert filter — icon always shows its real colours inside the pill
                  />
                </span>

                <span className="flex-1 min-w-0 truncate">{item.name}</span>

                {/* Active indicator dot */}
                {isActive && (
                  <div className="w-1.5 h-1.5 rounded-full bg-[#A5CE00] flex-shrink-0 animate-pulse-soft" />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Doodle decoration */}
        <div className="px-4 pb-1">
          <SidebarDoodle />
        </div>

        {/* User section */}
        <div className="px-3 py-4 border-t border-[#EBEBEB]">
          <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-[#FAFBFE]">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#10367D] to-[#1a4a9e] flex items-center justify-center shadow-sm flex-shrink-0">
              <span className="text-xs font-bold text-white">
                {user?.username?.charAt(0).toUpperCase()}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[#111827] truncate">{user?.username}</p>
              <p className="text-[10px] text-[#9CA3AF] uppercase tracking-wider">{user?.role}</p>
            </div>
            <button
              data-testid="admin-logout-button"
              onClick={logout}
              className="p-2 rounded-lg hover:bg-white text-[#9CA3AF] hover:text-red-500 transition-all duration-200 flex-shrink-0"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </aside>

      {/* ── Main Content ── */}
      <div className="lg:pl-[260px] min-h-screen">
        {/* Mobile Header */}
        <header className="lg:hidden sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-[#EBEBEB]">
          <div className="flex items-center justify-between px-4 py-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="p-2 rounded-xl hover:bg-[#F5F6FA] text-[#4B5563] transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#10367D] flex items-center justify-center">
                <img src={`${ICON_BASE}/2583/2583344.png`} alt="Logo" className="w-4 h-4 object-contain" />
              </div>
              <span className="text-base font-bold text-[#10367D] font-heading">HackJudge</span>
            </div>
            <button
              data-testid="admin-logout-button-mobile"
              onClick={logout}
              className="p-2 rounded-xl hover:bg-red-50 text-[#9CA3AF] hover:text-red-500 transition-colors"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="p-4 sm:p-5 lg:p-8 xl:p-10 max-w-[1180px] mx-auto relative pb-8">
          {children}
        </main>
      </div>

      {/* Background decorative blobs */}
      <div className="fixed top-32 right-16 w-48 h-48 rounded-full bg-[#A5CE00]/[0.03] blur-3xl pointer-events-none" />
      <div className="fixed bottom-32 right-48 w-56 h-56 rounded-full bg-[#10367D]/[0.03] blur-3xl pointer-events-none" />
    </div>
  );
}