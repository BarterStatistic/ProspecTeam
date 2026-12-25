// Colores de Marga en este dispositivo: oscuro (el de siempre) o claro.
// index.html lo aplica antes del primer pintado con la misma clave.
const CLAVE = 'marga.tema';
const BARRA = { oscuro: '#070E1D', claro: '#F3F4F6' };

export const leerTema = () => (globalThis.localStorage?.getItem(CLAVE) === 'claro' ? 'claro' : 'oscuro');

export function ponerTema(tema) {
  globalThis.localStorage?.setItem(CLAVE, tema);
  document.documentElement.dataset.tema = tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BARRA[tema]);
}
