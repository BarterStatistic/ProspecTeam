// Bandeja de Dinamo de mentira para el modo demo: misma interfaz que
// dinamoSupabase.js. Personas y comentarios inventados; el formato de los
// textos imita al de Dinamo.
import { resumirDetalle } from '../dinamo.js';

const D = 86_400_000;
const p2 = (n) => String(n).padStart(2, '0');
const cuando = (dias, h = 11, m = 20) => {
  const d = new Date(Date.now() - dias * D);
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(h)}:${p2(m)}:00`;
};
const bnc = (dias, texto) => {
  const [f, h] = cuando(dias, 10, 5).split(' ');
  return `-(ANALISTA.BURO) ${f.replaceAll('/', '\n')}|${h.slice(0, 5)}${texto}`;
};
const cc = (dias, texto) => `(EJECUTIVA CC)-> ${texto} ${cuando(dias, 12, 35)}`;
const bloque = (titulo, estatus, comentarios = '') => ({ titulo, estatus, comentarios });
const visita = (pk, titulo, estatus, respuesta, dias, comentario) => ({
  pk, titulo, estatus, pregunta: '¿SE RECOMIENDA LA VISITA?', respuesta,
  historial: comentario ? [{ usuario: 'VERIFICADOR', fecha: cuando(dias, 16, 10), comentario, estatus: 'FINALIZADO' }] : [],
});
const BURO_OK = { comentarios: `${bnc(12, 'SE REVISA HISTORIAL, SIN ATRASOS.')}\n${bnc(11, 'PASA A VERIFICACION FISICA.')}` };
const e = (Captura, DOC, BNC, VF, CC, EC, Aut) =>
  Object.fromEntries(Object.entries({ Captura, DOC, BNC, VF, CC, EC, Aut }).map(([k, v]) => [k, { icono: v, alt: '' }]));

/** `nombre` y `dias` los usa la semilla para que la tarjeta sea del mismo cliente. */
export const CREDITOS_DEMO = [
  {
    folio: '900001', nombre: ['Karla', 'Reyna Valdés'], dias: 9, esquema: 'MOTONOMINA', moto: 'RAYO 175', columna: 'vfs_call_center',
    etapas: e('ok', 'ok', 'ok', 'ok', 'na', 'p', 'p'),
    datos: {
      bnc: BURO_OK,
      vf: { estatus: 'FINALIZADO', visitas: [visita('1', 'DATOS DEL CLIENTE', 'RECOMENDADA', 'SI', 3, 'SE CONFIRMA DOMICILIO CON LA MAMÁ DEL CLIENTE.')] },
      cc: {
        bloques: [
          bloque('DATOS PERSONALES DEL CLIENTE', 'AUTORIZADO', cc(2, 'CONFIRMA DATOS.')),
          bloque('DATOS LABORALES DEL CLIENTE', 'CORREGIR INFO.', cc(1, 'EL TELÉFONO DE LA EMPRESA NO EXISTE 844-5550188.')),
          bloque('REFERENCIAS PERSONALES O FAMILIARES 1', 'AUTORIZADO', cc(2, 'CONOCE AL CLIENTE DESDE HACE 6 AÑOS.')),
          bloque('REFERENCIAS PERSONALES O FAMILIARES 2', 'CORREGIR INFO.', cc(1, 'NO CONTESTA EN TRES INTENTOS, PEDIR OTRO NÚMERO 844-5550177.')),
          bloque('REFERENCIAS PERSONALES O FAMILIARES 3', 'PENDIENTE'),
        ],
      },
    },
  },
  {
    folio: '900002', nombre: ['Juan Pablo', 'Dávila Ortiz'], dias: 2, esquema: 'CREDITO', moto: 'U5 175', columna: 'bnc',
    etapas: e('ok', 'ok', 'p', 'p', 'p', 'p', 'p'),
    datos: { bnc: { comentarios: bnc(1, 'EN REVISIÓN, SE ESPERA RESPUESTA DE BURÓ.') } },
  },
  {
    folio: '900003', nombre: ['Miguel Ángel', 'Torres Alanís'], dias: 16, esquema: 'CREDITO', moto: 'RENEGADA 250', columna: 'ec',
    etapas: e('ok', 'ok', 'ok', 'ok', 'ok', 'na', 'p'),
    datos: {
      bnc: BURO_OK,
      vf: { estatus: 'FINALIZADO', visitas: [visita('1', 'DATOS DEL CLIENTE', 'RECOMENDADA', 'SI', 8, 'DOMICILIO CONFIRMADO.')] },
      cc: { bloques: [bloque('DATOS PERSONALES DEL CLIENTE', 'AUTORIZADO', cc(7, 'CONFIRMA DATOS.'))] },
      ec: {
        estatus: 'CORREGIR INFORMACION',
        historial: [
          { usuario: 'EVALUACION', fecha: cuando(4, 13, 5), comentario: 'FALTA COMPROBANTE DE INGRESOS DE LAS ÚLTIMAS DOS QUINCENAS.', estatus: 'CORREGIR INFORMACION' },
          { usuario: 'EVALUACION', fecha: cuando(6, 9, 40), comentario: 'SE RECIBE EXPEDIENTE.', estatus: 'PENDIENTE' },
        ],
      },
    },
  },
  {
    folio: '900004', nombre: ['Brenda', 'Salas Medrano'], dias: 5, esquema: 'CREDITO', moto: 'CUSTOM 150', columna: 'vfs_call_center',
    etapas: e('ok', 'ok', 'ok', 'rechazado', 'p', 'p', 'p'),
    datos: {
      bnc: BURO_OK,
      vf: { estatus: 'FINALIZADO', visitas: [visita('1', 'DATOS DEL CLIENTE', 'NO RECOMENDADA', 'NO', 2, 'LOS VECINOS NO CONOCEN AL CLIENTE EN ESA DIRECCIÓN.')] },
    },
  },
  {
    folio: '900005', nombre: ['Sergio', 'Cepeda Luna'], dias: 21, esquema: 'MOTONOMINA', moto: 'R4', columna: 'credito_por_subir',
    etapas: e('na', 'ok', 'ok', 'p', 'p', 'p', 'p'),
    datos: { bnc: BURO_OK },
  },
  {
    folio: '900006', nombre: ['Alma Delia', 'Flores Aguirre'], dias: 3, esquema: 'CREDITO', moto: 'METRO', columna: 'ec',
    etapas: e('ok', 'ok', 'ok', 'ok', 'ok', 'p', 'p'),
    datos: {
      bnc: BURO_OK,
      vf: { estatus: 'FINALIZADO', visitas: [visita('1', 'DATOS DEL CLIENTE', 'RECOMENDADA', 'SI', 5, 'DOMICILIO CONFIRMADO.')] },
      cc: { bloques: [bloque('DATOS PERSONALES DEL CLIENTE', 'AUTORIZADO', cc(4, 'CONFIRMA DATOS Y REFERENCIAS.'))] },
      ec: { estatus: 'PENDIENTE', historial: [{ usuario: 'EVALUACION', fecha: cuando(1, 9, 15), comentario: 'SE RECIBE EXPEDIENTE COMPLETO.', estatus: 'PENDIENTE' }] },
    },
  },
  {
    folio: '900007', nombre: ['Héctor', 'Hernández Ruiz'], dias: 4, esquema: 'CREDITO', moto: 'SCORPION 200', columna: null, desaparecido: true,
    etapas: e('ok', 'ok', 'ok', 'ok', 'ok', 'okx', 'ok'),
    datos: { bnc: BURO_OK },
  },
];

const CREDITOS = CREDITOS_DEMO.map(({ nombre, dias, datos, ...c }) => ({
  ...c,
  cliente: nombre.join(' ').toUpperCase(),
  puntoVenta: 'SALTILLO',
  fechaCaptura: cuando(dias + 3, 10, 15).slice(0, 16),
  conDetalle: true,
  desaparecioEn: c.desaparecido ? new Date(Date.now() - 3 * D).toISOString() : null,
  resumenDetalle: resumirDetalle(datos),
}));

export function crearDinamoDemo() {
  let intervalo = 30;
  let ultimaSync = new Date(Date.now() - 5 * 60000).toISOString();
  const latido = () => new Date(Date.now() - 20000).toISOString();
  return {
    getCreditos: () => CREDITOS,
    onCreditosChange(cb) {
      cb(CREDITOS);
      return () => {};
    },
    async panel() {
      return {
        estado: { ultima_sync: ultimaSync, intervalo_min: intervalo, total: CREDITOS.length },
        agentes: [
          { id: 'demo-1', nombre: 'VENTAS-1', activo: true, version: '0.4.0', ultimo_latido: latido(), ultima_sync: ultimaSync },
          { id: 'demo-2', nombre: 'VENTAS-2', activo: true, version: '0.4.0', ultimo_latido: latido() },
        ],
      };
    },
    async forzar() {
      ultimaSync = new Date().toISOString();
    },
    async intervalo(n) {
      intervalo = n;
    },
    async maquinaActiva() {},
    async detalle(folio) {
      const c = CREDITOS_DEMO.find((x) => x.folio === String(folio));
      return { datos: c?.datos ?? null, actualizado_en: new Date(Date.now() - 5 * 60000).toISOString(), pendiente: false };
    },
    async pedirDetalle() {},
  };
}
