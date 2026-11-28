const RATE_PATTERN = /^\d+(?:\.\d{1,6})?$/;
const EXAMPLE_UNITS = 1000n;

/** Acepta coma o punto decimal; devuelve la tasa normalizada o null si no es válida (> 0). */
export function parseRate(text: string): string | null {
  const rate = text.trim().replace(',', '.');
  return RATE_PATTERN.test(rate) && /[1-9]/.test(rate) ? rate : null;
}

function scaleOf(currency: string): bigint {
  const { maximumFractionDigits = 0 } = new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  }).resolvedOptions();
  return 10n ** BigInt(maximumFractionDigits);
}

/** Ejemplo en unidades menores: 1.000 de la moneda actual convertidos con la tasa (half-up, mínimo 1). */
export function previewConversion(from: string, to: string, rate: string) {
  const [whole, fraction = ''] = rate.split('.');
  const fromMinor = EXAMPLE_UNITS * scaleOf(from);
  const denominator = 10n ** BigInt(fraction.length);
  const numerator = fromMinor * BigInt(whole + fraction) * scaleOf(to);
  const divisor = denominator * scaleOf(from);
  const rounded = (numerator + divisor / 2n) / divisor;
  return { fromMinor: Number(fromMinor), toMinor: rounded === 0n ? 1 : Number(rounded) };
}
