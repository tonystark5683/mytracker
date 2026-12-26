import { Stack } from 'expo-router';

import { Font, useMidnightPop } from '@/theme/midnight-pop';

/** Stack header in Midnight Pop colours for the pages above the tabs. */
export function ScreenHeader({ title }: { title: string }) {
  const t = useMidnightPop();
  return (
    <Stack.Screen
      options={{
        title,
        headerShown: true,
        headerBackTitle: 'Today',
        headerStyle: { backgroundColor: t.app },
        headerTintColor: t.text,
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: Font.extrabold },
      }}
    />
  );
}
