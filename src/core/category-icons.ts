/** Iconos Ionicons y colores ofrecidos para las categorías; el nombre siempre acompaña a ambos. */
export const ICON_OPTIONS = [
  'restaurant',
  'cart',
  'car',
  'bus',
  'home',
  'medkit',
  'school',
  'game-controller',
  'shirt',
  'airplane',
  'gift',
  'paw',
  'cash',
  'briefcase',
  'trending-up',
  'ellipsis-horizontal',
] as const;
export const COLOR_OPTIONS = [
  '#0F766E',
  '#B91C1C',
  '#B45309',
  '#15803D',
  '#1D4ED8',
  '#7E22CE',
  '#BE185D',
  '#475569',
] as const;

type Icon = (typeof ICON_OPTIONS)[number];

/** Color estable para un ícono: por su posición en `ICON_OPTIONS`. */
export function defaultColorForIcon(icon: string): string {
  return COLOR_OPTIONS[Math.max(0, ICON_OPTIONS.indexOf(icon as never)) % COLOR_OPTIONS.length];
}

// Palabras sin tildes ni mayúsculas; gana la primera regla que coincida (orden = prioridad).
// Cada palabra coincide completa (con plural -s/-es); con `*` al final coincide como prefijo de palabra.
const RULES: { icon: Icon; words: string[]; kind?: 'expense' | 'income' }[] = [
  { icon: 'cash', words: ['venta', 'freelance', 'honorario', 'cobro', 'pago'], kind: 'income' },
  { icon: 'cash', words: ['ahorro', 'sueldo', 'salario', 'nomina', 'efectivo', 'dinero'] },
  { icon: 'restaurant', words: ['comida', 'restaurante', 'super', 'almuerzo', 'cena', 'cafe'] },
  { icon: 'cart', words: ['compra', 'mercado', 'supermercado', 'colmado', 'tienda'] },
  { icon: 'car', words: ['gasolina', 'combustible', 'carro', 'auto', 'taxi', 'uber', 'peaje'] },
  { icon: 'bus', words: ['transporte', 'guagua', 'bus', 'metro'] },
  { icon: 'medkit', words: ['salud', 'farmacia', 'medic*', 'doctor', 'hospital', 'seguro'] },
  { icon: 'home', words: ['casa', 'hogar', 'alquiler', 'renta', 'hipoteca', 'luz', 'agua'] },
  { icon: 'shirt', words: ['ropa', 'calzado', 'zapato', 'vestimenta'] },
  { icon: 'gift', words: ['regalo', 'donacion', 'cumple*'] },
  { icon: 'paw', words: ['mascota', 'perro', 'gato', 'veterin*'] },
  { icon: 'airplane', words: ['viaje', 'vuelo', 'vacacion', 'hotel'] },
  { icon: 'school', words: ['estudio', 'colegio', 'universidad', 'curso', 'educacion', 'libro'] },
  { icon: 'game-controller', words: ['juego', 'ocio', 'cine', 'diversion', 'streaming'] },
  { icon: 'trending-up', words: ['inversion', 'accion', 'bolsa', 'interes', 'dividendo'] },
  { icon: 'briefcase', words: ['negocio', 'trabajo', 'empresa', 'oficina'] },
];

const MATCHERS = RULES.map((r) => ({
  ...r,
  regex: new RegExp(
    `(?:^|[^a-z0-9])(?:${r.words.map((w) => (w.endsWith('*') ? `${w.slice(0, -1)}[a-z]*` : `${w}(?:e?s)?`)).join('|')})(?![a-z0-9])`,
  ),
}));

/** Sugiere un ícono de `ICON_OPTIONS` a partir del nombre; respaldo `ellipsis-horizontal`. */
export function suggestCategoryIcon(name: string, kind: 'expense' | 'income'): Icon {
  const text = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const rule = MATCHERS.find((r) => (!r.kind || r.kind === kind) && r.regex.test(text));
  return rule?.icon ?? 'ellipsis-horizontal';
}
