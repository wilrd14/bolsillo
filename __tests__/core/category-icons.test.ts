import { ICON_OPTIONS, suggestCategoryIcon } from '@/core/category-icons';

it.each([
  ['Ahorros', 'expense', 'cash'],
  ['  GASOLINA ', 'expense', 'car'],
  ['Educación', 'expense', 'school'],
  ['Médico', 'expense', 'medkit'],
  ['Inversión', 'income', 'trending-up'],
  ['Pago cliente', 'income', 'cash'],
  ['Pago cliente', 'expense', 'ellipsis-horizontal'],
  ['Xyz', 'expense', 'ellipsis-horizontal'],
  ['', 'income', 'ellipsis-horizontal'],
  ['Auto', 'expense', 'car'],
  ['Mis autos', 'expense', 'car'],
  ['Automático', 'expense', 'ellipsis-horizontal'],
  ['Autor', 'expense', 'ellipsis-horizontal'],
  ['Medicinas', 'expense', 'medkit'],
  ['Veterinario', 'expense', 'paw'],
] as const)('suggests an icon for %s (%s)', (name, kind, icon) => {
  expect(suggestCategoryIcon(name, kind)).toBe(icon);
});

it('only returns icons from ICON_OPTIONS', () => {
  for (const n of ['ahorro', 'comida', 'taxi', 'farmacia', 'alquiler', 'ropa', 'regalo', 'perro']) {
    expect(ICON_OPTIONS).toContain(suggestCategoryIcon(n, 'expense'));
  }
});
