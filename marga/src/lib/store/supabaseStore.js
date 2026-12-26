// Store sobre Supabase: misma interfaz que firestoreStore.js, sobre las tablas
// `marga_*` del proyecto de Supabase de Dinamo (ver supabase/marga_tablas.sql).
//
// Cada tabla guarda documentos (`id`, `data` jsonb), igual que una colección de
// Firestore. Se mantiene un espejo en memoria por tabla para que las lecturas
// sean síncronas, y se actualiza por dos vías:
//   - Realtime (postgres_changes): lo que escriben los demás dispositivos.
//   - Escritura optimista: lo que escribe este dispositivo se aplica al espejo
//     antes de mandarlo, como hace Firestore con su caché local. Así un drag en
//     el tablero no rebota mientras responde el servidor. Si la escritura
//     falla, se recarga la tabla para volver a la verdad y se relanza el error.

import { createClient } from '@supabase/supabase-js';
import { userIdFromEmail } from '../../../supabase/functions/_shared/authLogic.js';
import { crearDinamo } from './dinamoSupabase.js';

const TABLAS = {
  clients: 'marga_clients',
  users: 'marga_users',
  citas: 'marga_citas',
  buroAutorizaciones: 'marga_buro_autorizaciones',
  comisiones: 'marga_comisiones',
  cotizaciones: 'marga_cotizaciones',
  notificaciones: 'marga_notificaciones',
  config: 'marga_config',
};

/** PostgREST corta cada respuesta en 1000 filas; se pide por páginas. */
const PAGINA = 1000;

/**
 * Espejo de una tabla. `docs()` devuelve los documentos como los entregaba
 * Firestore: `{ id, ...data }`, ordenados por id.
 */
export function crearEspejo() {
  let filas = new Map(); // id → data
  let cache = null;
  let cargando = false;
  let pendientes = [];

  function aplicar(evento) {
    if (evento.tipo === 'DELETE') filas.delete(evento.id);
    else filas.set(evento.id, evento.data);
    cache = null;
  }

  return {
    docs() {
      if (!cache) {
        cache = [...filas.entries()]
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([id, data]) => ({ id, ...data }));
      }
      return cache;
    },
    get(id) {
      return filas.get(id);
    },
    /** Mientras se recarga, los eventos de Realtime esperan a que llegue la carga. */
    empezarCarga() {
      cargando = true;
      pendientes = [];
    },
    /**
     * Reemplaza el contenido con la carga completa y luego aplica, en orden,
     * los eventos que llegaron mientras tanto: así ninguno se pierde ni lo
     * pisa una carga que salió antes que él.
     */
    terminarCarga(rows) {
      filas = new Map(rows.map((r) => [r.id, r.data ?? {}]));
      cargando = false;
      for (const e of pendientes) aplicar(e);
      pendientes = [];
      cache = null;
    },
    cancelarCarga() {
      cargando = false;
      for (const e of pendientes) aplicar(e);
      pendientes = [];
    },
    evento(e) {
      if (cargando) pendientes.push(e);
      else aplicar(e);
    },
    /** Copia del contenido, para deshacer una escritura optimista. */
    copia() {
      return new Map(filas);
    },
    restaurar(copia) {
      filas = copia;
      cache = null;
    },
    /** Escritura local (optimista o confirmada). */
    poner(id, data) {
      aplicar({ tipo: 'UPSERT', id, data });
    },
    quitar(id) {
      aplicar({ tipo: 'DELETE', id });
    },
  };
}

