import { useEffect, useRef, useState } from 'react';
import { Tabs, usePathname } from 'expo-router';
import { TabBarIcon, useTabBarStyle } from '@wag/ui-mobile';

// Icons and ordering follow the prototype's C_TABS: Home, Store, Bookings, Pets, Account.
export default function TabsLayout() {
  const tabBarStyle = useTabBarStyle();
  // The tab last looked at: a page opened on top of it is not a change of tab, so the icon must not react.
  const now = usePathname();
  const last = useRef(now);
  if (/^\/(home|store|bookings|pets|account)$/.test(now)) last.current = now;
  const path = last.current;
  // Once Home has arrived and been still for a moment.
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
        // No fade between tabs: it would pass through an empty page. The other tabs are made ready instead, so each is
        // simply there when it is tapped.
        lazy: !prepared,
      }}
    >
      <Tabs.Screen name="home" options={{ tabBarIcon: ({ focused }) => <TabBarIcon name="home" label="Home" focused={focused} open={path === '/home'} /> }} />
      <Tabs.Screen name="store" options={{ tabBarIcon: ({ focused }) => <TabBarIcon name="bag" label="Store" focused={focused} open={path === '/store'} /> }} />
      <Tabs.Screen name="bookings" options={{ tabBarIcon: ({ focused }) => <TabBarIcon name="cal" label="Bookings" focused={focused} open={path === '/bookings'} /> }} />
      <Tabs.Screen name="pets" options={{ tabBarIcon: ({ focused }) => <TabBarIcon name="paw" label="Pets" focused={focused} open={path === '/pets'} /> }} />
      <Tabs.Screen name="account" options={{ tabBarIcon: ({ focused }) => <TabBarIcon name="user" label="Account" focused={focused} open={path === '/account'} /> }} />
    </Tabs>
  );
}
