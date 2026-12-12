import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { es } from '@/core/strings/es';
import { Button, useTheme } from '@/ui';

import { AuthForm } from './AuthForm';

function leaveWelcome(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)');
}

/** Bienvenida y alta: la cuenta no se crea sin aceptar los textos legales. */
export function WelcomeScreen() {
  const { colors, spacing, radii, typography } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: spacing.lg,
          paddingBottom: spacing.xl + insets.bottom,
          gap: spacing.lg,
        }}
      >
        <View style={{ gap: spacing.sm }}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.mark, { backgroundColor: colors.surfaceAlt, borderRadius: radii.pill }]}
          >
            <Ionicons name="wallet-outline" size={28} color={colors.primary} />
          </View>
          <Text accessibilityRole="header" style={[typography.title1, { color: colors.text }]}>
            {es.welcome.title}
          </Text>
          <Text style={[typography.body, { color: colors.textMuted }]}>{es.welcome.subtitle}</Text>
        </View>
        <View style={{ gap: spacing.sm }}>
          {es.welcome.highlights.map((line) => (
            <View key={line} style={[styles.highlight, { gap: spacing.sm }]}>
              <Text
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[typography.body, { color: colors.primary }]}
              >
                •
              </Text>
              <Text style={[typography.body, styles.highlightText, { color: colors.text }]}>
                {line}
              </Text>
            </View>
          ))}
        </View>
        <AuthForm initialMode="register" showIntro={false} />
        <Button
          label={es.welcome.skip}
          variant="text"
          accessibilityHint={es.welcome.skipHint}
          onPress={leaveWelcome}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mark: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlight: { flexDirection: 'row', alignItems: 'flex-start' },
  highlightText: { flex: 1 },
});
