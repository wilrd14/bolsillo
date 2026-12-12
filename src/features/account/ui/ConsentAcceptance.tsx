import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { es } from '@/core/strings/es';
import { MIN_TOUCH_TARGET, useTheme } from '@/ui';

export interface ConsentAcceptanceProps {
  readonly accepted: boolean;
  readonly onChange: (accepted: boolean) => void;
  readonly error: string | null;
}

/** Casilla de aceptación con enlaces a los textos legales. El alta no sigue sin ella. */
export function ConsentAcceptance({ accepted, onChange, error }: ConsentAcceptanceProps) {
  const { colors, spacing, radii, typography } = useTheme();
  const label = `${es.account.consentLead} ${es.legal.termsTitle} ${es.account.consentAnd} ${es.legal.privacyTitle}`;

  return (
    <View style={{ gap: spacing.xs }}>
      <Text style={[typography.secondary, { color: colors.textMuted }]}>
        {es.account.ageNotice}
      </Text>
      <View style={[styles.row, { gap: spacing.sm }]}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={label}
          accessibilityState={{ checked: accepted }}
          onPress={() => onChange(!accepted)}
          style={styles.hit}
        >
          <View
            style={[
              styles.box,
              {
                width: spacing.xl,
                height: spacing.xl,
                borderRadius: radii.sm,
                borderColor: accepted ? colors.primary : colors.border,
                backgroundColor: accepted ? colors.primary : colors.surface,
              },
            ]}
          >
            {accepted ? (
              <Text style={[typography.label, { color: colors.onPrimary }]}>✓</Text>
            ) : null}
          </View>
        </Pressable>
        <View style={styles.copy}>
          <Text style={[typography.secondary, { color: colors.text }]}>
            {es.account.consentLead}{' '}
          </Text>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={es.legal.termsTitle}
            onPress={() => router.push('/terms')}
            style={styles.linkHit}
          >
            <Text style={[typography.secondaryMedium, styles.link, { color: colors.primary }]}>
              {es.legal.termsTitle}
            </Text>
          </Pressable>
          <Text style={[typography.secondary, { color: colors.text }]}>
            {' '}
            {es.account.consentAnd}{' '}
          </Text>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={es.legal.privacyTitle}
            onPress={() => router.push('/privacy')}
            style={styles.linkHit}
          >
            <Text style={[typography.secondaryMedium, styles.link, { color: colors.primary }]}>
              {es.legal.privacyTitle}
            </Text>
          </Pressable>
        </View>
      </View>
      {accepted ? null : (
        <Text style={[typography.secondary, { color: colors.textMuted }]}>
          {es.account.consentHint}
        </Text>
      )}
      {error ? (
        <Text accessibilityRole="alert" style={[typography.label, { color: colors.danger }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  hit: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  box: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  linkHit: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
  },
  link: { textDecorationLine: 'underline' },
});
