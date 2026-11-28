import { useEffect, useState } from 'react';

import { formatDisplayDate, toLocalDateKey } from '@/core/dates';
import { es } from '@/core/strings/es';

import { fetchSuggestedRate, type SuggestedRate } from '../service/exchange-rate';

const STALE_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

export interface RateSuggestion {
  /** Tasa para rellenar el campo (sin ceros finales, punto decimal). */
  readonly rate: string;
  readonly label: string;
}

/** "60.950000" -> { value: "60.95", shown: "60,95" } (mínimo 2 decimales al mostrar). */
function trimRate(rate: string): { value: string; shown: string } {
  const [whole, fraction = ''] = rate.split('.');
  const trimmed = fraction.replace(/0+$/, '');
  return {
    value: trimmed ? `${whole}.${trimmed}` : whole,
    shown: `${whole},${trimmed.padEnd(2, '0')}`,
  };
}

/** Arma el texto del botón; un dato de más de 3 días lo indica en la etiqueta. */
export function buildSuggestion(suggested: SuggestedRate, now: Date = new Date()): RateSuggestion {
  const { value, shown } = trimRate(suggested.rate);
  const at = new Date(suggested.publishedAt ?? suggested.checkedAt);
  const day = formatDisplayDate(toLocalDateKey(at));
  const pad = (n: number) => String(n).padStart(2, '0');
  const stale = now.getTime() - at.getTime() > STALE_AFTER_MS;
  const when = stale
    ? es.settings.suggestedStale(day)
    : `${day} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
  return { rate: value, label: es.settings.suggestedRate(shown, suggested.entity, when) };
}

/** Pide la tasa orientativa al abrir, sin bloquear; `null` si no hay o falla. */
export function useSuggestedRate(from: string, to: string): RateSuggestion | null {
  const [suggestion, setSuggestion] = useState<RateSuggestion | null>(null);

  useEffect(() => {
    let active = true;
    fetchSuggestedRate(from, to)
      .then((found) => active && setSuggestion(found ? buildSuggestion(found) : null))
      .catch(() => undefined); // la entrada manual sigue funcionando
    return () => {
      active = false;
    };
  }, [from, to]);

  return suggestion;
}
