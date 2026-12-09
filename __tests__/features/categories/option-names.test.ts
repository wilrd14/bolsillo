import { es } from '@/core/strings/es';
import { COLOR_OPTIONS, ICON_OPTIONS } from '@/features/categories/model/use-categories';

describe('nombres accesibles de iconos y colores', () => {
  it.each(ICON_OPTIONS)('el icono %s tiene nombre en español', (icon) => {
    expect(es.categories.iconNames[icon]).toBeTruthy();
  });

  it.each(COLOR_OPTIONS)('el color %s tiene nombre en español', (color) => {
    expect(es.categories.colorNames[color]).toBeTruthy();
  });
});
