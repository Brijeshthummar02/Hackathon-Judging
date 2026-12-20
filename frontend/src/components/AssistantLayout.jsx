import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { LogOut, ClipboardCheck } from 'lucide-react';

const ICON_BASE = 'https://cdn-icons-png.flaticon.com/128';

export default function AssistantLayout({ children }) {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-[#FAFBFE] relative overflow-x-hidden">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-[#EBEBEB]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            {/* Left: Logo */}
            <Link to="/assistant" className="flex items-center gap-3 group">
              <div className="w-9 h-9 rounded-xl bg-[#A5CE00] flex items-center justify-center shadow-md shadow-[#A5CE00]/30 group-hover:shadow-lg transition-shadow">
                <ClipboardCheck className="w-[18px] h-[18px] text-white" strokeWidth={2} />
              </div>
              <div>
                <h1 className="text-base font-bold text-[#10367D] font-heading leading-tight">HackJudge</h1>
                <div className="flex items-center gap-1.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#A5CE00]" />
                  <p className="text-[9px] text-[#9CA3AF] uppercase tracking-[0.15em] font-medium">Assistant Portal</p>
                </div>
              </div>
            </Link>

            {/* Right: User info + Logout */}
            <div className="flex items-center gap-3">
              <div className="hidden sm:flex items-center gap-3 px-3 py-1.5 rounded-xl bg-[#F5F6FA]">
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#A5CE00] to-[#8ab800] flex items-center justify-center">
                  <span className="text-[10px] font-bold text-white">
                    {user?.username?.charAt(0).toUpperCase()}
                  </span>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#111827]">{user?.username}</p>
                  <p className="text-[9px] text-[#9CA3AF] uppercase tracking-wider">assistant</p>
                </div>
              </div>
              <button
                data-testid="assistant-logout-button"
                onClick={logout}
                className="p-2 rounded-xl hover:bg-red-50 text-[#9CA3AF] hover:text-red-500 transition-all duration-200"
                title="Sign out"
              >
                <LogOut className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Content */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 relative safe-area-bottom">
        <main>{children}</main>
      </div>

      {/* Background decorative blobs */}
      <div className="fixed top-40 right-10 w-44 h-44 rounded-full bg-[#A5CE00]/[0.04] blur-3xl pointer-events-none" />
      <div className="fixed bottom-20 left-10 w-52 h-52 rounded-full bg-[#10367D]/[0.03] blur-3xl pointer-events-none" />

      {/* Decorative doodle at bottom */}
      <div className="fixed bottom-0 left-0 right-0 pointer-events-none opacity-[0.03] overflow-hidden">
        <svg viewBox="0 0 1440 60" fill="none" className="w-full">
          <path d="M0 30 Q 180 5, 360 30 Q 540 55, 720 30 Q 900 5, 1080 30 Q 1260 55, 1440 30" stroke="#A5CE00" strokeWidth="2" />
        </svg>
      </div>
    </div>
  );
}
