import { describe, expect, it } from 'vitest';
import { detectRisks, removeLeadingMarkers, splitDouble } from '../../src/shared/guide.ts';

const cases: [string, string[]][] = [
  // Abiertas y bien formuladas
  ['¿Cómo describiría su experiencia con los trámites en línea?', []],
  ['Cuénteme sobre la última vez que hizo un trámite en línea.', []],
  ['¿Podría contarme un poco sobre usted y su trabajo?', []],
  ['¿En qué momentos prefiere hacer el trámite en persona?', []],
  ['¿De qué manera aprendió a usar la aplicación?', []],
  ['¿Por qué eligió ese servicio?', []],
  ['¿Qué servicios digitales utiliza con más frecuencia?', []],
  // Dobles
  ['¿Qué servicios digitales usa y cómo se siente al usarlos?', ['double']],
  ['¿Cuándo empezó a usarlo? ¿Quién le ayudó?', ['double']],
  ['¿Cómo fue el registro o qué dificultades tuvo?', ['double']],
  // Cerradas sí/no
  ['¿Usa usted la banca en línea?', ['closed']],
  ['¿Le resultó fácil el trámite?', ['closed']],
  ['¿Tiene computadora en casa?', ['closed']],
  ['¿Hay algo más que quiera añadir?', ['closed']],
  // Inductoras
  ['¿No cree que los trámites en línea son más difíciles para las personas mayores?', ['closed', 'leading']],
  ['¿Qué tan útil fue la aplicación, verdad?', ['leading']],
  ['¿Cómo afrontó lo frustrante que es el portal?', ['leading']],
  ['¿Cómo vivió, obviamente, el cambio a lo digital?', ['leading']],
  // Largas
  [
    '¿Cómo describiría usted, pensando en todos los servicios públicos y privados que ha utilizado durante los últimos cinco años tanto en su teléfono como en la computadora de su casa o del trabajo, la forma en que esos servicios han cambiado su manera de organizar el tiempo?',
    ['long'],
  ],
];

describe('detectores heurísticos deterministas (REQ-064)', () => {
  it.each(cases)('AC-026 %s → %j', (text, expected) => {
    expect(detectRisks(text)).toEqual(expected);
  });

  it('AC-026 divide preguntas dobles en dos preguntas', () => {
    expect(splitDouble('¿Qué servicios digitales usa y cómo se siente al usarlos?')).toEqual(['¿Qué servicios digitales usa?', '¿Cómo se siente al usarlos?']);
    expect(splitDouble('¿Cuándo empezó a usarlo? ¿Quién le ayudó?')).toEqual(['¿Cuándo empezó a usarlo?', '¿Quién le ayudó?']);
    expect(splitDouble('¿Cómo se organiza usted y su familia?')).toBeNull();
  });

  it('AC-026 elimina coletillas y adverbios inductores; deja a criterio humano las presuposiciones', () => {
    expect(removeLeadingMarkers('¿Qué tan útil fue la aplicación, verdad?')).toBe('¿Qué tan útil fue la aplicación?');
    expect(removeLeadingMarkers('¿Cómo vivió, obviamente, el cambio a lo digital?')).toBe('¿Cómo vivió, el cambio a lo digital?');
    expect(removeLeadingMarkers('¿No cree que los trámites son difíciles?')).toBeNull();
  });
});
