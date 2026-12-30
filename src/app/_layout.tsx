import { DarkTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';

import { color } from '@/components/ui';
import { useSystemLanguage } from '@/lib/i18n';
import { useUpdateCheck } from '@/lib/updates';
import { SessionProvider } from '@/lib/workspace';

export default function Layout() {
  useSystemLanguage();
  useUpdateCheck();
  return (
    <ThemeProvider value={DarkTheme}>
      <StatusBar style="light" />
      <SessionProvider>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }} />
      </SessionProvider>
    </ThemeProvider>
  );
}
