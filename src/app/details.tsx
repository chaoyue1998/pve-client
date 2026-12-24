import { Redirect } from 'expo-router';

import { Browser } from '@/components/browser';
import { useWorkspace } from '@/lib/workspace';

export default function Details() {
  const workspace = useWorkspace();
  if (!workspace?.selected) return <Redirect href="/" />;
  return <Browser workspace={workspace} detail={workspace.selected} />;
}