export function createSupabaseStore({ url, key }) {
  // Sesión de Supabase Auth. Vive en sessionStorage, como la de antes: dura
  // mientras la pestaña esté abierta y al volver a abrir Marga se pide el
  // login otra vez.
  const sb = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      storageKey: 'marga-sesion',
      storage: typeof sessionStorage === 'undefined' ? undefined : sessionStorage,
    },
  });

  const espejos = {};
  const listeners = {};
  for (const nombre of Object.keys(TABLAS)) {
    espejos[nombre] = crearEspejo();
    listeners[nombre] = new Set();
  }

  // Los documentos únicos config/comisiones y config/disponibilidad viven en
  // la misma tabla; cada uno tiene sus propios suscriptores.
  const configListeners = new Set();
  const disponibilidadListeners = new Set();
  const getConfig = () => espejos.config.get('comisiones') ?? {};
  const getDisponibilidad = () => espejos.config.get('disponibilidad') ?? {};

  function notify(nombre) {
    if (nombre === 'config') {
      for (const cb of configListeners) cb(getConfig());
      for (const cb of disponibilidadListeners) cb(getDisponibilidad());
      return;
    }
    const docs = espejos[nombre].docs();
    for (const cb of listeners[nombre]) cb(docs);
  }

  function revisar({ error }) {
    if (error) throw new Error(`[marga] Supabase: ${error.message}`);
  }

  async function leerTabla(nombre) {
    const rows = [];
    for (let desde = 0; ; desde += PAGINA) {
      const res = await sb
        .from(TABLAS[nombre])
        .select('id, data')
        .order('id')
        .range(desde, desde + PAGINA - 1);
      revisar(res);
      rows.push(...res.data);
      if (res.data.length < PAGINA) return rows;
    }
  }

  // Comisiones: la base decide qué recibe cada rol (supabase/marga_rls_comisiones.sql).
  // El vendedor recibe solo las suyas y sin la ganancia del administrador.
  let comisionesRecortadas = false;
  async function leerComisiones() {
    const { data, error } = await sb.rpc('marga_leer_comisiones');
    // PGRST202 = la función no existe todavía en la base: se lee como antes.
    if (error?.code === 'PGRST202') {
      comisionesRecortadas = false;
      return leerTabla('comisiones');
    }
    revisar({ error });
    comisionesRecortadas = data.completo === false;
    return data.filas;
  }

  async function recargar(nombre) {
    const espejo = espejos[nombre];
    espejo.empezarCarga();
    try {
      espejo.terminarCarga(await (nombre === 'comisiones' ? leerComisiones() : leerTabla(nombre)));
    } catch (err) {
      espejo.cancelarCarga();
      throw err;
    }
    notify(nombre);
  }

  const recargarTodo = () => Promise.all(Object.keys(TABLAS).map(recargar));

  // Escrituras pendientes, como las de Firestore. Mientras un documento tiene
  // una escritura local en curso (y un rato después), sus eventos de Realtime
  // no se aplican: se guarda solo el último y se aplica al soltar. Sin esto, el
  // eco de un cambio anterior de este mismo dispositivo llega después del
  // siguiente y la tarjeta "regresa" un instante (p. ej. dos drags seguidos).
  // Realtime entrega en orden de commit, así que el último evento retenido es
  // el estado más reciente del servidor, sea nuestro o de otro dispositivo.
  const RETENCION_MS = 1500;
  const retenidos = new Map(); // "tabla:id" → { pendientes, timer, ultimo }

  function retener(nombre, ids) {
    for (const id of ids) {
      const llave = `${nombre}:${id}`;
      const r = retenidos.get(llave) ?? { pendientes: 0, timer: null, ultimo: null };
      r.pendientes += 1;
      clearTimeout(r.timer);
      retenidos.set(llave, r);
    }
  }

  function soltar(nombre, ids) {
    for (const id of ids) {
      const llave = `${nombre}:${id}`;
      const r = retenidos.get(llave);
      if (!r) continue;
      r.pendientes -= 1;
      if (r.pendientes > 0) continue;
      r.timer = setTimeout(() => {
        retenidos.delete(llave);
        if (r.ultimo) {
          espejos[nombre].evento(r.ultimo);
          notify(nombre);
        }
      }, RETENCION_MS);
    }
  }

  /**
   * Aplica el cambio al espejo, lo manda y, si falla, deshace lo optimista con
   * la copia previa (funciona aun sin red) y luego intenta ponerse al día con
   * el servidor. `local` recibe el espejo y lo modifica; `ids` son los
   * documentos que toca.
   */
  async function escribir(nombre, ids, local, remoto) {
    const espejo = espejos[nombre];
    const antes = espejo.copia();
    retener(nombre, ids);
    local(espejo);
    notify(nombre);
    try {
      revisar(await remoto());
    } catch (err) {
      espejo.restaurar(antes);
      notify(nombre);
      recargar(nombre).catch((e) => console.error('[marga] no se pudo recargar', nombre, e));
      throw err;
    } finally {
      soltar(nombre, ids);
    }
  }

  const rpc = (fn, args) => () => sb.rpc(fn, args);

  // --- operaciones genéricas por colección ---
  const set = (nombre, record) =>
    escribir(
      nombre,
      [record.id],
      (e) => e.poner(record.id, record),
      () => sb.from(TABLAS[nombre]).upsert({ id: record.id, data: record }),
    );

  const setMany = async (nombre, records) => {
    if (!records.length) return;
    await escribir(
      nombre,
      records.map((r) => r.id),
      (e) => records.forEach((r) => e.poner(r.id, r)),
      rpc('marga_set_many', { t: TABLAS[nombre], rows: records }),
    );
  };

  // Como updateDoc: mezcla el primer nivel y falla si el documento no existe
  // (todo el lote, igual que un writeBatch).
  const patchMany = async (nombre, patches) => {
    if (!patches.length) return;
    await escribir(
      nombre,
      patches.map((p) => p.id),
      (e) => {
        for (const { id, patch } of patches) {
          const actual = e.get(id);
          if (actual) e.poner(id, { ...actual, ...patch });
        }
      },
      rpc('marga_patch_many', { t: TABLAS[nombre], items: patches }),
    );
  };
  const patch = (nombre, id, p) => patchMany(nombre, [{ id, patch: p }]);

  const removeMany = async (nombre, ids) => {
    if (!ids.length) return;
    await escribir(
      nombre,
      ids,
      (e) => ids.forEach((id) => e.quitar(id)),
      rpc('marga_delete_many', { t: TABLAS[nombre], ids }),
    );
  };
  const remove = (nombre, id) => removeMany(nombre, [id]);

  // setDoc con { merge: true } sobre un documento único de config.
  const mergeConfig = (docId, p) =>
    escribir(
      'config',
      [docId],
      (e) => e.poner(docId, { ...(e.get(docId) ?? {}), ...p }),
      rpc('marga_merge', { t: TABLAS.config, doc_id: docId, patch: p }),
    );

  function suscribir(nombre, cb) {
    listeners[nombre].add(cb);
    cb(espejos[nombre].docs());
    return () => listeners[nombre].delete(cb);
  }

  // Un canal para todas las tablas. Si se cae (red, suspensión del celular),
  // se vuelve a abrir a los 5 s; al quedar suscrito se recarga todo, porque
  // los cambios que pasaron con el canal cerrado no llegan como eventos.
  const porTabla = Object.fromEntries(Object.entries(TABLAS).map(([k, v]) => [v, k]));

  let canalActual = null;
  let sesionAbierta = false;

  // Al vendedor no le llegan por Realtime los cambios de marga_comisiones (no puede
  // leer la tabla); la notificación de «venta facturada» sirve de aviso para releer.
  let relecturaComisiones = null;
  function releerComisionesSiHaceFalta() {
    if (!comisionesRecortadas) return;
    clearTimeout(relecturaComisiones);
    relecturaComisiones = setTimeout(() => {
      if (sesionAbierta) recargar('comisiones').catch((e) => console.error('[marga] no se pudieron releer las comisiones', e));
    }, 800);
  }

  function abrirCanal() {
    let reintentoProgramado = false;
    const canal = sb.channel('marga');
    canalActual = canal;
    dinamo.escuchar(canal);
    for (const tabla of Object.values(TABLAS)) {
      canal.on('postgres_changes', { event: '*', schema: 'public', table: tabla }, (payload) => {
        const nombre = porTabla[payload.table];
        if (!nombre) return;
        const evento =
          payload.eventType === 'DELETE'
            ? { tipo: 'DELETE', id: payload.old?.id }
            : { tipo: 'UPSERT', id: payload.new.id, data: payload.new.data ?? {} };
        const retenido = retenidos.get(`${nombre}:${evento.id}`);
        if (retenido) {
          retenido.ultimo = evento;
          return;
        }
        espejos[nombre].evento(evento);
        notify(nombre);
        if (nombre === 'notificaciones') releerComisionesSiHaceFalta();
      });
    }
    canal.subscribe((status, err) => {
      if (canal !== canalActual) return; // canal de una sesión ya cerrada
      if (status === 'SUBSCRIBED') {
        recargarTodo().catch((e) => console.error('[marga] recarga tras suscribir falló', e));
        dinamo.recargar();
      } else if (
        (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') &&
        !reintentoProgramado &&
        sesionAbierta
      ) {
        reintentoProgramado = true;
        console.error('[marga] canal de Supabase cerrado, reintentando en 5 s…', status, err);
        sb.removeChannel(canal);
        setTimeout(() => sesionAbierta && canal === canalActual && abrirCanal(), 5000);
      }
    });
  }

  function cerrarCanal() {
    const canal = canalActual;
    canalActual = null;
    if (canal) sb.removeChannel(canal);
  }

  // Con la base cerrada (RLS) no hay nada que leer sin sesión: los datos se
  // cargan al restaurar la sesión de la pestaña o al iniciar sesión.
  async function cargarDatos() {
    sesionAbierta = true;
    await recargarTodo();
    await dinamo.recargar();
    if (!canalActual) abrirCanal();
  }

  function vaciar() {
    sesionAbierta = false;
    comisionesRecortadas = false;
    clearTimeout(relecturaComisiones);
    cerrarCanal();
    for (const nombre of Object.keys(TABLAS)) {
      espejos[nombre].terminarCarga([]);
      notify(nombre);
    }
    dinamo.vaciar();
  }

  /** Mensaje en español de una Edge Function que respondió con error. */
  async function errorDeFuncion(error) {
    try {
      const cuerpo = await error.context?.json?.();
      if (cuerpo?.error) return cuerpo.error;
    } catch {
      /* respuesta sin JSON */
    }
    return 'No se pudo conectar con el servidor. Intenta de nuevo.';
  }

  async function funcion(nombre, body) {
    const { data, error } = await sb.functions.invoke(nombre, { body });
    if (error) throw new Error(await errorDeFuncion(error));
    return data;
  }

  const dinamo = crearDinamo(sb);

  // Login por la Edge Function marga-auth (migra sola la contraseña vieja) y
  // sesión de Supabase Auth en este cliente. El id de Marga sale del correo
  // interno de la cuenta (`<id>@marga.local`).
  const auth = {
    async actual() {
      const { data } = await sb.auth.getSession();
      return userIdFromEmail(data.session?.user?.email);
    },
    async iniciar(username, password) {
      const { session, user } = await funcion('marga-auth', { action: 'login', username, password });
      const { error } = await sb.auth.setSession(session);
      if (error) throw new Error('No se pudo abrir la sesión. Intenta de nuevo.');
      iniciado = null;
      await init();
      return user;
    },
    async cerrar() {
      vaciar();
      iniciado = null;
      await sb.auth.signOut({ scope: 'local' }).catch(() => {});
    },
    /** Avisa si la sesión se pierde (token vencido sin poder renovarse). */
    alCerrarse(cb) {
      const { data } = sb.auth.onAuthStateChange((evento) => {
        if (evento === 'SIGNED_OUT') cb();
      });
      return () => data.subscription.unsubscribe();
    },
    /** Gestor de usuarios (solo admin): create | update | delete. */
    usuarios: (action, body) => funcion('marga-usuarios', { action, ...body }),
  };

  // Suscripciones de notificaciones push de este dispositivo (funciones de
  // supabase/marga_avisos.sql; la tabla no se toca directo).
  const llamar = async (fn, args) => {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new Error(error.message || 'No se pudo guardar la suscripción.');
    return data;
  };
  const push = {
    suscribir: (sub, ua) => llamar('marga_push_suscribir', { sub, ua: ua ?? '' }),
    baja: (endpoint) => llamar('marga_push_baja', { p_endpoint: endpoint }),
    activo: (endpoint) => llamar('marga_push_activo', { p_endpoint: endpoint }),
  };

  // Una sola vez aunque se llame varias (StrictMode monta App dos veces): un
  // segundo canal con el mismo nombre es el mismo canal, ya suscrito.
  let iniciado = null;
  function init() {
    iniciado ??= (async () => {
      const { data } = await sb.auth.getSession();
      if (data.session) await cargarDatos();
    })().catch((err) => {
      iniciado = null; // que un reintento vuelva a probar
      throw err;
    });
    return iniciado;
  }

  return {
    kind: 'supabase',
    init,
    auth,
    push,
    dinamo: dinamo.api,

    // --- tarjetas de otros vendedores, que la base ya no deja ver (supabase/marga_rls_vendedor.sql) ---
    /** Aviso de duplicado contra todos los clientes: `{ alex, duplicado: { client, reason } }`. */
    async buscarDuplicado(telefono, nombre) {
      const { data, error } = await sb.rpc('marga_buscar_duplicado', { p_telefono: telefono, p_nombre: nombre });
      if (error) throw new Error(error.message || 'No se pudo revisar si el cliente ya existe.');
      return data;
    },
    /** «Sustituir» una tarjeta ajena: el servidor comprueba que coincide con lo capturado. */
    async sustituirAjeno(id, { telefono, nombre }, cambio) {
      const { data, error } = await sb.rpc('marga_sustituir_cliente', {
        p_id: id,
        p_telefono: telefono,
        p_nombre: nombre,
        p_cambio: cambio,
      });
      if (error) throw new Error(error.message || 'No se pudo sustituir el cliente.');
      // Ya es de quien la sustituyó: aparece al momento, sin esperar a Realtime.
      const { id: _id, ...antes } = data ?? {};
      espejos.clients.poner(id, { ...antes, ...cambio });
      notify('clients');
    },

    // --- solo administrador (el servidor lo vuelve a comprobar) ---
    /** Resumen de publicidad y agencia: supabase/marga_publicidad.sql. */
    async publicidad(dias = 30) {
      const { data, error } = await sb.rpc('marga_panel_publicidad', { p_dias: dias });
      if (error) {
        // PGRST202 = la función no existe todavía en la base (falta aplicar el SQL).
        const e = new Error(error.message || 'No se pudo leer la publicidad.');
        e.sinInstalar = error.code === 'PGRST202';
        throw e;
      }
      return data;
    },
    /** Desglose del costo de IA de la agencia por rango de fechas: supabase/marga_costos_agencia.sql. */
    async costosAgencia(desde, hasta) {
      const { data, error } = await sb.rpc('marga_costos_agencia', { p_desde: desde, p_hasta: hasta });
      if (error) {
        const e = new Error(error.message || 'No se pudo leer el desglose de costos.');
        e.sinInstalar = error.code === 'PGRST202';
        throw e;
      }
      return data;
    },
    /** Panel "Alex IA" (embudo, reportes y propuestas del Supervisor, costos): supabase/alex_supervisor.sql. */
    async panelAlex(dias = 56) {
      const { data, error } = await sb.rpc('marga_panel_alex', { p_dias: dias });
      if (error) {
        const e = new Error(error.message || 'No se pudo leer el panel de Alex.');
        e.sinInstalar = error.code === 'PGRST202';
        throw e;
      }
      return data;
    },
    /** Resumen del día del admin (reportes, gasto, costos de IA, decisiones): supabase/marga_resumen_dia.sql. */
    async resumenDia() {
      const { data, error } = await sb.rpc('marga_resumen_dia');
      if (error) {
        const e = new Error(error.message || 'No se pudo leer el resumen del día.');
        e.sinInstalar = error.code === 'PGRST202';
        throw e;
      }
      return data;
    },
    /** Aprueba o rechaza una propuesta del Supervisor de Alex (la misma regla que el botón de Telegram). */
    async decidirAlex(id, accion) {
      const { data, error } = await sb.rpc('marga_alex_decidir', { p_id: id, p_accion: accion });
      if (error) throw new Error(error.message || 'No se pudo decidir.');
      return data;
    },
    /** Bandeja "Por decidir hoy" de la agencia: supabase/marga_centro_de_mando.sql. */
    async porDecidir() {
      const { data, error } = await sb.rpc('marga_por_decidir');
      if (error) {
        const e = new Error(error.message || 'No se pudo leer lo que hay por decidir.');
        e.sinInstalar = error.code === 'PGRST202';
        throw e;
      }
      return data;
    },
    /**
     * Decide algo de la agencia por la Edge Function marga-agencia, que llama al mismo webhook
     * que el botón de Telegram. Errores (incluido "no cambió") llegan como excepción en español.
     */
    async decidirAgencia(pedido) {
      const { data, error } = await sb.functions.invoke('marga-agencia', { body: pedido });
      if (error) throw new Error(await errorDeFuncion(error));
      return data;
    },
    /**
     * Avisa cuando cambia algo de la agencia (por ejemplo, Braulio decidió en Telegram). Realtime
     * respeta RLS: solo le llega al administrador (marga_centro_de_mando.sql). Devuelve cómo dejar
     * de escuchar.
     */
    escucharAgencia(cb) {
      const canal = sb.channel('marga-agencia');
      for (const tabla of ['creativo_ideas', 'ads_propuestas', 'creativo_campanas', 'creativo_cuentas', 'fb_comentarios']) {
        canal.on('postgres_changes', { event: '*', schema: 'public', table: tabla }, () => cb(tabla));
      }
      canal.subscribe();
      // Acciones de Bartersito en su propio canal: si la tabla todavía no está en Realtime
      // (falta marga_acciones_bartersito.sql), no tumba el aviso de las otras cinco.
      const acciones = sb.channel('marga-agencia-acciones')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'bartersito_acciones' }, () => cb('bartersito_acciones'));
      acciones.subscribe();
      return () => {
        sb.removeChannel(canal);
        sb.removeChannel(acciones);
      };
    },
    /** Mensaje a Bartersito por la Edge Function marga-bartersito. */
    async bartersito(texto) {
      const { data, error } = await sb.functions.invoke('marga-bartersito', { body: { texto } });
      if (error) {
        const e = new Error(await errorDeFuncion(error));
        // 404 = la función no está desplegada todavía.
        e.sinInstalar = error.context?.status === 404;
        throw e;
      }
      return data;
    },

    // --- clients ---
    getClients: () => espejos.clients.docs(),
    onClientsChange: (cb) => suscribir('clients', cb),
    setClient: (record) => set('clients', record),
    patchClient: (id, p) => patch('clients', id, p),
    patchClients: (patches) => patchMany('clients', patches),
    deleteClient: (id) => remove('clients', id),
    // Una sola transacción: o se borran el cliente y sus comisiones, o nada.
    async deleteClientConComisiones(id, comisionIds) {
      const comisionesAntes = espejos.comisiones.copia();
      retener('comisiones', comisionIds);
      for (const cid of comisionIds) espejos.comisiones.quitar(cid);
      notify('comisiones');
      try {
        await escribir(
          'clients',
          [id],
          (e) => e.quitar(id),
          rpc('marga_delete_client', { client_id: id, comision_ids: comisionIds }),
        );
      } catch (err) {
        espejos.comisiones.restaurar(comisionesAntes);
        notify('comisiones');
        throw err;
      } finally {
        soltar('comisiones', comisionIds);
      }
    },
    bulkSetClients: (records) => setMany('clients', records),
    async clearClients() {
      await removeMany('clients', espejos.clients.docs().map((c) => c.id));
    },

    // --- users ---
    getUsers: () => espejos.users.docs(),
    onUsersChange: (cb) => suscribir('users', cb),
    async getUserByUsername(username) {
      // Se busca en el espejo; si aún está vacío (login antes de cargar), se lee.
      const needle = String(username).trim().toLowerCase();
      let list = espejos.users.docs();
      if (list.length === 0) {
        list = (await leerTabla('users')).map((r) => ({ id: r.id, ...r.data }));
      }
      return list.find((u) => u.username.toLowerCase() === needle) ?? null;
    },
    setUser: (record) => set('users', record),
    patchUser: (id, p) => patch('users', id, p),
    deleteUser: (id) => remove('users', id),

    // --- citas ---
    getCitas: () => espejos.citas.docs(),
    onCitasChange: (cb) => suscribir('citas', cb),
    setCita: (record) => set('citas', record),
    patchCita: (id, p) => patch('citas', id, p),
    deleteCita: (id) => remove('citas', id),
    bulkSetCitas: (records) => setMany('citas', records),

    // --- buroAutorizaciones (log de solo-apéndice, sin patch/delete) ---
    getBuroAutorizaciones: () => espejos.buroAutorizaciones.docs(),
    onBuroAutorizacionesChange: (cb) => suscribir('buroAutorizaciones', cb),
    setBuroAutorizacion: (record) => set('buroAutorizaciones', record),

    // --- comisiones ---
    getComisiones: () => espejos.comisiones.docs(),
    onComisionesChange: (cb) => suscribir('comisiones', cb),
    setComision: (record) => set('comisiones', record),
    patchComision: (id, p) => patch('comisiones', id, p),
    deleteComision: (id) => remove('comisiones', id),
    patchComisiones: (patches) => patchMany('comisiones', patches),

    // --- cotizaciones (log de solo-apéndice) ---
    getCotizaciones: () => espejos.cotizaciones.docs(),
    onCotizacionesChange: (cb) => suscribir('cotizaciones', cb),
    setCotizacion: (record) => set('cotizaciones', record),

    // --- notificaciones ---
    getNotificaciones: () => espejos.notificaciones.docs(),
    onNotificacionesChange: (cb) => suscribir('notificaciones', cb),
    setNotificacion: (record) => set('notificaciones', record),
    patchNotificaciones: (patches) => patchMany('notificaciones', patches),
    deleteNotificaciones: (ids) => removeMany('notificaciones', ids),

    // --- config (documento único config/comisiones) ---
    getConfig,
    onConfigChange(cb) {
      configListeners.add(cb);
      cb(getConfig());
      return () => configListeners.delete(cb);
    },
    setConfig: (p) => mergeConfig('comisiones', p),

    // --- disponibilidad de motos (documento único config/disponibilidad) ---
    getDisponibilidad,
    onDisponibilidadChange(cb) {
      disponibilidadListeners.add(cb);
      cb(getDisponibilidad());
      return () => disponibilidadListeners.delete(cb);
    },
    // Un campo por moto; el nombre ("DNM 2.5") es una llave literal del jsonb.
    setDisponibilidadMoto: (nombre, registro) => mergeConfig('disponibilidad', { [nombre]: registro }),
  };
}
