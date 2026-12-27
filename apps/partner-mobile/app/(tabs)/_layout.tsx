import { useEffect, useRef, useState } from 'react';
import { Tabs, usePathname } from 'expo-router';
import { TabBarIcon, useTabBarStyle } from '@wag/ui-mobile';

// Tabs, icons and order match the prototype's P_TABS exactly.
export default function PartnerTabsLayout() {
  const tabBarStyle = useTabBarStyle();
  // The tab last looked at: a page opened on top of it is not a change of tab, so the icon must not react.
  const now = usePathname();
  const last = useRef(now);
  if (/^\/(jobs|schedule|store|earnings|account)$/.test(now)) last.current = now;
  const path = last.current;
  // Once the jobs have arrived and been still for a moment.
  const [prepared, setPrepared] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setPrepared(true), 2500);
    return () => clearTimeout(t);
  }, []);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle,
        // With the keyboard open the bar is hidden, so it can't float above the keyboard or leave a gap behind it.
        tabBarHideOnKeyboard: true,
        // The other tabs are made ready beforehand, so each is simply there when it is tapped.
        lazy: !prepared,
      }}
    >
      <Tabs.Screen name="jobs" options={{ tabBarIcon: ({ focused }) => <TabBarIcon name="brief" label="Jobs" focused={focused} open={path === '/jobs'} /> }} />
      <Tabs.Screen name="schedule" options={{ tabBarIcon: ({ focused }) => <TabBarIcon name="cal" label="Schedule" focused={focused} open={path === '/schedule'} /> }} />
      <Tabs.Screen name="store" options={{ tabBarIcon: ({ focused }) => <TabBarIcon name="bag" label="Store" focused={focused} open={path === '/store'} /> }} />
      <Tabs.Screen name="earnings" options={{ tabBarIcon: ({ focused }) => <TabBarIcon name="wallet" label="Earnings" focused={focused} open={path === '/earnings'} /> }} />
      <Tabs.Screen name="account" options={{ tabBarIcon: ({ focused }) => <TabBarIcon name="user" label="Account" focused={focused} open={path === '/account'} /> }} />
    </Tabs>
  );
}
