import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { es } from '@/core/strings/es';
import { Banner, Button, ConfirmDialog, MIN_TOUCH_TARGET, useTheme } from '@/ui';

import { useSettings } from '../model/settings-provider';
import { useForeignCurrencies } from '../model/use-foreign-currencies';
import { ConversionPanel } from './ConversionPanel';
import { CURRENCY_CODES, type CurrencyCode, type ThemePreference } from '../service/settings';

const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'system', label: es.settings.themeSystem },
  { value: 'light', label: es.settings.themeLight },
  { value: 'dark', label: es.settings.themeDark },
];

interface OptionRowProps {
  readonly label: string;
  readonly selected: boolean;
  readonly onPress: () => void;
  readonly testID: string;
}

/** Fila de selección única (rol radio) con objetivo táctil de 44 pt. */
function OptionRow({ label, selected, onPress, testID }: OptionRowProps) {
  const { colors, spacing, typography } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.row, { minHeight: MIN_TOUCH_TARGET, paddingHorizontal: spacing.md }]}
    >
      <Text style={[typography.body, styles.rowLabel, { color: colors.text }]}>{label}</Text>
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[typography.bodyMedium, { color: colors.primary }]}
      >
        {selected ? '✓' : ''}
      </Text>
    </Pressable>
  );
}

/** Ajustes (Brief §12.10): moneda, tema y borrado de datos. El título lo pone el encabezado. */
export function SettingsScreen() {
  const { colors, spacing, typography, cardElevation, radii } = useTheme();
  const settings = useSettings();
  const insets = useSafeAreaInsets();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<CurrencyCode | null>(null);
  const [converting, setConverting] = useState(false);
  const [foreignTarget, setForeignTarget] = useState<string | null>(null);
  const foreign = useForeignCurrencies();
  const { refresh } = foreign;

  // Recarga el aviso al abrir y cada vez que cambia la moneda de la instalación.
  useEffect(() => {
    void refresh();
  }, [refresh, settings.currency]);

  const run = async (action: Promise<boolean>) => {
    setFailed(!(await action));
  };

  const card = [
    cardElevation,
    { backgroundColor: colors.surface, borderRadius: radii.card, paddingVertical: spacing.sm },
  ];

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{
        padding: spacing.lg,
        paddingBottom: spacing.lg + insets.bottom,
        gap: spacing.lg,
      }}
    >
      {failed ? <Banner message={es.recoverableError} variant="error" /> : null}

      <View style={{ gap: spacing.sm }}>
        <Text accessibilityRole="header" style={[typography.title2, { color: colors.text }]}>
          {es.settings.currencyTitle}
        </Text>
        <View accessibilityRole="radiogroup" style={card}>
          {CURRENCY_CODES.map((code) => (
            <OptionRow
              key={code}
              testID={`currency-${code}`}
              label={`${code} · ${es.settings.currencies[code]}`}
              selected={settings.currency === code}
              onPress={() => setTarget(code === settings.currency ? null : code)}
            />
          ))}
        </View>
        {target ? (
          <ConversionPanel
            key={target}
            from={settings.currency}
            to={target}
            busy={converting}
            onCancel={() => setTarget(null)}
            onConfirm={async (rate) => {
              setConverting(true);
              const ok = await settings.convertTo(target, rate);
              setFailed(!ok);
              setConverting(false);
              if (ok) setTarget(null);
            }}
          />
        ) : null}
        {foreign.items.map((item) => (
          <View key={item.currency} style={{ gap: spacing.sm }}>
            <Banner
              variant="warning"
              message={es.settings.foreignNotice(item.count, item.currency, settings.currency)}
              actionLabel={es.settings.foreignAction(item.currency)}
              onAction={() => setForeignTarget(item.currency)}
            />
            {foreignTarget === item.currency ? (
              <ConversionPanel
                key={item.currency}
                from={item.currency}
                to={settings.currency}
                warning={es.settings.foreignWarning(item.count, item.currency, settings.currency)}
                busy={converting}
                onCancel={() => setForeignTarget(null)}
                onConfirm={async (rate) => {
                  setConverting(true);
                  const ok = await foreign.convert(item.currency, rate);
                  setFailed(!ok);
                  setConverting(false);
                  if (ok) setForeignTarget(null);
                }}
              />
            ) : null}
          </View>
        ))}
      </View>

      <View style={{ gap: spacing.sm }}>
        <Text accessibilityRole="header" style={[typography.title2, { color: colors.text }]}>
          {es.settings.themeTitle}
        </Text>
        <View accessibilityRole="radiogroup" style={card}>
          {THEME_OPTIONS.map((option) => (
            <OptionRow
              key={option.value}
              testID={`theme-${option.value}`}
              label={option.label}
              selected={settings.theme === option.value}
              onPress={() => run(settings.setTheme(option.value))}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: spacing.sm }}>
        <Text accessibilityRole="header" style={[typography.title2, { color: colors.text }]}>
          {es.settings.dataTitle}
        </Text>
        <Button
          label={es.settings.wipe}
          variant="danger"
          accessibilityHint={es.settings.wipeHint}
          onPress={() => setConfirming(true)}
        />
      </View>

      <ConfirmDialog
        visible={confirming}
        variant="destructive"
        title={es.settings.wipeTitle}
        message={es.settings.wipeMessage}
        confirmLabel={es.settings.wipeConfirm}
        cancelLabel={es.actions.cancel}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          run(settings.eraseData());
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowLabel: { flex: 1 },
});
