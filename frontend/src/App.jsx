import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { Analytics } from '@vercel/analytics/react';
import { lazy, Suspense, Component } from 'react';
import { AuthProvider, useAuth } from '@/context/AuthContext.jsx';
import '@/index.css';
import '@/App.css';

// Lazy load page components for better code splitting and performance
const Login = lazy(() => import('@/pages/Login'));
const AdminDashboard = lazy(() => import('@/pages/admin/Dashboard'));
const JudgeManagement = lazy(() => import('@/pages/admin/JudgeManagement'));
const AssistantManagement = lazy(() => import('@/pages/admin/AssistantManagement'));
const TeamManagement = lazy(() => import('@/pages/admin/TeamManagement'));
const CriteriaManagement = lazy(() => import('@/pages/admin/CriteriaManagement'));
const AssignmentManagement = lazy(() => import('@/pages/admin/AssignmentManagement'));
const AttendanceImport = lazy(() => import('@/pages/admin/AttendanceImport'));
const Results = lazy(() => import('@/pages/admin/Results'));
const JudgeDashboard = lazy(() => import('@/pages/judge/Dashboard'));
const TeamScoring = lazy(() => import('@/pages/judge/TeamScoring'));
const AssistantDashboard = lazy(() => import('@/pages/assistant/Dashboard'));

// Loading fallback component
function PageLoader() {
    return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAFBFE]">
            <div className="flex flex-col items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-[#10367D] flex items-center justify-center animate-pulse">
                    <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5">
                        <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z" fill="white" />
                    </svg>
                </div>
                <p className="text-[#9CA3AF] text-sm font-medium">Loading...</p>
            </div>
        </div>
    );
}

// Error Boundary for catching component errors
class ErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }

    componentDidCatch(error, errorInfo) {
        console.error('Error caught by boundary:', error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="min-h-screen flex items-center justify-center bg-[#FAFBFE]">
                    <div className="text-center p-8 max-w-md">
                        <div className="w-16 h-16 mx-auto mb-4 rounded-xl bg-red-100 flex items-center justify-center">
                            <svg className="w-8 h-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                            </svg>
                        </div>
                        <h2 className="text-xl font-bold text-[#111827] mb-2">Something went wrong</h2>
                        <p className="text-[#6B7280] text-sm mb-4">An error occurred while loading this page.</p>
                        <button
                            onClick={() => window.location.reload()}
                            className="bg-[#10367D] text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-[#0d2d6b] transition-colors"
                        >
                            Reload Page
                        </button>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}

function PrivateRoute({ children, allowedRole }) {
    const { user, loading } = useAuth();

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-[#FAFBFE]">
                <div className="flex flex-col items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-[#10367D] flex items-center justify-center animate-pulse">
                        <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5">
                            <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z" fill="white" />
                        </svg>
                    </div>
                    <p className="text-[#9CA3AF] text-sm font-medium">Loading...</p>
                </div>
            </div>
        );
    }

    if (!user) {
        return <Navigate to="/login" />;
    }

    if (allowedRole && user.role !== allowedRole) {
        if (user.role === 'admin') return <Navigate to="/admin" />;
        if (user.role === 'judge') return <Navigate to="/judge" />;
        if (user.role === 'assistant') return <Navigate to="/assistant" />;
        return <Navigate to="/login" />;
    }

    return children;
}

function App() {
    return (
        <ErrorBoundary>
            <AuthProvider>
                <BrowserRouter>
                    <Suspense fallback={<PageLoader />}>
                        <Routes>
                            <Route path="/login" element={<Login />} />
                            <Route path="/" element={<Navigate to="/login" />} />

                            {/* Admin Routes */}
                            <Route path="/admin" element={<PrivateRoute allowedRole="admin"><AdminDashboard /></PrivateRoute>} />
                            <Route path="/admin/judges" element={<PrivateRoute allowedRole="admin"><JudgeManagement /></PrivateRoute>} />
                            <Route path="/admin/assistants" element={<PrivateRoute allowedRole="admin"><AssistantManagement /></PrivateRoute>} />
                            <Route path="/admin/teams" element={<PrivateRoute allowedRole="admin"><TeamManagement /></PrivateRoute>} />
                            <Route path="/admin/criteria" element={<PrivateRoute allowedRole="admin"><CriteriaManagement /></PrivateRoute>} />
                            <Route path="/admin/assignments" element={<PrivateRoute allowedRole="admin"><AssignmentManagement /></PrivateRoute>} />
                            <Route path="/admin/attendance" element={<PrivateRoute allowedRole="admin"><AttendanceImport /></PrivateRoute>} />
                            <Route path="/admin/results" element={<PrivateRoute allowedRole="admin"><Results /></PrivateRoute>} />

                            {/* Judge Routes */}
                            <Route path="/judge" element={<PrivateRoute allowedRole="judge"><JudgeDashboard /></PrivateRoute>} />
                            <Route path="/judge/team/:teamId" element={<PrivateRoute allowedRole="judge"><TeamScoring /></PrivateRoute>} />

                            {/* Assistant Routes */}
                            <Route path="/assistant" element={<PrivateRoute allowedRole="assistant"><AssistantDashboard /></PrivateRoute>} />
                        </Routes>
                    </Suspense>
                    <Toaster richColors position="top-right" />
                    <Analytics />
                </BrowserRouter>
            </AuthProvider>
        </ErrorBoundary>
    );
}

export default App;
