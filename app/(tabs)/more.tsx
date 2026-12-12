import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { es } from '@/core/strings/es';
import { Button, useTheme } from '@/ui';

export default function MoreScreen() {
  const theme = useTheme();

  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: theme.colors.background }]}
      contentContainerStyle={[styles.container, { padding: theme.spacing.lg }]}
    >
      <Text
        accessibilityRole="header"
        style={[theme.typography.title1, { color: theme.colors.text }]}
      >
        {es.tabs.more}
      </Text>
      <Button
        label={es.categories.open}
        variant="secondary"
        accessibilityHint={es.categories.openHint}
        onPress={() => router.push('/categories')}
        style={{ marginTop: theme.spacing.lg }}
      />
      <Button
        label={es.recurring.open}
        variant="secondary"
        accessibilityHint={es.recurring.openHint}
        onPress={() => router.push('/recurring')}
        style={{ marginTop: theme.spacing.md }}
      />
      <Button
        label={es.account.open}
        variant="secondary"
        accessibilityHint={es.account.openHint}
        onPress={() => router.push('/account')}
        style={{ marginTop: theme.spacing.md }}
      />
      <Button
        label={es.settings.open}
        variant="secondary"
        accessibilityHint={es.settings.openHint}
        onPress={() => router.push('/settings')}
        style={{ marginTop: theme.spacing.md }}
      />
      <View style={{ marginTop: theme.spacing.lg, alignItems: 'center' }}>
        <Button
          label={es.legal.termsTitle}
          variant="text"
          accessibilityHint={es.legal.openTermsHint}
          onPress={() => router.push('/terms')}
        />
        <Button
          label={es.legal.privacyTitle}
          variant="text"
          accessibilityHint={es.legal.openPrivacyHint}
          onPress={() => router.push('/privacy')}
          style={{ marginTop: theme.spacing.xs }}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
