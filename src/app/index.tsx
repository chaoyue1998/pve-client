import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { Login } from '@/components/login';
import { Browser } from '@/components/browser';
import { promptGitHubStar } from '@/lib/github';
import { useAuth, useWorkspace } from '@/lib/workspace';

export default function Index() {
  const { login, notice } = useAuth();
  const workspace = useWorkspace();
  const takeConnectionTime = workspace?.takeConnectionTime;
  useFocusEffect(useCallback(() => {
    const time = takeConnectionTime?.();
    if (time != null) promptGitHubStar(time);
  }, [takeConnectionTime]));
  return workspace ? <Browser workspace={workspace} /> : <Login onLogin={login} notice={notice} />;
}
