import { Redirect } from 'expo-router';

import { Browser } from '@/components/browser';
import { NodeShell } from '@/components/node-shell';
import { useWorkspace } from '@/lib/workspace';

export default function Session() {
  const workspace = useWorkspace();
  if (!workspace?.target) return <Redirect href="/" />;
  if (workspace.target.mode === 'shell') {
    return <NodeShell node={workspace.target.node} container={workspace.target.container}
      client={workspace.client} logout={workspace.logout} />;
  }
  return <Browser workspace={workspace} target={workspace.target} />;
}
