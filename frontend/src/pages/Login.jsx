import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { LogIn, Trophy } from 'lucide-react';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const user = await login(username, password);
      toast.success('Login successful!');
      if (user.role === 'admin') {
        navigate('/admin');
      } else if (user.role === 'assistant') {
        navigate('/assistant');
      } else {
        navigate('/judge');
      }
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* Left Side - Image */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-gradient-to-br from-primary to-primary-900">
        <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1635875060146-80ec95d47043?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2Njd8MHwxfHNlYXJjaHw0fHx0ZWNobm9sb2d5JTIwaGFja2F0aG9uJTIwY29kaW5nJTIwZXZlbnQlMjBtaW5pbWFsaXN0fGVufDB8fHx8MTc3MDU1ODkxMnww&ixlib=rb-4.1.0&q=85')] bg-cover bg-center opacity-20"></div>
        <div className="relative z-10 flex flex-col justify-center items-center w-full p-12 text-white">
          <Trophy className="w-20 h-20 mb-6" strokeWidth={1.5} />
          <h1 className="text-5xl font-bold mb-4 text-center">Hackathon Judging System</h1>
          <p className="text-xl text-center max-w-md opacity-90">Fair. Transparent. Efficient.</p>
        </div>
      </div>

      {/* Right Side - Login Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 bg-white">
        <div className="w-full max-w-md">
          <div className="mb-10">
            <div className="flex items-center gap-3 mb-6 lg:hidden">
              <Trophy className="w-10 h-10 text-primary" strokeWidth={1.5} />
              <h2 className="text-2xl font-bold text-primary">Hackathon Judging</h2>
            </div>
            <h2 className="text-4xl font-bold text-slate-900 mb-2">Welcome Back</h2>
            <p className="text-slate-600 text-lg">Please sign in to continue</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="username" className="text-sm font-semibold text-slate-700">
                Username
              </Label>
              <Input
                data-testid="login-username-input"
                id="username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="h-12 text-base"
                placeholder="Enter your username"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm font-semibold text-slate-700">
                Password
              </Label>
              <Input
                data-testid="login-password-input"
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="h-12 text-base"
                placeholder="Enter your password"
              />
            </div>

            <Button
              data-testid="login-submit-button"
              type="submit"
              disabled={loading}
              className="w-full h-12 text-base bg-primary hover:bg-primary-900 text-white font-semibold shadow-lg shadow-blue-900/10"
            >
              {loading ? (
                <div className="flex items-center gap-2">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  Signing in...
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <LogIn className="w-5 h-5" strokeWidth={1.5} />
                  Sign In
                </div>
              )}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}