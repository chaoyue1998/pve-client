import { Redirect } from 'expo-router';

import { Hosts } from '@/components/hosts';
import { useWorkspace } from '@/lib/workspace';

export default function HostsScreen() {
  const workspace = useWorkspace();
  if (!workspace) return <Redirect href="/" />;
  return <Hosts client={workspace.client} logout={workspace.logout} openShell={workspace.openShell} />;
}
