import React, { useState, useEffect } from 'react';
import {
  getAllTimeRecords,
  createManualTimeRecord,
  updateTimeRecord,
  cleanOrphanTimeRecords,
  exportTimeRecordsCSV,
  exportTimeRecordsPDF,
  getUsers,
  getAllLeaveRequests,
  updateLeaveRequestStatus
} from '../services/api';

const TimeTrackingAdmin = () => {
  // Pestaña Activa
  const [tabActiva, setTabActiva] = useState('fichajes'); // 'fichajes' | 'vacaciones'

  // Filtros
  const [mesSeleccionado, setMesSeleccionado] = useState(
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date()).substring(0, 7)
  );
  const [usuarioSeleccionado, setUsuarioSeleccionado] = useState('todos');
  const [usuarios, setUsuarios] = useState([]);
  const [filtroEstadoPermiso, setFiltroEstadoPermiso] = useState('TODOS');

  // Datos Fichajes
  const [registros, setRegistros] = useState([]);
  const [totalHuerfanos, setTotalHuerfanos] = useState(0);
  const [limpiandoHuerfanos, setLimpiandoHuerfanos] = useState(false);
  const [resumen, setResumen] = useState(null);
  const [permisosAprobados, setPermisosAprobados] = useState([]);

  // Datos Vacaciones / Permisos
  const [solicitudesPermiso, setSolicitudesPermiso] = useState([]);
  const [cargandoPermisos, setCargandoPermisos] = useState(false);
  const [procesandoPermiso, setProcesandoPermiso] = useState(false);

  const [cargando, setCargando] = useState(true);
  const [descargando, setDescargando] = useState(false);
  const [mensaje, setMensaje] = useState(null);

    // Modales
  const [modalManualAbierto, setModalManualAbierto] = useState(false);
  const [modalEdicionAbierto, setModalEdicionAbierto] = useState(false);
  const [modalAuditAbierto, setModalAuditAbierto] = useState(false);
  const [modalExcesoAbierto, setModalExcesoAbierto] = useState(false);
  const [registroSeleccionado, setRegistroSeleccionado] = useState(null);

  // Gestión de Excesos
  const [formExceso, setFormExceso] = useState({
    recordId: '',
    estado: 'APROBADA',
    horasValidadas: 0,
    motivo: ''
  });


  // Formulario Manual
  const [formManual, setFormManual] = useState({
    usuarioId: '',
    tipo: 'ENTRADA',
    fecha: new Date().toISOString().substring(0, 10),
    hora: '08:00',
    observaciones: '',
    motivo: ''
  });

  // Formulario Edición
  const [formEdicion, setFormEdicion] = useState({
    id: '',
    tipo: 'ENTRADA',
    fecha: '',
    hora: '',
    observaciones: '',
    motivo: ''
  });

  // Cargar lista de operarios y usuarios
  useEffect(() => {
    getUsers()
      .then((res) => {
        setUsuarios(res.data || []);
      })
      .catch((err) => console.error('Error al cargar usuarios:', err));
  }, []);

  const esFiltroUsuarioReal = (val) => (
    Boolean(val) && val !== 'todos' && val !== '__huerfanos__' && val !== '__sin_huerfanos__'
  );

  // Cargar registros de fichajes con filtros
  const cargarRegistros = async () => {
    setCargando(true);
    try {
      const params = {
        mes: mesSeleccionado
      };
      if (esFiltroUsuarioReal(usuarioSeleccionado)) {
        params.usuarioId = usuarioSeleccionado;
      }

        const res = await getAllTimeRecords(params);
      setRegistros(res.data.registros || []);
      setTotalHuerfanos(res.data.totalHuerfanos || 0);
      setResumen(res.data.resumen || null);
      setPermisosAprobados(res.data.permisosAprobados || []);
    } catch (err) {
      console.error('Error al cargar registros horarios:', err);
      setMensaje({ tipo: 'error', texto: 'No se pudieron cargar los registros de control horario.' });
    } finally {
      setCargando(false);
    }
  };

  // Limpiar registros huérfanos antiguos (donde el usuario fue borrado físicamente en el pasado)
  const handleLimpiarHuerfanos = async () => {
    if (!window.confirm(`⚠️ Se eliminarán únicamente los ${totalHuerfanos} registro(s) huérfano(s) cuyo empleado ya no existe en base de datos.\nLos fichajes de empleados activos o dados de baja lógica se conservarán intactos. ¿Continuar?`)) {
      return;
    }
    setLimpiandoHuerfanos(true);
    try {
      const res = await cleanOrphanTimeRecords();
      setMensaje({ tipo: 'exito', texto: res.data?.message || 'Registros huérfanos limpiados.' });
      setTimeout(() => setMensaje(null), 5000);
      if (usuarioSeleccionado === '__huerfanos__') {
        setUsuarioSeleccionado('todos');
      }
      await cargarRegistros();
    } catch (err) {
      console.error('Error al limpiar huérfanos:', err);
      alert(err.response?.data?.message || 'Error al limpiar registros huérfanos.');
    } finally {
      setLimpiandoHuerfanos(false);
    }
  };

  // Cargar solicitudes de vacaciones y permisos
  const cargarPermisos = async () => {
    setCargandoPermisos(true);
    try {
      const params = {};
      if (esFiltroUsuarioReal(usuarioSeleccionado)) {
        params.usuarioId = usuarioSeleccionado;
      }
      if (filtroEstadoPermiso !== 'TODOS') {
        params.estado = filtroEstadoPermiso;
      }
      const res = await getAllLeaveRequests(params);
      setSolicitudesPermiso(res.data || []);
    } catch (err) {
      console.error('Error al cargar permisos:', err);
    } finally {
      setCargandoPermisos(false);
    }
  };

  // Acción rápida 1 clic: Aprobar o Rechazar solicitud
  const handleCambiarEstadoPermiso = async (id, nuevoEstado) => {
    if (procesandoPermiso) return;
    setProcesandoPermiso(true);

    try {
      let comentariosAdmin = '';
      if (nuevoEstado === 'RECHAZADA') {
        comentariosAdmin = prompt('Indica el motivo del rechazo para conocimiento del operario (opcional):') || '';
      }

      const res = await updateLeaveRequestStatus(id, {
        estado: nuevoEstado,
        comentariosAdmin
      });

      setMensaje({ tipo: 'exito', texto: res.data.message });
      setTimeout(() => setMensaje(null), 4000);

      // Recargar ambas listas para que el control horario se actualice automáticamente
      await cargarPermisos();
      await cargarRegistros();
    } catch (err) {
      console.error('Error al actualizar solicitud de permiso:', err);
      alert(err.response?.data?.message || 'Error al actualizar el estado de la solicitud.');
    } finally {
      setProcesandoPermiso(false);
    }
  };

  useEffect(() => {
    cargarRegistros();
    cargarPermisos();
  }, [mesSeleccionado, usuarioSeleccionado, filtroEstadoPermiso]);

  // DESCARGA RÁPIDA PDF PARA INSPECCIÓN DE TRABAJO
  const handleDescargarPDF = async () => {
    setDescargando(true);
    try {
      const params = { mes: mesSeleccionado };
      if (esFiltroUsuarioReal(usuarioSeleccionado)) {
        params.usuarioId = usuarioSeleccionado;
      }

      const res = await exportTimeRecordsPDF(params);
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Inspeccion_Trabajo_Registro_Jornada_${mesSeleccionado}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      setMensaje({ tipo: 'exito', texto: '📄 Informe Oficial para Inspección de Trabajo descargado con éxito.' });
      setTimeout(() => setMensaje(null), 4000);
    } catch (err) {
      console.error('Error descargando PDF:', err);
      setMensaje({ tipo: 'error', texto: 'Error al generar el PDF de registro horario.' });
    } finally {
      setDescargando(false);
    }
  };

  // EXPORTAR CSV / EXCEL
  const handleDescargarCSV = async () => {
    setDescargando(true);
    try {
      const params = { mes: mesSeleccionado };
      if (esFiltroUsuarioReal(usuarioSeleccionado)) {
        params.usuarioId = usuarioSeleccionado;
      }

      const res = await exportTimeRecordsCSV(params);
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Registro_Horario_${mesSeleccionado}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      setMensaje({ tipo: 'exito', texto: '📊 Archivo CSV para Excel descargado con éxito.' });
      setTimeout(() => setMensaje(null), 4000);
    } catch (err) {
      console.error('Error descargando CSV:', err);
      setMensaje({ tipo: 'error', texto: 'Error al generar el archivo CSV.' });
    } finally {
      setDescargando(false);
    }
  };

  // ENVIAR ALTA MANUAL DE FICHAJE
  const handleGuardarManual = async (e) => {
    e.preventDefault();
    if (!formManual.motivo.trim()) {
      alert('Por exigencia legal (RD-ley 8/2019), debe especificar el motivo justificado del fichaje manual.');
      return;
    }

    try {
      const fechaHoraISO = `${formManual.fecha}T${formManual.hora}:00`;
      const payload = {
        usuarioId: formManual.usuarioId,
        tipo: formManual.tipo,
        timestamp: new Date(fechaHoraISO),
        fecha: formManual.fecha,
        hora: formManual.hora,
        observaciones: formManual.observaciones,
        motivo: formManual.motivo
      };

      await createManualTimeRecord(payload);
      setModalManualAbierto(false);
      setFormManual({
        usuarioId: '',
        tipo: 'ENTRADA',
        fecha: new Date().toISOString().substring(0, 10),
        hora: '08:00',
        observaciones: '',
        motivo: ''
      });
      setMensaje({ tipo: 'exito', texto: '✅ Fichaje manual creado y auditado conforme a la ley.' });
      setTimeout(() => setMensaje(null), 4000);
      cargarRegistros();
    } catch (err) {
      console.error('Error al guardar manual:', err);
      alert(err.response?.data?.message || 'Error al guardar el fichaje manual');
    }
  };

  // ABRIR MODAL DE ALTA MANUAL CON CONTEXTO OPCIONAL (EMPLEADO / FECHA)
  const abrirModalManualConContexto = (usuarioIdPreset = '', fechaPreset = '') => {
    const hoyMadrid = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());
    setFormManual({
      usuarioId: usuarioIdPreset || (esFiltroUsuarioReal(usuarioSeleccionado) ? usuarioSeleccionado : ''),
      tipo: 'ENTRADA',
      fecha: fechaPreset || hoyMadrid,
      hora: '08:00',
      observaciones: '',
      motivo: ''
    });
    setModalManualAbierto(true);
  };

  // ABRIR MODAL EDICIÓN AUDITADA
  const abrirEdicion = (reg) => {
    const d = new Date(reg.timestamp);
    const horaFormato = d.toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Europe/Madrid'
    });

    setFormEdicion({
      id: reg._id,
      tipo: reg.tipo,
      fecha: reg.fecha,
      hora: horaFormato,
      observaciones: reg.observaciones || '',
      motivo: ''
    });
    setModalEdicionAbierto(true);
  };

  // ENVIAR EDICIÓN AUDITADA
  const handleGuardarEdicion = async (e) => {
    e.preventDefault();
    if (!formEdicion.motivo.trim()) {
      alert('Por exigencia legal (RD-ley 8/2019), debe detallar el motivo justificado de la modificación.');
      return;
    }

    try {
      const fechaHoraISO = `${formEdicion.fecha}T${formEdicion.hora}:00`;
      const payload = {
        tipo: formEdicion.tipo,
        timestamp: new Date(fechaHoraISO),
        fecha: formEdicion.fecha,
        hora: formEdicion.hora,
        observaciones: formEdicion.observaciones,
        motivo: formEdicion.motivo
      };

      await updateTimeRecord(formEdicion.id, payload);
      setModalEdicionAbierto(false);
      setMensaje({ tipo: 'exito', texto: '✅ Registro horario corregido con trazabilidad y pista de auditoría guardada.' });
      setTimeout(() => setMensaje(null), 4000);
      cargarRegistros();
    } catch (err) {
      console.error('Error al actualizar fichaje:', err);
      alert(err.response?.data?.message || 'Error al actualizar el registro');
    }
  };

    // ABRIR MODAL DE AUDITORÍA (AUDIT TRAIL)
  const verAuditoria = (reg) => {
    setRegistroSeleccionado(reg);
    setModalAuditAbierto(true);
  };

  // ABRIR MODAL DE VALIDACIÓN DE EXCESO
  const abrirGestionExceso = (dia) => {
    const regSalida = dia.registros.find((r) => r.tipo === 'SALIDA');
    if (!regSalida) {
      alert('No se puede validar el exceso sin un registro de salida.');
      return;
    }

    setFormExceso({
      recordId: regSalida._id,
      estado: regSalida.estadoExceso || 'APROBADA',
      horasValidadas: regSalida.horasExcesoValidadas || dia.excesoPendiente || 0,
      motivo: ''
    });
    setRegistroSeleccionado(regSalida);
    setModalExcesoAbierto(true);
  };

  const handleGuardarExceso = async (e) => {
    e.preventDefault();
    try {
      await updateTimeRecord(formExceso.recordId, {
        validarExceso: true, // Flag para el servicio API
        estado: formExceso.estado,
        horasValidadas: formExceso.horasValidadas,
        motivo: formExceso.motivo
      });
      setModalExcesoAbierto(false);
      setMensaje({ tipo: 'exito', texto: '✅ Exceso de jornada gestionado correctamente.' });
      setTimeout(() => setMensaje(null), 4000);
      cargarRegistros();
    } catch (err) {
      console.error('Error al gestionar exceso:', err);
      alert(err.response?.data?.message || 'Error al validar el exceso');
    }
  };


  const formatDuration = (decimalHours) => {
    if (decimalHours === undefined || decimalHours === null || isNaN(decimalHours)) return '0h 00m';
    const totalMinutes = Math.round(parseFloat(decimalHours) * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${h}h ${m < 10 ? '0' : ''}${m}m`;
  };

  const formatearHora = (date) => {
    if (!date) return '--:--';
    return new Date(date).toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Madrid'
    });
  };

  const getMadridDateISO = (date = new Date()) => {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(date);
  };

  const getMadridMinutesOfDay = (date) => {
    const str = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Madrid',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date(date));
    const [h, m] = str.split(':').map(Number);
    return (h === 24 ? 0 : h) * 60 + m;
  };

  const formatMinutesDuration = (mins) => {
    if (!mins || isNaN(mins) || mins <= 0) return '0h 00m';
    const rounded = Math.round(mins);
    const h = Math.floor(rounded / 60);
    const m = rounded % 60;
    return `${h}h ${m < 10 ? '0' : ''}${m}m`;
  };

  const formatearFechaBonita = (fechaStr) => {
    if (!fechaStr) return '';
    const [y, m, d] = fechaStr.split('-').map(Number);
    const refDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const texto = refDate.toLocaleDateString('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Europe/Madrid'
    });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  };

  const formatearHorarioLabel = (horario) => {
    const tramos = horario?.tramos;
    if (!Array.isArray(tramos) || tramos.length === 0) {
      return 'Continua: 08:00 - 16:00';
    }
    if (horario?.tipoJornada === 'partida' && tramos.length > 1) {
      return `Partida: ${tramos.map((t) => `${t.inicio}-${t.fin}`).join(' · ')}`;
    }
    return `Continua: ${tramos[0].inicio} - ${tramos[0].fin}`;
  };

  // Construye segmentos para la barra 00–24h y calcula la duración asociada a cada fila Entrada/Pausa/Salida
  const analizarDiaVisual = (regsDelDia = [], fechaStr = '') => {
    const ordenados = [...regsDelDia].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    const segmentos = [];
    const duracionPorRegistro = {};

    let inicioTrabajoTs = null;
    let inicioPausaTs = null;

    ordenados.forEach((r) => {
      if (r.tipo === 'ENTRADA') {
        inicioTrabajoTs = new Date(r.timestamp);
      } else if (r.tipo === 'PAUSA_INICIO') {
        if (inicioTrabajoTs) {
          const finTs = new Date(r.timestamp);
          const mins = Math.max(0, (finTs - inicioTrabajoTs) / 60000);
          duracionPorRegistro[r._id] = mins;
          segmentos.push({
            tipo: 'trabajo',
            startMin: getMadridMinutesOfDay(inicioTrabajoTs),
            endMin: getMadridMinutesOfDay(finTs),
            label: `${formatearHora(inicioTrabajoTs)} - ${formatearHora(finTs)} (${formatMinutesDuration(mins)})`
          });
          inicioTrabajoTs = null;
        }
        inicioPausaTs = new Date(r.timestamp);
      } else if (r.tipo === 'PAUSA_FIN') {
        if (inicioPausaTs) {
          const finTs = new Date(r.timestamp);
          const mins = Math.max(0, (finTs - inicioPausaTs) / 60000);
          duracionPorRegistro[r._id] = mins;
          segmentos.push({
            tipo: 'pausa',
            startMin: getMadridMinutesOfDay(inicioPausaTs),
            endMin: getMadridMinutesOfDay(finTs),
            label: `Pausa ${formatearHora(inicioPausaTs)} - ${formatearHora(finTs)} (${formatMinutesDuration(mins)})`
          });
          inicioPausaTs = null;
        }
        inicioTrabajoTs = new Date(r.timestamp);
      } else if (r.tipo === 'SALIDA') {
        const finTs = new Date(r.timestamp);
        if (inicioTrabajoTs) {
          const mins = Math.max(0, (finTs - inicioTrabajoTs) / 60000);
          duracionPorRegistro[r._id] = mins;
          segmentos.push({
            tipo: r.origen === 'cierre_automatico' ? 'trabajo_auto' : 'trabajo',
            startMin: getMadridMinutesOfDay(inicioTrabajoTs),
            endMin: getMadridMinutesOfDay(finTs),
            label: `${formatearHora(inicioTrabajoTs)} - ${formatearHora(finTs)} (${formatMinutesDuration(mins)})`
          });
          inicioTrabajoTs = null;
        }
        if (inicioPausaTs) {
          const mins = Math.max(0, (finTs - inicioPausaTs) / 60000);
          segmentos.push({
            tipo: 'pausa',
            startMin: getMadridMinutesOfDay(inicioPausaTs),
            endMin: getMadridMinutesOfDay(finTs),
            label: `Pausa ${formatearHora(inicioPausaTs)} - ${formatearHora(finTs)} (${formatMinutesDuration(mins)})`
          });
          inicioPausaTs = null;
        }
      }
    });

    // Si hay un tramo abierto hoy, mostrar segmento en curso hasta la hora actual en Madrid
    if (inicioTrabajoTs && fechaStr === getMadridDateISO()) {
      const now = new Date();
      const mins = Math.max(0, (now - inicioTrabajoTs) / 60000);
      segmentos.push({
        tipo: 'en_curso',
        startMin: getMadridMinutesOfDay(inicioTrabajoTs),
        endMin: Math.max(getMadridMinutesOfDay(inicioTrabajoTs) + 12, getMadridMinutesOfDay(now)),
        label: `En curso desde ${formatearHora(inicioTrabajoTs)} (${formatMinutesDuration(mins)})`
      });
    }

    return { ordenados, segmentos, duracionPorRegistro };
  };

  // Agrupar días calculados por empleado para los bloques visuales
  const bloquesPorEmpleado = React.useMemo(() => {
    const dias = resumen?.dias || [];
    const mapa = {};

    dias.forEach((dia) => {
      if (!dia.registros || dia.registros.length === 0) return;
      const uId = dia.usuarioId || 'huerfano__eliminado';
      if (!mapa[uId]) {
        const userFromList = usuarios.find((u) => String(u._id) === String(uId));
        mapa[uId] = {
          usuarioId: uId,
          nombre: dia.usuarioNombre || userFromList?.nombre || 'Empleado eliminado',
          dni: dia.usuarioDni || userFromList?.dni || 'Sin DNI',
          rol: dia.usuarioRol || userFromList?.rol || 'operario',
          usuarioActivo: dia.usuarioActivo !== undefined ? dia.usuarioActivo : true,
          esHuerfano: Boolean(dia.esHuerfano),
          horario: dia.usuarioHorario || userFromList?.horario,
          totalHoras: 0,
          horasOrdinarias: 0,
          horasExtra: 0,
          dias: []
        };
      }
      mapa[uId].totalHoras += dia.totalHoras || 0;
      mapa[uId].horasOrdinarias += dia.horasOrdinarias || 0;
      mapa[uId].horasExtra += dia.horasExtra || 0;
      mapa[uId].dias.push(dia);
    });

    let bloques = Object.values(mapa)
      .map((emp) => ({
        ...emp,
        dias: [...emp.dias].sort((a, b) => b.fecha.localeCompare(a.fecha))
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));

    if (usuarioSeleccionado === '__huerfanos__') {
      bloques = bloques.filter((b) => b.esHuerfano);
    } else if (usuarioSeleccionado === '__sin_huerfanos__') {
      bloques = bloques.filter((b) => !b.esHuerfano);
    }

    return bloques;
  }, [resumen, usuarios, usuarioSeleccionado]);

  const tiposBadge = {
    ENTRADA: { label: 'Entrada', bg: '#d1fae5', color: '#065f46', icon: '🟢' },
    PAUSA_INICIO: { label: 'Pausa (Inicio)', bg: '#fef3c7', color: '#92400e', icon: '⏸️' },
    PAUSA_FIN: { label: 'Pausa (Fin)', bg: '#dbeafe', color: '#1e40af', icon: '▶️' },
    SALIDA: { label: 'Salida', bg: '#fee2e2', color: '#991b1b', icon: '🔴' }
  };

  return (
    <div className="vista-dashboard">
      
      {/* CABECERA PRINCIPAL */}
      <div className="header-dashboard">
        <div className="header-text-block">
          <h2>⏰ Auditoría y Control Horario (RD-ley 8/2019)</h2>
          <p className="subtitulo-dashboard">
            Supervisión legal de jornada laboral, trazabilidad inalterable y generación de informes oficiales para la Inspección de Trabajo.
          </p>
        </div>

        {/* BOTÓN RÁPIDO INSPECCIÓN DE TRABAJO */}
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            onClick={handleDescargarPDF}
            disabled={descargando}
            className="boton-inspeccion-trabajo"
          >
            🚨 {descargando ? 'Generando PDF...' : 'DESCARGA INSPECCIÓN DE TRABAJO (PDF)'}
          </button>
          
          <button
            onClick={handleDescargarCSV}
            disabled={descargando}
            className="boton-accion-secundario"
          >
            📊 Exportar Excel / CSV
          </button>

          <button
            onClick={() => abrirModalManualConContexto()}
            className="boton-accion-primario"
          >
            ➕ Fichaje Manual
          </button>
        </div>
      </div>

      {/* MENSAJE DE ESTADO */}
      {mensaje && (
        <div className={`alerta-sistema ${mensaje.tipo}`}>
          {mensaje.texto}
        </div>
      )}

      {/* SELECTOR DE PESTAÑAS: CONTROL HORARIO VS GESTIÓN DE VACACIONES */}
      <div className="pestanas-admin-horario">
        <button
          onClick={() => setTabActiva('fichajes')}
          className={`boton-pestana-admin ${tabActiva === 'fichajes' ? 'activa' : ''}`}
        >
          ⏰ Registro Horario y Fichajes
        </button>
        <button
          onClick={() => setTabActiva('vacaciones')}
          className={`boton-pestana-admin ${tabActiva === 'vacaciones' ? 'activa' : ''}`}
        >
          🏖️ Solicitudes de Vacaciones y Permisos
          {solicitudesPermiso.filter(s => s.estado === 'PENDIENTE').length > 0 && (
            <span className="badge-contador-pendientes">
              {solicitudesPermiso.filter(s => s.estado === 'PENDIENTE').length} pendientes
            </span>
          )}
        </button>
      </div>

      {/* ========================================================================= */}
      {/* PESTAÑA 1: CONTROL HORARIO Y FICHAJES (RD-LEY 8/2019) */}
      {/* ========================================================================= */}
      {tabActiva === 'fichajes' && (
        <>
          {/* BARRA DE FILTROS */}
          <div className="barra-filtros-horario">
            <div className="filtro-item">
              <label>📅 Mes de Liquidación:</label>
              <input
                type="month"
                value={mesSeleccionado}
                onChange={(e) => setMesSeleccionado(e.target.value)}
                className="input-filtro"
              />
            </div>

            <div className="filtro-item">
              <label>👤 Filtrar por Trabajador:</label>
              <select
                value={usuarioSeleccionado}
                onChange={(e) => setUsuarioSeleccionado(e.target.value)}
                className="select-filtro"
              >
                <option value="todos">👥 Todos los empleados (incl. bajas/eliminados)</option>
                <option value="__sin_huerfanos__">✅ Ocultar registros huérfanos</option>
                <option value="__huerfanos__">👻 Solo registros huérfanos</option>
                {usuarios.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.nombre} ({u.dni || 'Sin DNI'}) - {u.rol}
                  </option>
                ))}
              </select>
            </div>

            <button onClick={cargarRegistros} className="boton-recargar-filtro">
              🔄 Actualizar
            </button>
          </div>

          {/* TARJETAS DE MÉTRICAS / KPIS DEL PERÍODO */}
          <div className="kpi-grid-horario">
            <div className="tarjeta-kpi-horario">
              <span className="kpi-titulo">Total Fichajes Registrados</span>
              <strong className="kpi-valor">{registros.length}</strong>
              <span className="kpi-sub">En el período seleccionado</span>
            </div>

                        <div className="tarjeta-kpi-horario">
              <span className="kpi-titulo">Horas Ordinarias</span>
              <strong className="kpi-valor" style={{ color: '#0284c7' }}>
                {formatDuration(resumen?.totalHorasOrdinarias)}
              </strong>
              <span className="kpi-sub">Jornada ordinaria (máx. 8h/día)</span>
            </div>

            <div className="tarjeta-kpi-horario">
              <span className="kpi-titulo">Horas Extraordinarias</span>
              <strong
                className="kpi-valor"
                style={{ color: (resumen?.totalHorasExtra || 0) > 0 ? '#dc2626' : '#16a34a' }}
              >
                {formatDuration(resumen?.totalHorasExtra)}
              </strong>
              <span className="kpi-sub">Excesos sujetos a compensación</span>
            </div>

            <div className="tarjeta-kpi-horario">
              <span className="kpi-titulo">Tiempo Total Efectivo</span>
              <strong className="kpi-valor" style={{ color: '#0f172a' }}>
                {formatDuration(resumen?.totalHorasTrabajadas)}
              </strong>
              <span className="kpi-sub">Horas netas computables</span>
            </div>
          </div>

          {/* AVISO DE VACACIONES / PERMISOS APROBADOS EN EL MES */}
          {permisosAprobados.length > 0 && (
            <div className="banner-permisos-aprobados-info">
              <span className="icono-banner-permisos">🏖️</span>
              <div>
                <strong>Ausencias Justificadas en el Mes ({permisosAprobados.length}):</strong>
                <p style={{ margin: '4px 0 0 0', fontSize: '12px' }}>
                  Los siguientes empleados tienen vacaciones o permisos aprobados en este período, por lo que sus ausencias no computan como falta de jornada:
                </p>
                <div className="chips-permisos-contenedor">
                  {permisosAprobados.map((p) => (
                    <span key={p._id} className="chip-permiso-aprobado">
                      👤 {p.usuario?.nombre}: <strong>{p.tipo.replace('_', ' ')}</strong> ({p.fechaInicio} al {p.fechaFin})
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* AVISO Y LIMPIEZA CONTROLADA DE REGISTROS HUÉRFANOS */}
          {totalHuerfanos > 0 && (
            <div className="banner-huerfanos-horario">
              <div>
                <strong>👻 Detectados {totalHuerfanos} registro(s) huérfano(s) de empleados eliminados anteriormente</strong>
                <p style={{ margin: '2px 0 0 0', fontSize: '12px' }}>
                  Los nuevos empleados dados de baja conservan su nombre y DNI. Puedes filtrar estos registros antiguos o limpiarlos si no corresponden a histórico necesario.
                </p>
              </div>
              <button
                onClick={handleLimpiarHuerfanos}
                disabled={limpiandoHuerfanos}
                className="boton-limpiar-huerfanos"
              >
                {limpiandoHuerfanos ? '⏳ Limpiando...' : '🧹 Limpiar huérfanos'}
              </button>
            </div>
          )}

          {/* BLOQUES DE JORNADAS POR EMPLEADO (ESTRUCTURA VISUAL POR DÍAS + BARRA 00-24H) */}
          <div className="tabla-contenedor-horario">
            <div className="tabla-header-info">
              <h3>📋 Jornadas y Trazabilidad por Empleado</h3>
              <span className="badge-legal-info">Inalterabilidad protegida por RD-ley 8/2019</span>
            </div>

        {cargando ? (
          <div style={{ padding: '30px', textAlign: 'center', color: '#64748b' }}>
            ⏳ Consultando base de datos de control horario...
          </div>
        ) : bloquesPorEmpleado.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
            📭 No hay fichajes registrados para los filtros seleccionados ({mesSeleccionado}).
          </div>
        ) : (
          <div className="jornadas-empleados-lista">
            {bloquesPorEmpleado.map((empleado) => (
              <div key={empleado.usuarioId} className="bloque-empleado-horario">
                {/* CABECERA DEL EMPLEADO CON RESUMEN Y BOTÓN AÑADIR FICHAJE */}
                <div className="bloque-empleado-header">
                  <div className="empleado-identidad">
                    <div className="empleado-avatar-circulo">
                      {(empleado.nombre || 'O').slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="empleado-nombre-fila">
                        <strong>{empleado.nombre}</strong>
                        {empleado.esHuerfano ? (
                          <span className="badge-estado-huerfano">👻 Empleado eliminado</span>
                        ) : empleado.usuarioActivo === false ? (
                          <span className="badge-estado-baja">🔒 Baja</span>
                        ) : null}
                        {!empleado.esHuerfano && (
                          <span className="chip-horario-empleado">
                            🕒 {formatearHorarioLabel(empleado.horario)}
                          </span>
                        )}
                      </div>
                      <div className="empleado-meta-sub">
                        DNI: {empleado.dni || 'Sin DNI'} · {empleado.dias.length} jornada{empleado.dias.length !== 1 ? 's' : ''}
                      </div>
                    </div>
                  </div>

                  <div className="empleado-resumen-acciones">
                    <div className="empleado-totales-pills">
                      <span className="pill-total-emp">
                        ⏱️ Total: <strong>{formatDuration(empleado.totalHoras)}</strong>
                      </span>
                      <span className="pill-ord-emp">
                        Ord: <strong>{formatDuration(empleado.horasOrdinarias)}</strong>
                      </span>
                      {empleado.horasExtra > 0 && (
                        <span className="pill-extra-emp">
                          Extra: <strong>{formatDuration(empleado.horasExtra)}</strong>
                        </span>
                      )}
                    </div>

                    {!empleado.esHuerfano && (
                      <button
                        onClick={() => abrirModalManualConContexto(empleado.usuarioId)}
                        className="boton-accion-primario"
                        style={{ padding: '7px 12px', fontSize: '12px' }}
                      >
                        ➕ Añadir fichaje
                      </button>
                    )}
                  </div>
                </div>

                {/* TARJETAS POR DÍA */}
                <div className="tarjetas-dias-grid">
                  {empleado.dias.map((dia) => {
                    const { ordenados, segmentos, duracionPorRegistro } = analizarDiaVisual(dia.registros, dia.fecha);
                    const marcasHoras = ['00', '04', '08', '12', '16', '20', '24'];

                    return (
                      <div key={`${empleado.usuarioId}_${dia.fecha}`} className="tarjeta-dia-jornada">
                        {/* CABECERA DEL DÍA */}
                        <div className="tarjeta-dia-header">
                          <div className="dia-fecha-titulo">
                            <strong>📅 {formatearFechaBonita(dia.fecha)}</strong>
                            <span className="dia-fecha-iso">({dia.fecha})</span>
                            {dia.cierreAutomatico && (
                              <span className="badge-cierre-auto" title="Contiene salida registrada automáticamente al fin de tramo teórico">
                                🤖 Cierre automático
                              </span>
                            )}
                            {dia.tieneEntradaFueraHorario && (
                              <span className="badge-fuera-horario" title="Contiene una entrada registrada fuera de su turno asignado">
                                ⚠️ Fuera de horario
                              </span>
                            )}
                          </div>

                                                    <div className="dia-totales-badges">
                            <span className="badge-dia-pausa">
                              ☕ Pausa: <strong>{formatMinutesDuration(dia.minutosPausa)}</strong>
                            </span>
                            <span className="badge-dia-total">
                              ⏱️ Total día: <strong>{formatDuration(dia.totalHoras)}</strong>
                            </span>
                            {dia.horasExtra > 0 && (
                              <span className="badge-dia-extra" style={{ backgroundColor: '#f5f3ff', color: '#5b21b6', border: '1px solid #ddd6fe' }}>
                                ⭐ {formatDuration(dia.horasExtra)} extra validadas
                              </span>
                            )}
                            {dia.excesoPendiente > 0 && (
                              <button
                                onClick={() => abrirGestionExceso(dia)}
                                className="badge-dia-exceso-pendiente"
                                title="Click para validar o compensar este exceso de jornada"
                              >
                                ⏳ {formatDuration(dia.excesoPendiente)} exceso pendiente
                              </button>
                            )}
                            {!empleado.esHuerfano && (

                              <button
                                onClick={() => abrirModalManualConContexto(empleado.usuarioId, dia.fecha)}
                                className="boton-mini-dia-anadir"
                                title={`Añadir fichaje el ${dia.fecha}`}
                              >
                                + Fichaje
                              </button>
                            )}
                          </div>
                        </div>

                        {/* BARRA HORARIA 00 A 24 */}
                        <div className="timeline-24h-contenedor">
                          <div className="timeline-24h-barra">
                            {segmentos.map((seg, sIdx) => {
                              const leftPct = Math.max(0, Math.min(100, (seg.startMin / 1440) * 100));
                              const widthPct = Math.max(0.8, Math.min(100 - leftPct, ((seg.endMin - seg.startMin) / 1440) * 100));
                              return (
                                <div
                                  key={sIdx}
                                  className={`timeline-segmento seg-${seg.tipo}`}
                                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                  title={seg.label}
                                />
                              );
                            })}
                          </div>
                          <div className="timeline-24h-escala">
                            {marcasHoras.map((h) => (
                              <span key={h}>{h}:00</span>
                            ))}
                          </div>
                        </div>

                        {/* FILAS DE ENTRADA, PAUSA Y SALIDA */}
                        <div className="filas-fichajes-dia">
                          {ordenados.map((reg) => {
                            const itemTipo = tiposBadge[reg.tipo] || { label: reg.tipo, bg: '#e2e8f0', color: '#334155', icon: '📍' };
                            const tieneAudit = reg.auditTrail && reg.auditTrail.length > 0;
                            const esManual = reg.origen === 'manual_admin';
                            const esAuto = reg.origen === 'cierre_automatico';
                            const duracionMin = duracionPorRegistro[reg._id];

                            return (
                              <div key={reg._id} className="fila-fichaje-item">
                                <div className="fila-fichaje-tipo-hora">
                                  <span
                                    className="badge-tipo-fichaje"
                                    style={{ backgroundColor: itemTipo.bg, color: itemTipo.color }}
                                  >
                                    {itemTipo.icon} {itemTipo.label}
                                  </span>
                                  <strong className="fila-fichaje-hora">{formatearHora(reg.timestamp)}</strong>
                                  {duracionMin !== undefined && (
                                    <span className="badge-duracion-tramo">
                                      ⏱ {formatMinutesDuration(duracionMin)}
                                    </span>
                                  )}
                                </div>

                                <div className="fila-fichaje-meta">
                                  {reg.geolocalizacion?.capturada ? (
                                    <a
                                      href={`https://www.google.com/maps?q=${reg.geolocalizacion.latitud},${reg.geolocalizacion.longitud}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="enlace-gps-maps"
                                      title="Ver en Google Maps"
                                      style={{ fontSize: '11px' }}
                                    >
                                      🛰️ GPS (±{Math.round(reg.geolocalizacion.precision || 0)}m) ↗
                                    </a>
                                  ) : (
                                    <span style={{ fontSize: '11px', color: '#94a3b8' }}>
                                      {reg.geolocalizacion?.direccionAprox || 'Sin GPS'}
                                    </span>
                                  )}

                                  {esAuto && (
                                    <span className="badge-cierre-auto">
                                      🤖 Cierre Automático
                                    </span>
                                  )}
                                  {reg.fueraDeHorario && (
                                    <span className="badge-fuera-horario">
                                      ⚠️ Fuera de horario
                                    </span>
                                  )}
                                  {esManual && (
                                    <span className="badge-audit badge-manual">
                                      ✍️ Manual Admin
                                    </span>
                                  )}
                                  {tieneAudit ? (
                                    <button
                                      onClick={() => verAuditoria(reg)}
                                      className="boton-ver-auditoria"
                                    >
                                      ⚠️ Modificado ({reg.auditTrail.length})
                                    </button>
                                  ) : (
                                    !esAuto && !esManual && (
                                      <span className="badge-audit badge-original">
                                        🔒 Original
                                      </span>
                                    )
                                  )}

                                                                    {reg.estadoExceso && reg.estadoExceso !== 'PENDIENTE' && (
                                    <span className={`badge-exceso-status status-${reg.estadoExceso.toLowerCase()}`}>
                                      {reg.estadoExceso === 'APROBADA' ? '⭐ Extra' : reg.estadoExceso === 'COMPENSADA' ? '🔄 Comp.' : '🚫 Desc.'}
                                      {reg.horasExcesoValidadas > 0 && ` (${formatDuration(reg.horasExcesoValidadas)})`}
                                    </span>
                                  )}

                                    <span className="fila-fichaje-obs" title={reg.observaciones}>
                                      💬 {reg.observaciones}
                                    </span>
                                  )}
                                </div>

                                <div className="fila-fichaje-acciones">
                                  <button
                                    onClick={() => abrirEdicion(reg)}
                                    className="boton-accion-editar-fichaje"
                                    title="Corregir fichaje con justificación legal obligatoria"
                                  >
                                    ✏️ Editar
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </>
      )}

      {/* ========================================================================= */}
      {/* PESTAÑA 2: GESTIÓN DE SOLICITUDES DE VACACIONES Y PERMISOS */}
      {/* ========================================================================= */}
      {tabActiva === 'vacaciones' && (
        <div className="seccion-admin-vacaciones">
          
          {/* BARRA DE FILTROS PARA VACACIONES */}
          <div className="barra-filtros-horario">
            <div className="filtro-item">
              <label>🔍 Filtrar por Estado:</label>
              <select
                value={filtroEstadoPermiso}
                onChange={(e) => setFiltroEstadoPermiso(e.target.value)}
                className="select-filtro"
              >
                <option value="TODOS">📋 Todas las solicitudes</option>
                <option value="PENDIENTE">🟡 Pendientes de Aprobación</option>
                <option value="APROBADA">✅ Aprobadas</option>
                <option value="RECHAZADA">❌ Rechazadas</option>
              </select>
            </div>

            <div className="filtro-item">
              <label>👤 Filtrar por Trabajador:</label>
              <select
                value={usuarioSeleccionado}
                onChange={(e) => setUsuarioSeleccionado(e.target.value)}
                className="select-filtro"
              >
                <option value="todos">👥 Todos los empleados (incl. bajas/eliminados)</option>
                <option value="__sin_huerfanos__">✅ Ocultar registros huérfanos</option>
                <option value="__huerfanos__">👻 Solo registros huérfanos</option>
                {usuarios.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.nombre} ({u.dni || 'Sin DNI'}) - {u.rol}
                  </option>
                ))}
              </select>
            </div>

            <button onClick={cargarPermisos} className="boton-recargar-filtro">
              🔄 Actualizar Solicitudes
            </button>
          </div>

          {/* KPIS DE VACACIONES Y PERMISOS */}
          <div className="kpi-grid-horario">
            <div className="tarjeta-kpi-horario">
              <span className="kpi-titulo">Total Solicitudes</span>
              <strong className="kpi-valor">{solicitudesPermiso.length}</strong>
              <span className="kpi-sub">Histórico registrado</span>
            </div>

            <div className="tarjeta-kpi-horario">
              <span className="kpi-titulo">Pendientes de Aprobación</span>
              <strong
                className="kpi-valor"
                style={{
                  color: solicitudesPermiso.filter((s) => s.estado === 'PENDIENTE').length > 0 ? '#b45309' : '#16a34a'
                }}
              >
                {solicitudesPermiso.filter((s) => s.estado === 'PENDIENTE').length}
              </strong>
              <span className="kpi-sub">Requieren respuesta administrativa</span>
            </div>

            <div className="tarjeta-kpi-horario">
              <span className="kpi-titulo">Permisos Aprobados</span>
              <strong className="kpi-valor" style={{ color: '#16a34a' }}>
                {solicitudesPermiso.filter((s) => s.estado === 'APROBADA').length}
              </strong>
              <span className="kpi-sub">Justifican jornada automáticamente</span>
            </div>

            <div className="tarjeta-kpi-horario">
              <span className="kpi-titulo">Solicitudes Rechazadas</span>
              <strong className="kpi-valor" style={{ color: '#dc2626' }}>
                {solicitudesPermiso.filter((s) => s.estado === 'RECHAZADA').length}
              </strong>
              <span className="kpi-sub">Denegadas por la empresa</span>
            </div>
          </div>

          {/* TABLA DE GESTIÓN DE SOLICITUDES */}
          <div className="tabla-contenedor-horario">
            <div className="tabla-header-info">
              <h3>📋 Panel de Aprobación de Vacaciones y Permisos</h3>
              <span className="badge-legal-info">Conexión automatizada con Control Horario</span>
            </div>

            {cargandoPermisos ? (
              <div style={{ padding: '30px', textAlign: 'center', color: '#64748b' }}>
                ⏳ Cargando solicitudes de permisos...
              </div>
            ) : solicitudesPermiso.length === 0 ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
                🎉 No hay solicitudes de vacaciones o permisos en este criterio de búsqueda.
              </div>
            ) : (
              <div className="tabla-scroll-responsive">
                <table className="tabla-horario">
                  <thead>
                    <tr>
                      <th>EMPLEADO</th>
                      <th>TIPO DE PERMISO</th>
                      <th>PERÍODO SOLICITADO</th>
                      <th>DETALLES / COMENTARIOS</th>
                      <th>ESTADO</th>
                      <th style={{ textAlign: 'center' }}>GESTIÓN (1 CLIC)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {solicitudesPermiso.map((sol) => {
                      const tiposLabels = {
                        VACACIONES: { label: '🏖️ Vacaciones', bg: '#e0f2fe', color: '#0369a1' },
                        ASUNTOS_PROPIOS: { label: '🏠 Asuntos Propios', bg: '#ede9fe', color: '#6d28d9' },
                        BAJA: { label: '🏥 Baja Médica', bg: '#fee2e2', color: '#b91c1c' },
                        OTROS: { label: '📄 Otro Permiso', bg: '#f1f5f9', color: '#334155' }
                      };
                      const tipoBadge = tiposLabels[sol.tipo] || { label: sol.tipo, bg: '#f1f5f9', color: '#334155' };

                      return (
                        <tr key={sol._id}>
                          {/* Empleado */}
                          <td>
                            <strong>{sol.usuario?.nombre || 'Desconocido'}</strong>
                            <div style={{ fontSize: '11px', color: '#64748b' }}>
                              DNI: {sol.usuario?.dni || 'Sin DNI'} | {sol.usuario?.rol}
                            </div>
                          </td>

                          {/* Tipo */}
                          <td>
                            <span
                              className="badge-tipo-fichaje"
                              style={{ backgroundColor: tipoBadge.bg, color: tipoBadge.color }}
                            >
                              {tipoBadge.label}
                            </span>
                          </td>

                          {/* Período */}
                          <td>
                            <strong>{sol.fechaInicio}</strong> al <strong>{sol.fechaFin}</strong>
                          </td>

                          {/* Comentarios */}
                          <td>
                            <div style={{ fontSize: '12px', color: '#334155' }}>
                              {sol.comentariosOperario ? `"${sol.comentariosOperario}"` : '-'}
                            </div>
                            {sol.comentariosAdmin && (
                              <div style={{ fontSize: '11px', color: '#b45309', marginTop: '2px' }}>
                                <em>Resp. Admin: {sol.comentariosAdmin}</em>
                              </div>
                            )}
                          </td>

                          {/* Estado */}
                          <td>
                            {sol.estado === 'PENDIENTE' && (
                              <span className="badge-audit badge-manual">
                                🟡 Pendiente
                              </span>
                            )}
                            {sol.estado === 'APROBADA' && (
                              <span className="badge-audit" style={{ backgroundColor: '#dcfce7', color: '#166534' }}>
                                ✅ Aprobada
                              </span>
                            )}
                            {sol.estado === 'RECHAZADA' && (
                              <span className="badge-audit" style={{ backgroundColor: '#fee2e2', color: '#991b1b' }}>
                                ❌ Rechazada
                              </span>
                            )}
                          </td>

                          {/* Acciones de 1 Clic */}
                          <td style={{ textAlign: 'center' }}>
                            <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                              {sol.estado === 'PENDIENTE' ? (
                                <>
                                  <button
                                    onClick={() => handleCambiarEstadoPermiso(sol._id, 'APROBADA')}
                                    disabled={procesandoPermiso}
                                    className="boton-aprobar-permiso"
                                    title="Aprobar inmediatamente y justificar en control horario"
                                  >
                                    ✅ Aprobar
                                  </button>
                                  <button
                                    onClick={() => handleCambiarEstadoPermiso(sol._id, 'RECHAZADA')}
                                    disabled={procesandoPermiso}
                                    className="boton-rechazar-permiso"
                                    title="Rechazar solicitud"
                                  >
                                    ❌ Rechazar
                                  </button>
                                </>
                              ) : sol.estado === 'APROBADA' ? (
                                <button
                                  onClick={() => handleCambiarEstadoPermiso(sol._id, 'RECHAZADA')}
                                  disabled={procesandoPermiso}
                                  className="boton-accion-secundario"
                                  style={{ padding: '4px 8px', fontSize: '11px' }}
                                  title="Revocar aprobación"
                                >
                                  Desactivar
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleCambiarEstadoPermiso(sol._id, 'APROBADA')}
                                  disabled={procesandoPermiso}
                                  className="boton-aprobar-permiso"
                                  style={{ padding: '4px 8px', fontSize: '11px' }}
                                  title="Reconsiderar y aprobar"
                                >
                                  Aprobar
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>
      )}

      {/* MODAL 1: AÑADIR FICHAJE MANUAL (CON MOTIVO OBLIGATORIO) */}
      {modalManualAbierto && (
        <div className="modal-overlay" onClick={() => setModalManualAbierto(false)}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <h3>➕ Añadir Fichaje Manual (Auditoría Legal)</h3>
              <button onClick={() => setModalManualAbierto(false)} className="boton-cerrar-modal">✖</button>
            </div>

            <form onSubmit={handleGuardarManual} className="modal-form-crud">
              <label>Trabajador:</label>
              <select
                value={formManual.usuarioId}
                onChange={(e) => setFormManual({ ...formManual, usuarioId: e.target.value })}
                required
              >
                <option value="">Selecciona un operario...</option>
                {usuarios.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.nombre} ({u.dni || 'Sin DNI'}) - {u.rol}
                  </option>
                ))}
              </select>

              <label>Tipo de Acción:</label>
              <select
                value={formManual.tipo}
                onChange={(e) => setFormManual({ ...formManual, tipo: e.target.value })}
              >
                <option value="ENTRADA">🟢 Entrada</option>
                <option value="PAUSA_INICIO">⏸️ Pausa (Inicio)</option>
                <option value="PAUSA_FIN">▶️ Pausa (Fin / Reanudación)</option>
                <option value="SALIDA">🔴 Salida</option>
              </select>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label>Fecha:</label>
                  <input
                    type="date"
                    value={formManual.fecha}
                    onChange={(e) => setFormManual({ ...formManual, fecha: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label>Hora:</label>
                  <input
                    type="time"
                    value={formManual.hora}
                    onChange={(e) => setFormManual({ ...formManual, hora: e.target.value })}
                    required
                  />
                </div>
              </div>

              <label>Observaciones (opcional):</label>
              <input
                type="text"
                placeholder="Ej: Olvido de fichaje al llegar al taller"
                value={formManual.observaciones}
                onChange={(e) => setFormManual({ ...formManual, observaciones: e.target.value })}
              />

              <div className="caja-alerta-legal">
                <label style={{ color: '#b45309', fontWeight: 'bold' }}>
                  ⚖️ MOTIVO JUSTIFICADO DE LA CREACIÓN MANUAL (OBLIGATORIO):
                </label>
                <textarea
                  rows="3"
                  placeholder="Detalla la justificación exigida por la Inspección de Trabajo (ej. Error en dispositivo móvil del operario confirmado telefónicamente a las 08:05)..."
                  value={formManual.motivo}
                  onChange={(e) => setFormManual({ ...formManual, motivo: e.target.value })}
                  required
                />
                <small style={{ color: '#78350f', fontSize: '11px' }}>
                  Este motivo quedará grabado de forma permanente en la pista de auditoría inalterable del sistema.
                </small>
              </div>

              <div style={{ marginTop: '16px', display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setModalManualAbierto(false)}
                  className="boton-accion-secundario"
                >
                  Cancelar
                </button>
                <button type="submit" className="boton-accion-primario">
                  Guardar Fichaje y Registrar Auditoría
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: EDICIÓN AUDITADA DE FICHAJE EXISTENTE */}
      {modalEdicionAbierto && (
        <div className="modal-overlay" onClick={() => setModalEdicionAbierto(false)}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <h3>✏️ Rectificación de Fichaje (Audit Trail)</h3>
              <button onClick={() => setModalEdicionAbierto(false)} className="boton-cerrar-modal">✖</button>
            </div>

            <form onSubmit={handleGuardarEdicion} className="modal-form-crud">
              <label>Tipo de Fichaje:</label>
              <select
                value={formEdicion.tipo}
                onChange={(e) => setFormEdicion({ ...formEdicion, tipo: e.target.value })}
              >
                <option value="ENTRADA">🟢 Entrada</option>
                <option value="PAUSA_INICIO">⏸️ Pausa (Inicio)</option>
                <option value="PAUSA_FIN">▶️ Pausa (Fin / Reanudación)</option>
                <option value="SALIDA">🔴 Salida</option>
              </select>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label>Fecha:</label>
                  <input
                    type="date"
                    value={formEdicion.fecha}
                    onChange={(e) => setFormEdicion({ ...formEdicion, fecha: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label>Hora:</label>
                  <input
                    type="time"
                    value={formEdicion.hora}
                    onChange={(e) => setFormEdicion({ ...formEdicion, hora: e.target.value })}
                    required
                  />
                </div>
              </div>

              <label>Observaciones:</label>
              <input
                type="text"
                value={formEdicion.observaciones}
                onChange={(e) => setFormEdicion({ ...formEdicion, observaciones: e.target.value })}
              />

              <div className="caja-alerta-legal">
                <label style={{ color: '#b45309', fontWeight: 'bold' }}>
                  ⚖️ MOTIVO JUSTIFICADO DE LA MODIFICACIÓN (OBLIGATORIO):
                </label>
                <textarea
                  rows="3"
                  placeholder="Justificación requerida por el Estatuto de los Trabajadores art. 34.9 para cualquier rectificación de jornada..."
                  value={formEdicion.motivo}
                  onChange={(e) => setFormEdicion({ ...formEdicion, motivo: e.target.value })}
                  required
                />
                <small style={{ color: '#78350f', fontSize: '11px' }}>
                  Los datos originales se preservarán intactos en la traza de auditoría con la firma del administrador.
                </small>
              </div>

              <div style={{ marginTop: '16px', display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setModalEdicionAbierto(false)}
                  className="boton-accion-secundario"
                >
                  Cancelar
                </button>
                <button type="submit" className="boton-accion-primario">
                  Aplicar Modificación y Grabar Auditoría
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

            {/* MODAL 2.5: GESTIÓN DE EXCESO DE JORNADA */}
      {modalExcesoAbierto && (
        <div className="modal-overlay" onClick={() => setModalExcesoAbierto(false)}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
            <div className="modal-header">
              <h3>⭐ Gestión de Exceso de Jornada</h3>
              <button onClick={() => setModalExcesoAbierto(false)} className="boton-cerrar-modal">✖</button>
            </div>

            <form onSubmit={handleGuardarExceso} className="modal-form-crud">
              <p style={{ fontSize: '13px', color: '#475569', marginBottom: '15px' }}>
                Se ha detectado una jornada superior a la teórica. Seleccione cómo tratar este exceso para el cumplimiento legal:
              </p>

              <label>Tratamiento del Exceso:</label>
              <select
                value={formExceso.estado}
                onChange={(e) => setFormExceso({ ...formExceso, estado: e.target.value })}
              >
                <option value="APROBADA">⭐ Aprobar como Horas Extraordinarias</option>
                <option value="COMPENSADA">🔄 Compensar con tiempo de descanso</option>
                <option value="DESCARTADA">🚫 Descartar (No computable / Cortesía)</option>
              </select>

              {(formExceso.estado === 'APROBADA' || formExceso.estado === 'COMPENSADA') && (
                <div style={{ marginTop: '10px' }}>
                  <label>Horas a Validar (formato decimal, ej: 0.5 = 30min):</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formExceso.horasValidadas}
                    onChange={(e) => setFormExceso({ ...formExceso, horasValidadas: parseFloat(e.target.value) })}
                    required
                  />
                  <small style={{ color: '#64748b' }}>
                    Calculado: {formatDuration(formExceso.horasValidadas)}
                  </small>
                </div>
              )}

              <div className="caja-alerta-legal" style={{ marginTop: '15px' }}>
                <label style={{ color: '#1e40af', fontWeight: 'bold' }}>
                  📝 JUSTIFICACIÓN DE LA VALIDACIÓN:
                </label>
                <textarea
                  rows="3"
                  placeholder="Ej: Finalización de urgencia en cliente X... / Retraso por tráfico en desplazamiento..."
                  value={formExceso.motivo}
                  onChange={(e) => setFormExceso({ ...formExceso, motivo: e.target.value })}
                  required
                />
              </div>

              <div style={{ marginTop: '20px', display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setModalExcesoAbierto(false)}
                  className="boton-accion-secundario"
                >
                  Cancelar
                </button>
                <button type="submit" className="boton-accion-primario">
                  Confirmar Validación
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: CONSULTAR HISTORIAL DE AUDITORÍA (AUDIT TRAIL) */}

      {modalAuditAbierto && registroSeleccionado && (
        <div className="modal-overlay" onClick={() => setModalAuditAbierto(false)}>
          <div className="modal-contenido" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h3>📜 Trazabilidad y Pista de Auditoría Legal</h3>
              <button onClick={() => setModalAuditAbierto(false)} className="boton-cerrar-modal">✖</button>
            </div>

            <div style={{ padding: '8px 0' }}>
              <p style={{ fontSize: '13px', color: '#475569', marginBottom: '14px' }}>
                Historial de modificaciones del fichaje para el operario{' '}
                <strong>{registroSeleccionado.usuario?.nombre || registroSeleccionado.usuarioNombre || 'Empleado eliminado'}</strong> del día{' '}
                <strong>{registroSeleccionado.fecha}</strong>.
              </p>

              <div className="historial-audit-lista">
                {registroSeleccionado.auditTrail.map((audit, idx) => {
                  const formatearFechaAudit = (fStr, ts) => {
                    const base = fStr || (ts ? getMadridDateISO(new Date(ts)) : '');
                    if (!base || !base.includes('-')) return base || '-';
                    const [y, m, d] = base.split('-');
                    return `${d}/${m}/${y}`;
                  };

                  const renderCamposAudit = (valores = {}, fallback = null) => {
                    const tipoVal = valores?.tipo ?? fallback?.tipo;
                    const tsVal = valores?.timestamp ?? fallback?.timestamp;
                    const fechaVal = valores?.fecha ?? (valores?.timestamp ? getMadridDateISO(new Date(valores.timestamp)) : fallback?.fecha);
                    const obsVal = valores?.observaciones !== undefined ? valores.observaciones : fallback?.observaciones;
                    const badge = tiposBadge[tipoVal];

                    return (
                      <div className="audit-campos-lista">
                        <div className="audit-campo-fila">
                          <span className="audit-campo-etiqueta">Tipo:</span>
                          <span className="audit-campo-valor">
                            {badge ? `${badge.icon} ${badge.label}` : (tipoVal || '-')}
                          </span>
                        </div>
                        <div className="audit-campo-fila">
                          <span className="audit-campo-etiqueta">Fecha:</span>
                          <span className="audit-campo-valor">{formatearFechaAudit(fechaVal, tsVal)}</span>
                        </div>
                        <div className="audit-campo-fila">
                          <span className="audit-campo-etiqueta">Hora:</span>
                          <span className="audit-campo-valor">
                            <strong>{tsVal ? formatearHora(tsVal) : '--:--'}</strong>
                          </span>
                        </div>
                        <div className="audit-campo-fila">
                          <span className="audit-campo-etiqueta">Observaciones:</span>
                          <span className="audit-campo-valor">{obsVal ? obsVal : 'Sin observaciones'}</span>
                        </div>
                      </div>
                    );
                  };

                  return (
                    <div key={idx} className="tarjeta-audit-item">
                      <div className="audit-item-header">
                        <strong>👤 Modificado por: {audit.nombreModificador || audit.modificadoPor?.nombre || 'Administrador'}</strong>
                        <span className="audit-fecha">
                          {new Date(audit.fechaModificacion).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}
                        </span>
                      </div>

                      <div className="audit-motivo-bloque">
                        <span className="audit-motivo-label">Motivo Justificado:</span>
                        <p className="audit-motivo-texto">"{audit.motivo}"</p>
                      </div>

                      {audit.valoresAnteriores ? (
                        <div className="audit-diff-grid">
                          <div className="diff-col diff-anterior">
                            <span className="diff-col-titulo">Valores Anteriores</span>
                            {renderCamposAudit(audit.valoresAnteriores)}
                          </div>
                          <div className="diff-col diff-nuevo">
                            <span className="diff-col-titulo">Nuevos Valores</span>
                            {renderCamposAudit(audit.valoresNuevos, audit.valoresAnteriores)}
                          </div>
                        </div>
                      ) : audit.valoresNuevos && (
                        <div className="diff-col diff-nuevo">
                          <span className="diff-col-titulo">Datos Registrados (Alta Manual)</span>
                          {renderCamposAudit(audit.valoresNuevos)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: '20px', textAlign: 'right' }}>
                <button
                  onClick={() => setModalAuditAbierto(false)}
                  className="boton-accion-secundario"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default TimeTrackingAdmin;
