import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { formatMoney } from '@/core/money';
import { es } from '@/core/strings/es';
import { Button, ConfirmDialog, MIN_TOUCH_TARGET, useTheme } from '@/ui';

import { parseRate, previewConversion } from '../model/conversion-preview';
import { useSuggestedRate } from '../model/use-suggested-rate';

const LOCALE = 'es-DO';
const DIVISA_URL = 'https://divisa.do';

interface ConversionPanelProps {
  readonly from: string;
  readonly to: string;
  /** Aviso de lo que se convertirá; por defecto, todos los importes guardados. */
  readonly warning?: string;
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: (rate: string) => void;
}

/** Pide la tasa manual, muestra un ejemplo y exige confirmación antes de convertir. */
export function ConversionPanel({
  from,
  to,
  warning = es.settings.convertWarning,
  busy,
  onCancel,
  onConfirm,
}: ConversionPanelProps) {
  const { colors, spacing, typography, radii } = useTheme();
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const suggestion = useSuggestedRate(from, to);
  const rate = parseRate(text);
  const example = rate ? previewConversion(from, to, rate) : null;

  return (
    <View
      style={{
        gap: spacing.sm,
        padding: spacing.md,
        borderRadius: radii.card,
        backgroundColor: colors.surfaceAlt,
      }}
    >
      <Text accessibilityRole="header" style={[typography.bodyMedium, { color: colors.text }]}>
        {es.settings.rateTitle(from, to)}
      </Text>
      <TextInput
        testID="rate-input"
        value={text}
        onChangeText={(value) => {
          setText(value);
          setInvalid(false);
        }}
        editable={!busy}
        keyboardType="decimal-pad"
        accessibilityLabel={es.settings.rateLabel}
        accessibilityHint={es.settings.rateHint}
        placeholderTextColor={colors.textMuted}
        style={[
          typography.body,
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.surface,
            borderColor: invalid ? colors.danger : colors.border,
            borderRadius: radii.input,
            paddingHorizontal: spacing.md,
          },
        ]}
      />
      {suggestion ? (
        <View style={{ gap: spacing.xs }}>
          <Button
            label={suggestion.label}
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setText(suggestion.rate);
              setInvalid(false);
            }}
          />
          <Text style={[typography.secondary, { color: colors.textMuted }]}>
            {es.settings.suggestedNotice}
          </Text>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={es.settings.attribution}
            accessibilityHint={es.settings.attributionHint}
            onPress={() => void Linking.openURL(DIVISA_URL).catch(() => undefined)}
            style={styles.link}
          >
            <Text style={[typography.secondaryMedium, { color: colors.primary }]}>
              {es.settings.attribution}
            </Text>
          </Pressable>
        </View>
      ) : null}
      {invalid ? (
        <Text accessibilityRole="alert" style={[typography.secondary, { color: colors.danger }]}>
          {es.settings.rateInvalid}
        </Text>
      ) : null}
      {example ? (
        <Text style={[typography.secondary, { color: colors.textMuted }]}>
          {`${es.settings.example(from, to)}: ${formatMoney(example.fromMinor, from, LOCALE)} → ${formatMoney(example.toMinor, to, LOCALE)}`}
        </Text>
      ) : null}
      <Text style={[typography.secondary, { color: colors.textMuted }]}>{warning}</Text>
      <View style={[styles.actions, { gap: spacing.sm }]}>
        <Button label={es.actions.cancel} variant="secondary" disabled={busy} onPress={onCancel} />
        <Button
          label={busy ? es.settings.converting : es.settings.convert}
          loading={busy}
          disabled={busy}
          onPress={() => (rate ? setConfirming(true) : setInvalid(true))}
        />
      </View>
      <ConfirmDialog
        visible={confirming}
        variant="destructive"
        title={es.settings.convertTitle}
        message={warning}
        confirmLabel={es.settings.convertConfirm}
        cancelLabel={es.actions.cancel}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          if (rate) onConfirm(rate);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: MIN_TOUCH_TARGET, borderWidth: 1 },
  link: { minHeight: MIN_TOUCH_TARGET, justifyContent: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end' },
});
