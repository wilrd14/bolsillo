import { useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatDisplayDate, toDateKey } from '@/core/dates';
import { formatMoney } from '@/core/money';
import { es } from '@/core/strings/es';
import { useCurrency } from '@/features/settings';
import {
  AmountInput,
  Banner,
  Button,
  CategoryChip,
  ConfirmDialog,
  DateField,
  EmptyState,
  MIN_TOUCH_TARGET,
  useTheme,
} from '@/ui';
import type { RecurringRule } from '../data/recurring-repository';
import { LOCALE, REMIND_OPTIONS, useRecurring, type RuleDraft } from '../model/use-recurring';

const KINDS = [
  { value: 'expense', label: es.capture.kindExpense },
  { value: 'income', label: es.capture.kindIncome },
] as const;
const FREQUENCIES = ['weekly', 'monthly', 'yearly'] as const;

function emptyDraft(): RuleDraft {
  return {
    kind: 'expense',
    amount_minor: 0,
    category_id: '',
    frequency: 'monthly',
    next_due: toDateKey(new Date()),
    remind_days_before: 0,
  };
}

/** Pantalla de recurrentes (Brief §12.8): lista de reglas y formulario en modal. */
export function RecurringScreen() {
  const { colors, spacing, radii, typography } = useTheme();
  const vm = useRecurring();
  const currency = useCurrency();
  const insets = useSafeAreaInsets();
  // editing: null = cerrado, 'new' = alta, RecurringRule = edición.
  const [editing, setEditing] = useState<RecurringRule | 'new' | null>(null);
  const [draft, setDraft] = useState<RuleDraft>(emptyDraft);
  const [error, setError] = useState<'amount' | 'category' | null>(null);
  const [toDelete, setToDelete] = useState<RecurringRule | null>(null);

  const categoryName = (id: string) => vm.categories.find((c) => c.id === id)?.name ?? '';
  const options = vm.categories.filter((c) => c.kind === draft.kind && !c.archived);

  const openForm = (target: RecurringRule | 'new') => {
    setDraft(
      target === 'new'
        ? emptyDraft()
        : {
            kind: target.kind,
            amount_minor: target.amount_minor,
            category_id: target.category_id,
            frequency: target.frequency,
            next_due: target.next_due,
            remind_days_before: target.remind_days_before,
          },
    );
    setError(null);
    vm.clearSaveError();
    setEditing(target);
  };

  const submit = async () => {
    if (draft.amount_minor <= 0) return setError('amount');
    if (!draft.category_id) return setError('category');
    setError(null);
    const ok =
      editing === 'new' || editing === null
        ? await vm.create(draft)
        : await vm.update(editing.id, draft);
    if (ok) setEditing(null);
  };

  const confirmDelete = async () => {
    const target = toDelete;
    setToDelete(null);
    if (target) await vm.remove(target.id);
  };

  const pill = (selected: boolean) => ({
    minHeight: MIN_TOUCH_TARGET,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    backgroundColor: selected ? colors.primary : colors.surfaceAlt,
  });

  const body = () => {
    if (vm.status === 'loading') {
      return (
        <Text
          style={[typography.body, styles.center, { color: colors.textMuted, padding: spacing.xl }]}
        >
          {es.loading}
        </Text>
      );
    }
    if (vm.status === 'error') {
      return (
        <View style={{ padding: spacing.lg }}>
          <Banner
            message={es.recoverableError}
            variant="error"
            actionLabel={es.actions.retry}
            onAction={vm.retry}
          />
        </View>
      );
    }
    return (
      <FlatList
        data={vm.rules}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<EmptyState title={es.recurring.empty} />}
        renderItem={({ item }) => {
          const name = categoryName(item.category_id);
          const sign = item.kind === 'expense' ? '-' : '+';
          return (
            <View
              style={[
                styles.row,
                {
                  borderBottomColor: colors.border,
                  paddingHorizontal: spacing.lg,
                  paddingVertical: spacing.sm,
                },
              ]}
            >
              <View style={styles.flex}>
                <Text style={[typography.body, { color: colors.text }]} numberOfLines={1}>
                  {name}
                </Text>
                <Text
                  style={[
                    typography.bodyMedium,
                    { color: item.kind === 'expense' ? colors.expense : colors.income },
                  ]}
                >
                  {`${sign}${formatMoney(item.amount_minor, currency, LOCALE)}`}
                </Text>
                <Text style={[typography.secondary, { color: colors.textMuted }]}>
                  {`${es.recurring.frequencies[item.frequency]} · ${es.recurring.nextDue}: ${formatDisplayDate(item.next_due)}`}
                  {item.active ? '' : ` · ${es.recurring.paused}`}
                </Text>
              </View>
              {[
                [es.recurring.edit, colors.primary, () => openForm(item)],
                [
                  item.active ? es.recurring.pause : es.recurring.resume,
                  colors.primary,
                  () => void vm.setActive(item.id, !item.active),
                ],
                [es.recurring.delete, colors.danger, () => setToDelete(item)],
              ].map(([label, color, onPress]) => (
                <Pressable
                  key={label as string}
                  onPress={onPress as () => void}
                  accessibilityRole="button"
                  accessibilityLabel={`${label as string}: ${name}`}
                  style={styles.action}
                >
                  <Text style={[typography.label, { color: color as string }]}>
                    {label as string}
                  </Text>
                </Pressable>
              ))}
            </View>
          );
        }}
      />
    );
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <View style={styles.flex}>{body()}</View>
      <View style={{ padding: spacing.lg, paddingBottom: spacing.lg + insets.bottom }}>
        <Button label={es.recurring.newRule} onPress={() => openForm('new')} />
      </View>

      <Modal
        visible={editing !== null}
        animationType="slide"
        onRequestClose={() => setEditing(null)}
      >
        <KeyboardAvoidingView
          style={[styles.flex, { backgroundColor: colors.background }]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              padding: spacing.lg,
              paddingTop: spacing.lg + insets.top,
              paddingBottom: spacing.lg + insets.bottom,
              gap: spacing.md,
            }}
          >
            <Text accessibilityRole="header" style={[typography.title1, { color: colors.text }]}>
              {editing === 'new' ? es.recurring.newRule : es.recurring.editRule}
            </Text>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={es.capture.kindSwitch}
              style={styles.options}
            >
              {KINDS.map((item) => {
                const selected = draft.kind === item.value;
                return (
                  <Pressable
                    key={item.value}
                    onPress={() => setDraft((d) => ({ ...d, kind: item.value, category_id: '' }))}
                    accessibilityRole="radio"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected }}
                    style={[styles.kind, pill(selected)]}
                  >
                    <Text
                      style={[
                        typography.body,
                        { color: selected ? colors.onPrimary : colors.text },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <AmountInput
              kind={draft.kind}
              valueMinor={draft.amount_minor}
              onChangeMinor={(amount_minor) => setDraft((d) => ({ ...d, amount_minor }))}
              currency={currency}
              locale={LOCALE}
              label={es.capture.amount}
            />
            {error === 'amount' ? (
              <Text accessibilityRole="alert" style={[typography.label, { color: colors.danger }]}>
                {es.recurring.amountRequired}
              </Text>
            ) : null}
            <Text style={[typography.label, { color: colors.textMuted }]}>
              {es.capture.category}
            </Text>
            <View style={styles.options}>
              {options.map((c) => (
                <CategoryChip
                  key={c.id}
                  label={c.name}
                  color={c.color ?? colors.primary}
                  selected={draft.category_id === c.id}
                  onPress={() => setDraft((d) => ({ ...d, category_id: c.id }))}
                />
              ))}
            </View>
            {error === 'category' ? (
              <Text accessibilityRole="alert" style={[typography.label, { color: colors.danger }]}>
                {es.recurring.categoryRequired}
              </Text>
            ) : null}
            <Text style={[typography.label, { color: colors.textMuted }]}>
              {es.recurring.frequency}
            </Text>
            <View accessibilityRole="radiogroup" style={styles.options}>
              {FREQUENCIES.map((frequency) => {
                const selected = draft.frequency === frequency;
                return (
                  <Pressable
                    key={frequency}
                    onPress={() => setDraft((d) => ({ ...d, frequency }))}
                    accessibilityRole="radio"
                    accessibilityLabel={es.recurring.frequencies[frequency]}
                    accessibilityState={{ selected }}
                    style={[styles.kind, pill(selected)]}
                  >
                    <Text
                      style={[
                        typography.body,
                        { color: selected ? colors.onPrimary : colors.text },
                      ]}
                    >
                      {es.recurring.frequencies[frequency]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <DateField
              label={es.recurring.nextDue}
              value={draft.next_due}
              onChange={(next_due) => setDraft((d) => ({ ...d, next_due }))}
            />
            <Text style={[typography.label, { color: colors.textMuted }]}>
              {es.recurring.remindDays}
            </Text>
            <View accessibilityRole="radiogroup" style={styles.options}>
              {REMIND_OPTIONS.map((days) => {
                const selected = draft.remind_days_before === days;
                return (
                  <Pressable
                    key={days}
                    onPress={() => setDraft((d) => ({ ...d, remind_days_before: days }))}
                    accessibilityRole="radio"
                    accessibilityLabel={es.recurring.remindOption(days)}
                    accessibilityState={{ selected }}
                    style={[styles.kind, pill(selected)]}
                  >
                    <Text
                      style={[
                        typography.body,
                        { color: selected ? colors.onPrimary : colors.text },
                      ]}
                    >
                      {es.recurring.remindOption(days)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {vm.saveError ? <Banner message={es.recoverableError} variant="error" /> : null}
            <Button label={es.actions.save} onPress={() => void submit()} />
            <Button label={es.actions.cancel} variant="text" onPress={() => setEditing(null)} />
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <ConfirmDialog
        visible={toDelete !== null}
        title={es.recurring.deleteTitle}
        message={es.recurring.deleteMessage}
        confirmLabel={es.recurring.delete}
        cancelLabel={es.actions.cancel}
        variant="destructive"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setToDelete(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 72,
    gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  action: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kind: { minWidth: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
});
