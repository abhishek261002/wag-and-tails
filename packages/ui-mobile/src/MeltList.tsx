import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Appear, Loaded } from '@wag/ui-mobile';

/**
 * `Loaded` for a part that fills the screen, such as a FlatList: the placeholder melts away on top while the content
 * fades in underneath. If the content is ready from the start it is simply there.
 */
export function MeltList({ ready, placeholder, children }: { ready: boolean; placeholder: React.ReactNode; children: React.ReactNode }) {
  const [atOnce] = useState(ready);
  return (
    <View style={styles.fill}>
      {ready && (atOnce ? children : <Appear rise={0} style={styles.fill}>{children}</Appear>)}
      {!atOnce && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Loaded ready={ready} placeholder={placeholder}>{null}</Loaded>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
