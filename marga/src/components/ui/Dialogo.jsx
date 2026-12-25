import { useEffect, useState } from 'react';
import Modal from './Modal.jsx';
import Button from './Button.jsx';

// Sustituye las ventanas del navegador (confirm / alert) por una propia, con
// el verbo de la acción en el botón. `confirmar` devuelve una promesa.
let abrir = null;
export const confirmar = (texto, { titulo = 'Confirmar', accion = 'Sí, continuar', peligro = false } = {}) =>
  new Promise((ok) => (abrir ? abrir({ texto, titulo, accion, peligro, ok }) : ok(false)));
export const mostrarError = (texto) =>
  new Promise((ok) => (abrir ? abrir({ texto, titulo: 'No se pudo completar', accion: 'Entendido', soloAviso: true, ok }) : ok(true)));

export default function Dialogo() {
  const [d, setD] = useState(null);
  useEffect(() => {
    abrir = setD;
    return () => { abrir = null; };
  }, []);
  const cerrar = (v) => { d?.ok(v); setD(null); };
  return (
    <Modal
      open={!!d}
      onClose={() => cerrar(false)}
      title={d?.titulo ?? ''}
      size="sm"
      footer={
        <>
          {!d?.soloAviso && <Button variant="ghost" onClick={() => cerrar(false)}>No, volver</Button>}
          <Button variant={d?.peligro ? 'danger' : 'gold'} onClick={() => cerrar(true)}>{d?.accion}</Button>
        </>
      }
    >
      <p className="whitespace-pre-line text-sm text-ink-muted">{d?.texto}</p>
    </Modal>
  );
}
