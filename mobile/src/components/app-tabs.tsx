import { NativeTabs } from 'expo-router/native-tabs';
import { Font, useMidnightPop } from '@/theme/midnight-pop';

export default function AppTabs() {
  // Midnight Pop: active tab in the accent (lime at night, violet by day), others muted.
  const t = useMidnightPop();

  return (
    <NativeTabs
      backgroundColor={t.app}
      indicatorColor={t.card2}
      tintColor={t.accent}
      iconColor={{ default: t.mute, selected: t.accent }}
      labelStyle={{
        default: { color: t.mute, fontFamily: Font.semibold },
        selected: { color: t.text, fontFamily: Font.bold },
      }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/home.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="band-lab">
        <NativeTabs.Trigger.Label>Band</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/explore.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
