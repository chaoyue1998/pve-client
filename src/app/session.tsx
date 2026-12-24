import { Redirect } from 'expo-router';

import { Browser } from '@/components/browser';
import { useWorkspace } from '@/lib/workspace';

export default function Session() {
  const workspace = useWorkspace();
  if (!workspace?.target) return <Redirect href="/" />;
  return <Browser workspace={workspace} target={workspace.target} />;
}
