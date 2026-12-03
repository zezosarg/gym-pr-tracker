import { Link, Slot, usePathname } from 'expo-router';
import { StyleSheet, View } from 'react-native';

export default function AppTabs() {
  const pathname = usePathname();

  return (
    <View style={styles.root}>
      <Slot />
      <View style={styles.container}>
        <View style={styles.tabBar}>
          <Link href="/" style={[styles.link, pathname === '/' && styles.selectedLink]}>
            Log & PRs
          </Link>
          <Link
            href="/history"
            style={[styles.link, pathname === '/history' && styles.selectedLink]}>
            History
          </Link>
          <Link
            href="/calendar"
            style={[styles.link, pathname === '/calendar' && styles.selectedLink]}>
            Calendar
          </Link>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    position: 'absolute',
    bottom: 0,
    width: '100%',
    alignItems: 'center',
    padding: 16,
  },
  tabBar: {
    width: '100%',
    maxWidth: 640,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 18,
    backgroundColor: '#111927',
    borderWidth: 1,
    borderColor: '#263347',
  },
  link: {
    color: '#aeb9ca',
    fontSize: 13,
    fontWeight: '700',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
    overflow: 'hidden',
  },
  selectedLink: {
    color: '#9ff3c9',
    backgroundColor: '#173328',
  },
});
