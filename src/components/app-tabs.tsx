import { NativeTabs } from 'expo-router/native-tabs';
export default function AppTabs() {
  return (
    <NativeTabs
      backgroundColor="#080d16"
      indicatorColor="#263347"
      labelStyle={{ selected: { color: '#83f0bd' } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Log & PRs</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="history">
        <NativeTabs.Trigger.Label>History</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="calendar">
        <NativeTabs.Trigger.Label>Calendar</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
