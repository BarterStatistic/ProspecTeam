import { describe, it, expect } from 'vitest';
import { validarMensaje, esAdmin, normalizarRespuesta, MAX_TEXTO, MAX_BLOQUES, idDrive, urlImagen, urlSegura } from './bartersitoLogic.js';

describe('validarMensaje', () => {
  it('rechaza vacío y demasiado largo', () => {
    expect(validarMensaje('   ').error).toBeTruthy();
    expect(validarMensaje(null).error).toBeTruthy();
    expect(validarMensaje('a'.repeat(MAX_TEXTO + 1)).error).toMatch(/largo/);
  });
  it('recorta espacios', () => {
    expect(validarMensaje('  hola  ')).toEqual({ texto: 'hola' });
  });
});

describe('esAdmin', () => {
  it('solo acepta el rol admin', () => {
    expect(esAdmin({ data: { role: 'admin' } })).toBe(true);
    expect(esAdmin({ data: { role: 'vendedor' } })).toBe(false);
    expect(esAdmin({ data: { role: 'promotor' } })).toBe(false);
    expect(esAdmin(null)).toBe(false);
  });
});

describe('normalizarRespuesta', () => {
  it('toma la salida del agente de n8n', () => {
    expect(normalizarRespuesta({ output: ' Hola ' })).toEqual({ texto: 'Hola' });
    expect(normalizarRespuesta([{ output: 'Hola' }])).toEqual({ texto: 'Hola' });
    expect(normalizarRespuesta('Hola')).toEqual({ texto: 'Hola' });
  });
  it('sin texto devuelve null', () => {
    expect(normalizarRespuesta({})).toBeNull();
    expect(normalizarRespuesta(null)).toBeNull();
  });
  it('conserva solo las filas válidas de la gráfica', () => {
    const r = normalizarRespuesta({
      texto: 'Mira',
      grafica: [{ label: 'A', value: 3 }, { label: '', value: 1 }, { label: 'B', value: 'x' }],
    });
    expect(r.grafica).toEqual([{ label: 'A', value: 3 }]);
  });
});

describe('modo conversación: bloques ```marga```', () => {
  const conBloques = (bloques, antes = 'Mira esto:') => `${antes}\n\n\`\`\`marga\n${JSON.stringify(bloques)}\n\`\`\``;

  it('separa los bloques del texto', () => {
    const r = normalizarRespuesta({
      output: conBloques([
        { tipo: 'tabla', titulo: 'Leads', columnas: ['Anuncio', 'Leads'], filas: [['A', 3], ['B', 1]] },
        { tipo: 'kpis', items: [{ label: 'Gasto', valor: '$741' }] },
      ]),
    });
    expect(r.texto).toBe('Mira esto:');
    expect(r.bloques.map((b) => b.tipo)).toEqual(['tabla', 'kpis']);
    expect(r.bloques[0].filas).toEqual([['A', 3], ['B', 1]]);
  });

  it('acepta filas como objetos con el nombre de la columna', () => {
    const r = normalizarRespuesta({ output: conBloques({ tipo: 'tabla', columnas: ['Cliente', 'Moto'], filas: [{ Cliente: 'Ana', Moto: 'DM 200' }] }) });
    expect(r.bloques[0].filas).toEqual([['Ana', 'DM 200']]);
  });

  it('nunca enseña JSON roto y descarta lo que no sirve', () => {
    const r = normalizarRespuesta({ output: 'Hola\n```marga\n[{ roto\n```' });
    expect(r).toEqual({ texto: 'Hola' });
    const r2 = normalizarRespuesta({ output: conBloques([{ tipo: 'desconocido' }, { tipo: 'tabla', columnas: [] }]) });
    expect(r2.bloques).toBeUndefined();
  });

  it('solo acepta https en imágenes y entregables', () => {
    const r = normalizarRespuesta({
      output: conBloques([
        { tipo: 'imagen', url: 'javascript:alert(1)' },
        { tipo: 'imagen', url: 'data:image/png;base64,xx' },
        { tipo: 'entregable', titulo: 'Reporte', url: 'http://inseguro.com/a.pdf' },
        { tipo: 'entregable', titulo: 'Reporte', url: 'https://ejemplo.com/a.pdf', formato: 'pdf' },
      ]),
    });
    expect(r.bloques).toEqual([
      { tipo: 'entregable', titulo: 'Reporte', url: 'https://ejemplo.com/a.pdf', formato: 'PDF', descripcion: '' },
    ]);
  });

  it('convierte los enlaces de Drive en miniatura para mostrar la imagen', () => {
    expect(idDrive('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing')).toBe('1AbCdEfGhIjKlMnOp');
    expect(urlImagen('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp')).toBe(
      'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOp&sz=w1200',
    );
    const r = normalizarRespuesta({ output: conBloques({ tipo: 'imagen', url: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view', pie: 'Pieza 24' }) });
    expect(r.bloques[0]).toMatchObject({ url: 'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOp&sz=w1200', abrir: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view', pie: 'Pieza 24' });
  });

  it('decisiones: solo tipos conocidos con id numérico', () => {
    const r = normalizarRespuesta({
      output: conBloques([
        { tipo: 'decision', que: 'accion', id: '45', titulo: 'Mover a Ana a Procesos' },
        { tipo: 'decision', que: 'cuenta', id: '3' },
        { tipo: 'decision', que: 'accion', id: "1; drop table" },
      ]),
    });
    expect(r.bloques).toEqual([{ tipo: 'decision', que: 'accion', id: '45', titulo: 'Mover a Ana a Procesos', detalle: '' }]);
  });

  it('acepta bloques sueltos además de los del texto, con tope', () => {
    const muchos = Array.from({ length: 20 }, (_, i) => ({ tipo: 'resumen', puntos: [`p${i}`] }));
    const r = normalizarRespuesta({ texto: 'ok', bloques: muchos });
    expect(r.bloques).toHaveLength(MAX_BLOQUES);
  });

  it('si solo hay bloques, pone un texto corto', () => {
    expect(normalizarRespuesta({ output: conBloques({ tipo: 'sugerencias', items: ['Ver más'] }, '') }).texto).toBe('Aquí está.');
  });

  it('urlSegura rechaza lo que no es https', () => {
    expect(urlSegura('https://a.com/x')).toBe('https://a.com/x');
    expect(urlSegura('ftp://a.com')).toBeNull();
    expect(urlSegura('https://a.com/"onerror')).toBeNull();
  });
});
