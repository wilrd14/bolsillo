import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  LEGAL_LOCALES,
  legalBundle,
  type LegalDocumentKind,
  type LegalLocale,
} from '@/core/strings/legal-documents';
import { es } from '@/core/strings/es';
import { MIN_TOUCH_TARGET, useTheme } from '@/ui';

export interface LegalDocumentScreenProps {
  readonly kind: LegalDocumentKind;
}

const LOCALE_LABEL: Record<LegalLocale, string> = {
  es: es.legal.spanish,
  en: es.legal.english,
};

/** Texto legal largo, con cambio de idioma y encabezados para el lector de pantalla. */
export function LegalDocumentScreen({ kind }: LegalDocumentScreenProps) {
  const { colors, spacing, radii, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const [locale, setLocale] = useState<LegalLocale>('es');
  const bundle = legalBundle(locale);
  const document = bundle[kind];

  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: colors.background }]}
      contentContainerStyle={{
        padding: spacing.lg,
        paddingBottom: spacing.xl + insets.bottom,
        gap: spacing.lg,
      }}
    >
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={es.legal.language}
        style={[styles.locales, { gap: spacing.sm }]}
      >
        {LEGAL_LOCALES.map((id) => {
          const selected = id === locale;
          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityLabel={LOCALE_LABEL[id]}
              accessibilityState={{ selected }}
              onPress={() => setLocale(id)}
              style={[
                styles.locale,
                {
                  minHeight: MIN_TOUCH_TARGET,
                  borderRadius: radii.md,
                  borderColor: selected ? colors.primary : colors.border,
                  backgroundColor: colors.surface,
                  paddingHorizontal: spacing.md,
                },
              ]}
            >
              <Text
                style={[typography.bodyMedium, { color: selected ? colors.primary : colors.text }]}
              >
                {LOCALE_LABEL[id]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={{ gap: spacing.sm }}>
        <Text accessibilityRole="header" style={[typography.title1, { color: colors.text }]}>
          {document.title}
        </Text>
        <Text style={[typography.label, { color: colors.textMuted }]}>{bundle.versionLabel}</Text>
        <Text style={[typography.body, { color: colors.textMuted }]}>{document.summary}</Text>
      </View>

      {document.sections.map((section) => (
        <View key={section.id} style={{ gap: spacing.sm }}>
          <Text accessibilityRole="header" style={[typography.title2, { color: colors.text }]}>
            {section.heading}
          </Text>
          {section.paragraphs.map((paragraph) => (
            <Text key={paragraph} style={[typography.body, { color: colors.text }]}>
              {paragraph}
            </Text>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  locales: { flexDirection: 'row' },
  locale: {
    flex: 1,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
