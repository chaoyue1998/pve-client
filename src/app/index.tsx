import { Login } from '@/components/login';
import { Browser } from '@/components/browser';
import { useAuth, useWorkspace } from '@/lib/workspace';

export default function Index() {
  const { login, notice } = useAuth();
  const workspace = useWorkspace();
  return workspace ? <Browser workspace={workspace} /> : <Login onLogin={login} notice={notice} />;
}
