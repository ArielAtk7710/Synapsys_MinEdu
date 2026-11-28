import {
  createUser,
  deleteUser,
  getCurrentSession,
  listUsers,
  loginUser,
  logoutUser
} from './supabase-client.js';
import {
  exportCoursesBackupCsv,
  exportCoursesBackupJson,
  getLastSavedTimestamp,
  loadCoursesIndexedDB,
  parseCoursesBackupCsv,
  parseCoursesBackupJson,
  saveCoursesIndexedDB
} from './local-db.js';
import {
  createSampleStudents,
  detectExcelPlanillaType,
  downloadFinalTemplate,
  downloadTrimesterTemplate,
  exportCoursesToExcel,
  getOfficialCurriculum,
  parseExcelWorkbook
} from './excel-parser.js?v=15';
import { MineduBridge } from './minedu-bridge.js';

// ==================== ESTADO GLOBAL ====================
const state = {
  user: null,
  courses: [],
  activeCourseIndex: 0,
  searchQuery: '',
  modalStudentIndex: null,
  pendingUploadFile: null,
  pendingUploadType: 'TRIMESTRAL'
};

// ==================== ELEMENTOS DOM ====================
const $ = (id) => document.getElementById(id);

const loginView = $('login-view');
const appView = $('app-view');
const docentePanel = $('docente-panel');
const adminPanel = $('admin-panel');

const bridge = new MineduBridge((status) => {
  const badge = $('ext-status-badge');
  if (!badge) return;
  if (status.bridgeConnected) {
    badge.className = 'badge badge-success';
    badge.textContent = `Plugin SynapSys SIDEG v${status.version || '1.1.0'} Conectado`;
    badge.title = `Extensión SynapSys → SIGED MINEDU Bridge v${status.version || '1.1.0'} activa`;
  } else {
    badge.className = 'badge badge-warning';
    badge.textContent = 'Plugin SynapSys SIDEG Desconectado';
    badge.title = 'El plugin actual solo se inyecta en http://localhost:5173 o http://127.0.0.1:5173';
  }
});

// ==================== INICIALIZACIÓN ====================
const THEME_KEY = 'synapsys_minedu_theme';

const ICON_SUN = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
const ICON_MOON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
  [$('btn-theme-login'), $('btn-theme-topbar')].forEach((btn) => {
    if (!btn) return;
    btn.innerHTML = isDark ? ICON_SUN : ICON_MOON;
    btn.title = isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
  });
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));
}

function init() {
  initTheme();
  updateDbStatusUI();
  bindEvents();
  bridge.ping();

  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  const session = getCurrentSession();
  if (session) {
    enterApp(session);
  }
}

function formatLastSaved(isoDate) {
  if (!isoDate) return '';
  try {
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('es-BO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function updateDbStatusUI(lastSavedIso = null) {
  const dbBadge = $('db-status-badge');
  if (!dbBadge) return;
  const dateStr = formatLastSaved(lastSavedIso || (state.user ? getLastSavedTimestamp(state.user.id) : null));
  dbBadge.className = 'badge badge-neutral';
  dbBadge.textContent = dateStr ? `Guardado: Local · ${dateStr}` : 'Guardado: Local';
  dbBadge.title = dateStr
    ? `Último guardado local (con respaldo JSON automático): ${dateStr}`
    : 'Los cursos y notas se guardan de forma local en tu navegador';
}

async function persistCoursesLocal() {
  if (!state.user) return;
  const updatedAt = await saveCoursesIndexedDB(state.user.id, state.courses);
  updateDbStatusUI(updatedAt);
}

function bindEvents() {
  // Cambio de tema Claro / Oscuro
  [$('btn-theme-login'), $('btn-theme-topbar')].forEach((btn) => {
    btn?.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });
  });

  // Formulario Login
  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('login-error');
    errBox.classList.add('hidden');

    const user = $('login-user').value;
    const pass = $('login-pass').value;
    const res = await loginUser(user, pass);

    if (!res.ok) {
      errBox.textContent = res.message;
      errBox.classList.remove('hidden');
      return;
    }
    enterApp(res.user);
  });

  // Modal Información de Modo Ventana
  $('btn-split-info')?.addEventListener('click', () => {
    $('split-info-modal').classList.remove('hidden');
  });
  $('btn-close-split-info')?.addEventListener('click', () => {
    $('split-info-modal').classList.add('hidden');
  });
  $('btn-close-split-info-x')?.addEventListener('click', () => {
    $('split-info-modal').classList.add('hidden');
  });

  // Modal Acerca de (About)
  $('btn-about')?.addEventListener('click', () => {
    $('about-modal').classList.remove('hidden');
  });
  $('btn-close-about')?.addEventListener('click', () => {
    $('about-modal').classList.add('hidden');
  });
  $('btn-close-about-x')?.addEventListener('click', () => {
    $('about-modal').classList.add('hidden');
  });

  // Cerrar sesión (con confirmación)
  $('btn-logout').addEventListener('click', () => {
    $('logout-modal').classList.remove('hidden');
  });

  $('btn-cancel-logout').addEventListener('click', () => {
    $('logout-modal').classList.add('hidden');
  });

  $('btn-cancel-logout-x').addEventListener('click', () => {
    $('logout-modal').classList.add('hidden');
  });

  $('btn-confirm-logout').addEventListener('click', async () => {
    $('logout-modal').classList.add('hidden');
    await logoutUser();
    document.documentElement.classList.remove('has-session');
    state.user = null;
    state.courses = [];
    appView.classList.add('hidden');
    loginView.classList.remove('hidden');
  });

  // Recargar navegador
  $('btn-reload-browser')?.addEventListener('click', () => {
    window.location.reload();
  });

  // Detector dinámico de resolución y posición del monitor actual (soporta cualquier pantalla y múltiples monitores)
  const getCurrentMonitorMetrics = () => {
    const availW = window.screen?.availWidth || window.innerWidth || 1280;
    const availH = window.screen?.availHeight || window.innerHeight || 720;
    const availLeft = typeof window.screen?.availLeft === 'number' ? window.screen.availLeft : 0;
    const availTop = typeof window.screen?.availTop === 'number' ? window.screen.availTop : 0;
    return { availW, availH, availLeft, availTop };
  };

  const getCurrentMonitorSplit = () => {
    const { availW, availH, availLeft, availTop } = getCurrentMonitorMetrics();

    // Si la pantalla es vertical (ej. monitor girado), dividir arriba/abajo; si es horizontal, izquierda/derecha
    if (availH > availW) {
      const halfH = Math.floor(availH / 2);
      return {
        siged: { left: availLeft, top: availTop, width: availW, height: halfH },
        synapsys: { left: availLeft, top: availTop + halfH, width: availW, height: availH - halfH }
      };
    }

    const halfW = Math.floor(availW / 2);
    return {
      siged: { left: availLeft, top: availTop, width: halfW, height: availH },
      synapsys: { left: availLeft + halfW, top: availTop, width: availW - halfW, height: availH }
    };
  };

  // Abrir SIGED en una ventana independiente al 90% del tamaño del monitor detectado (centrada)
  $('btn-open-siged')?.addEventListener('click', () => {
    const { availW, availH, availLeft, availTop } = getCurrentMonitorMetrics();
    const width = Math.round(availW * 0.9);
    const height = Math.round(availH * 0.9);
    const left = availLeft + Math.round((availW - width) / 2);
    const top = availTop + Math.round((availH - height) / 2);

    const features = `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`;
    const sigedWin = window.open('https://academico.sie.gob.bo/', 'SynapSysSigedWindow', features);
    if (sigedWin) {
      sigedWin.focus();
    } else {
      alert('Tu navegador bloqueó la ventana emergente. Permite popups para abrir SIGED en otra ventana.');
    }
  });

  // Modo Ventana Dividida: SIGED (izquierda/arriba 50%) + SynapSys (derecha/abajo 50%)
  $('btn-split-screen')?.addEventListener('click', () => {
    const { siged, synapsys } = getCurrentMonitorSplit();
    const leftFeatures = `popup=yes,width=${siged.width},height=${siged.height},left=${siged.left},top=${siged.top},resizable=yes,scrollbars=yes`;
    const rightFeatures = `popup=yes,width=${synapsys.width},height=${synapsys.height},left=${synapsys.left},top=${synapsys.top},resizable=yes,scrollbars=yes`;

    const sigedWin = window.open('https://academico.sie.gob.bo/', 'SynapSysSigedWindow', leftFeatures);

    let rightWin = null;
    if (window.name === 'SynapSysMainSplitWindow') {
      try {
        window.moveTo(synapsys.left, synapsys.top);
        window.resizeTo(synapsys.width, synapsys.height);
      } catch {}
    } else {
      // Abrir SynapSys de forma síncrona en ventana derecha (Chrome bloquea moveTo/resizeTo en ventanas con varias pestañas)
      rightWin = window.open(window.location.href, 'SynapSysMainSplitWindow', rightFeatures);
    }

    if (!sigedWin || (window.name !== 'SynapSysMainSplitWindow' && !rightWin)) {
      alert(
        'Tu navegador bloqueó una de las ventanas.\n\n' +
          'Haz clic en el icono de "Ventana emergente bloqueada" en la barra de direcciones de Chrome, elige "Permitir siempre" y vuelve a presionar Modo Ventana.'
      );
    }
  });

  // Copiar acceso directo a chrome://extensions/ (Chrome bloquea abrir chrome:// directamente desde la web)
  $('btn-open-extensions')?.addEventListener('click', async () => {
    const extUrl = 'chrome://extensions/';
    try {
      await navigator.clipboard.writeText(extUrl);
      alert(
        'Se copió "chrome://extensions/" al portapapeles.\n\n' +
          'Por seguridad, Chrome no permite que una página web abra esa pestaña directamente.\n' +
          'Abre una pestaña nueva, presiona Ctrl+V y Enter para activar el Modo Desarrollador y tu plugin.'
      );
    } catch {
      prompt('Copia y pega esta dirección en una pestaña nueva de Chrome:', extUrl);
    }
  });

  // Navegación Admin <-> Docente
  $('btn-nav-admin').addEventListener('click', () => showSection('admin'));
  $('btn-nav-grades').addEventListener('click', () => showSection('docente'));

  // Subir Excel -> detectar automáticamente si es Calificación Trimestral o Plantilla Final (bloqueado)
  const applyDetectedUploadType = (type) => {
    state.pendingUploadType = type;
    $('btn-choose-trimestral').classList.toggle('active', type === 'TRIMESTRAL');
    $('btn-choose-final').classList.toggle('active', type === 'FINAL');
    $('upload-trim-single').classList.toggle('hidden', type !== 'TRIMESTRAL');
    $('upload-trim-multi').classList.toggle('hidden', type !== 'FINAL');
  };

  $('excel-file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const result = await detectExcelPlanillaType(file);
      if (!result.ok) {
        alert('❌ Archivo rechazado:\n\n' + result.error);
        setFeedback('Archivo rechazado: no coincide con las plantillas oficiales.', 'danger');
        e.target.value = '';
        return;
      }

      const detectedType = result.type;
      state.pendingUploadFile = file;
      const typeLabel = detectedType === 'FINAL' ? 'Plantilla Final (T1, T2 y T3)' : 'Calificación Trimestral';
      $('upload-file-name').textContent = `${file.name} · Detectado: ${typeLabel}`;
      applyDetectedUploadType(detectedType);
      $('upload-type-modal').classList.remove('hidden');
    } catch (err) {
      alert('No se pudo analizar el archivo Excel: ' + err.message);
      e.target.value = '';
    }
  });

  const closeUploadTypeModal = () => {
    $('upload-type-modal').classList.add('hidden');
    state.pendingUploadFile = null;
    $('excel-file-input').value = '';
  };

  $('btn-cancel-upload').addEventListener('click', closeUploadTypeModal);
  $('btn-cancel-upload-x').addEventListener('click', closeUploadTypeModal);

  $('btn-confirm-upload').addEventListener('click', async () => {
    const file = state.pendingUploadFile;
    const selectedType = state.pendingUploadType;

    let selectedTrimesters = { t1: false, t2: false, t3: true };
    let singleTrim = 't3';

    if (selectedType === 'TRIMESTRAL') {
      const checkedRadio = document.querySelector('input[name="upload-single-trim"]:checked');
      singleTrim = checkedRadio ? checkedRadio.value : 't3';
      selectedTrimesters = {
        t1: singleTrim === 't1',
        t2: singleTrim === 't2',
        t3: singleTrim === 't3'
      };
    } else {
      selectedTrimesters = {
        t1: $('up-chk-t1').checked,
        t2: $('up-chk-t2').checked,
        t3: $('up-chk-t3').checked
      };
      if (!selectedTrimesters.t1 && !selectedTrimesters.t2 && !selectedTrimesters.t3) {
        alert('Selecciona al menos un trimestre para subir al SIGED.');
        return;
      }
    }

    closeUploadTypeModal();
    if (!file) return;

    try {
      const parsed = await parseExcelWorkbook(file, selectedType, { trimester: singleTrim });
      if (parsed.length === 0) {
        alert('No se encontraron pestañas válidas con estudiantes y notas en el archivo Excel.');
        return;
      }

      // Sincronizar checkboxes de trimestres de la barra principal
      $('chk-t1').checked = selectedTrimesters.t1;
      $('chk-t2').checked = selectedTrimesters.t2;
      $('chk-t3').checked = selectedTrimesters.t3;

      state.courses = parsed;
      state.activeCourseIndex = 0;
      await persistCoursesLocal();
      renderCoursesWorkspace();

      const label = selectedType === 'FINAL' ? 'Planilla Final' : `Calificación Trimestral (${singleTrim.toUpperCase()})`;
      setFeedback(`Archivo "${file.name}" cargado como ${label}: ${parsed.length} curso(s) detectado(s).`, 'success');
    } catch (err) {
      alert('Error al leer el archivo Excel: ' + err.message);
    }
  });

  // Descargar plantillas (Trimestral y Final según nivel oficial seleccionado)
  $('btn-download-trimester').addEventListener('click', async () => {
    const levelKey = $('template-level-select')?.value || 'SECUNDARIA_3_6';
    await downloadTrimesterTemplate(levelKey);
  });

  $('btn-download-final').addEventListener('click', async () => {
    const levelKey = $('template-level-select')?.value || 'SECUNDARIA_3_6';
    await downloadFinalTemplate(levelKey);
  });

  // Limpiar archivo Excel cargado
  $('btn-clear-excel').addEventListener('click', async () => {
    state.courses = [];
    state.activeCourseIndex = 0;
    state.searchQuery = '';
    $('student-search').value = '';
    $('excel-file-input').value = '';
    await persistCoursesLocal();
    setFeedback('', 'info');
    renderCoursesWorkspace();
  });

  // Exportar cursos actuales a Excel
  $('btn-export-excel').addEventListener('click', async () => {
    if (!state.courses.length) return;
    await exportCoursesToExcel(state.courses);
    setFeedback('Excel exportado con todos tus cursos y notas actuales.', 'success');
  });

  // Respaldo y Restauración (elegir entre CSV o JSON)
  const closeBackupModal = () => $('backup-modal').classList.add('hidden');
  $('btn-backup-menu').addEventListener('click', () => {
    if (!state.courses.length) return;
    $('backup-modal').classList.remove('hidden');
  });
  $('btn-cancel-backup').addEventListener('click', closeBackupModal);
  $('btn-close-backup-x').addEventListener('click', closeBackupModal);

  $('btn-do-backup-csv').addEventListener('click', () => {
    exportCoursesBackupCsv(state.courses);
    closeBackupModal();
    setFeedback('Respaldo CSV descargado correctamente.', 'success');
  });

  $('btn-do-backup-json').addEventListener('click', () => {
    exportCoursesBackupJson(state.courses, state.user?.nombre || 'Docente');
    closeBackupModal();
    setFeedback('Respaldo JSON descargado correctamente.', 'success');
  });

  $('restore-backup-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const isJson = file.name.toLowerCase().endsWith('.json');
      const restored = isJson
        ? await parseCoursesBackupJson(file)
        : await parseCoursesBackupCsv(file);
      state.courses = restored;
      state.activeCourseIndex = 0;
      await saveCoursesIndexedDB(state.user.id, state.courses);
      renderCoursesWorkspace();
      setFeedback(
        `Respaldo ${isJson ? 'JSON' : 'CSV'} restaurado: ${restored.length} curso(s) cargado(s).`,
        'success'
      );
    } catch (err) {
      alert('Error al restaurar respaldo: ' + err.message);
    } finally {
      e.target.value = '';
    }
  });

  // Pestañas de modo de carga (Manual vs Excel)
  document.querySelectorAll('.upload-mode-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const mode = tab.dataset.uploadMode;
      document.querySelectorAll('.upload-mode-tab').forEach((t) => {
        const isActive = t.dataset.uploadMode === mode;
        t.classList.toggle('active', isActive);
        t.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });
      $('upload-pane-manual')?.classList.toggle('hidden', mode !== 'manual');
      $('upload-pane-excel')?.classList.toggle('hidden', mode !== 'excel');
    });
  });

  // Crear Nuevo Curso Manualmente (por Nivel + Grado con detección automática de materias)
  const GRADOS_POR_NIVEL = {
    INICIAL: ['1RA SECCIÓN', '2DA SECCIÓN'],
    PRIMARIA: ['PRIMERO', 'SEGUNDO', 'TERCERO', 'CUARTO', 'QUINTO', 'SEXTO'],
    SECUNDARIA: ['PRIMERO', 'SEGUNDO', 'TERCERO', 'CUARTO', 'QUINTO', 'SEXTO']
  };

  const resolveCurriculumKey = (nivel, grado) => {
    if (nivel === 'INICIAL') return 'INICIAL';
    if (nivel === 'PRIMARIA') return 'PRIMARIA';
    if (grado === 'PRIMERO' || grado === 'SEGUNDO') return 'SECUNDARIA_1_2';
    return 'SECUNDARIA_3_6';
  };

  const updateNewCourseAutoInfo = () => {
    const nivel = $('nc-curriculum')?.value || 'SECUNDARIA';
    const grado = $('nc-grado')?.value || 'SEXTO';
    const key = resolveCurriculumKey(nivel, grado);
    const infoEl = $('nc-auto-info');
    if (!infoEl) return;

    if (key === 'INICIAL') {
      infoEl.className = 'badge badge-primary';
      infoEl.textContent = '1 valoración cualitativa (200-300 caracteres, MAYÚSCULAS)';
    } else if (key === 'PRIMARIA') {
      infoEl.className = 'badge badge-success';
      infoEl.textContent = '9 materias oficiales (Cuantitativa 0-100 pts)';
    } else if (key === 'SECUNDARIA_1_2') {
      infoEl.className = 'badge badge-success';
      infoEl.textContent = '11 materias oficiales (incluye Técnica Tecnológica General)';
    } else {
      infoEl.className = 'badge badge-success';
      infoEl.textContent = '12 materias oficiales (incluye Física y Química)';
    }
  };

  const populateNewCourseGrades = (nivel) => {
    const select = $('nc-grado');
    if (!select) return;
    const options = GRADOS_POR_NIVEL[nivel] || GRADOS_POR_NIVEL.SECUNDARIA;
    select.innerHTML = options.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');
    updateNewCourseAutoInfo();
  };

  $('btn-new-course').addEventListener('click', () => {
    populateNewCourseGrades($('nc-curriculum').value);
    $('new-course-modal').classList.remove('hidden');
  });
  const closeNewCourseModal = () => $('new-course-modal').classList.add('hidden');
  $('btn-cancel-new-course').addEventListener('click', closeNewCourseModal);
  $('btn-close-new-course-x').addEventListener('click', closeNewCourseModal);

  $('nc-curriculum').addEventListener('change', (e) => {
    populateNewCourseGrades(e.target.value);
  });

  $('nc-grado').addEventListener('change', () => {
    updateNewCourseAutoInfo();
  });

  $('nc-tipo').addEventListener('change', (e) => {
    $('nc-trimestre-box')?.classList.toggle('hidden', e.target.value !== 'TRIMESTRAL');
  });

  $('new-course-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nivel = $('nc-curriculum').value;
    const grado = $('nc-grado').value.trim().toUpperCase();
    const paralelo = $('nc-paralelo').value.trim().toUpperCase();
    if (!grado || !paralelo) {
      alert('El Grado y el Paralelo no pueden estar vacíos.');
      return;
    }
    const turno = $('nc-turno').value;
    const planillaTipo = $('nc-tipo').value;
    const levelKey = resolveCurriculumKey(nivel, grado);
    const curriculum = getOfficialCurriculum(levelKey);

    let selectedSingleTrim = 't3';
    if (planillaTipo === 'TRIMESTRAL') {
      const checkedRadio = document.querySelector('input[name="nc-single-trim"]:checked');
      selectedSingleTrim = checkedRadio ? checkedRadio.value : 't3';
      $('chk-t1').checked = selectedSingleTrim === 't1';
      $('chk-t2').checked = selectedSingleTrim === 't2';
      $('chk-t3').checked = selectedSingleTrim === 't3';
    } else {
      $('chk-t1').checked = true;
      $('chk-t2').checked = true;
      $('chk-t3').checked = true;
    }

    const sheetName = `${grado} ${nivel === 'INICIAL' ? 'Inicial' : nivel === 'PRIMARIA' ? 'Primaria' : 'Secundaria'} ${paralelo}`;
    const sampleEstudiantes = createSampleStudents(curriculum, planillaTipo, selectedSingleTrim);

    state.courses.push({
      id: `curso-manual-${Date.now()}`,
      sheetName,
      planillaTipo,
      esCualitativa: curriculum.esCualitativa,
      nivel,
      grado,
      paralelo,
      turno,
      gestion: String(new Date().getFullYear()),
      areas: curriculum.materias,
      estudiantes: sampleEstudiantes
    });
    state.activeCourseIndex = state.courses.length - 1;
    await saveCoursesIndexedDB(state.user.id, state.courses);
    closeNewCourseModal();
    renderCoursesWorkspace();
    setFeedback(`Curso "${sheetName}" creado con 3 estudiantes de ejemplo. Puedes editarlos o agregar más.`, 'success');
  });

  // Eliminar Curso Activo
  $('btn-delete-course').addEventListener('click', async () => {
    const course = state.courses[state.activeCourseIndex];
    if (!course) return;
    const confirmed = await confirmDeleteModal({
      title: 'Eliminar Curso',
      message: `¿Estás seguro de que deseas eliminar el curso "${course.sheetName}" y todos sus estudiantes?`
    });
    if (!confirmed) return;
    state.courses.splice(state.activeCourseIndex, 1);
    state.activeCourseIndex = Math.max(0, state.activeCourseIndex - 1);
    await saveCoursesIndexedDB(state.user.id, state.courses);
    renderCoursesWorkspace();
    setFeedback(`Curso "${course.sheetName}" eliminado.`, 'info');
  });

  // Agregar Estudiante Manualmente
  $('btn-add-student').addEventListener('click', () => {
    if (!state.courses[state.activeCourseIndex]) return;
    $('add-student-form').reset();
    $('add-student-modal').classList.remove('hidden');
    $('as-apellidos').focus();
  });
  const closeAddStudentModal = () => $('add-student-modal').classList.add('hidden');
  $('btn-cancel-add-student').addEventListener('click', closeAddStudentModal);
  $('btn-close-add-student-x').addEventListener('click', closeAddStudentModal);

  $('add-student-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const course = state.courses[state.activeCourseIndex];
    if (!course) return;
    const apellidos = $('as-apellidos').value.trim().toUpperCase();
    const nombres = $('as-nombres').value.trim().toUpperCase();
    const ci = $('as-ci').value.trim().toUpperCase();
    if (!apellidos || !nombres) {
      alert('Los Apellidos y Nombres del estudiante no pueden estar vacíos.');
      return;
    }
    const nombreCompleto = `${apellidos}, ${nombres}`;

    const newStudent = {
      codigoRude: `MANUAL-${Date.now().toString().slice(-6)}`,
      ci,
      nombreCompleto,
      estadoMatricula: 'EFECTIVO',
      notas: (course.areas || []).map((area) => ({
        area,
        t1: '',
        t2: '',
        t3: '',
        promedio: ''
      })),
      sigedStatus: null
    };
    course.estudiantes.push(newStudent);
    const newIdx = course.estudiantes.length - 1;
    await saveCoursesIndexedDB(state.user.id, state.courses);
    closeAddStudentModal();
    renderCoursesWorkspace();
    openStudentModal(newIdx);
  });

  // Limpiar campos del modal Ver / Editar
  $('btn-modal-clear').addEventListener('click', () => {
    const tbody = $('modal-grades-tbody');
    if (!tbody) return;
    tbody.querySelectorAll('input, textarea').forEach((el) => {
      el.value = '';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });

  // Guardar manualmente (Local)
  $('btn-manual-save')?.addEventListener('click', async () => {
    if (!state.user) return;
    await persistCoursesLocal();
    setFeedback('Cambios guardados localmente.', 'success');
  });

  // Auto-mayúsculas en inputs de texto académicos (cursos, estudiantes y metadatos)
  ['nc-paralelo', 'as-apellidos', 'as-nombres', 'as-ci', 'meta-grado', 'meta-paralelo'].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('input', () => {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      el.value = el.value.toUpperCase();
      if (typeof start === 'number' && typeof end === 'number') {
        el.setSelectionRange(start, end);
      }
    });
  });

  // Auto-minúsculas en usuario y contraseña (login y creación de usuarios)
  ['login-user', 'login-pass', 'new-user-login', 'new-user-pass'].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('input', () => {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      el.value = el.value.toLowerCase();
      if (typeof start === 'number' && typeof end === 'number') {
        el.setSelectionRange(start, end);
      }
    });
  });

  // Editar metadatos del curso activo (sin permitir vacíos)
  ['meta-nivel', 'meta-grado', 'meta-paralelo', 'meta-turno', 'meta-gestion'].forEach((id) => {
    $(id).addEventListener('change', () => {
      const course = state.courses[state.activeCourseIndex];
      if (!course) return;
      const grado = $('meta-grado').value.trim().toUpperCase();
      const paralelo = $('meta-paralelo').value.trim().toUpperCase();
      const gestion = $('meta-gestion').value.trim();
      if (!grado || !paralelo || !gestion) {
        alert('Grado, Paralelo y Gestión no pueden estar vacíos.');
        loadActiveCourseMeta();
        return;
      }
      course.nivel = $('meta-nivel').value;
      course.grado = grado;
      course.paralelo = paralelo;
      course.turno = $('meta-turno').value;
      course.gestion = gestion;
      saveCoursesIndexedDB(state.user.id, state.courses);
      renderActiveCourseHeader();
    });
  });

  // Buscador de estudiantes (con debounce ligero para evitar re-renders por tecla)
  let searchTimer = null;
  $('student-search').addEventListener('input', (e) => {
    const nextQuery = e.target.value.trim().toLowerCase();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.searchQuery = nextQuery;
      renderStudentsTable();
    }, 120);
  });

  // Delegación de eventos para acciones de la tabla de estudiantes
  $('grades-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const idx = Number(btn.dataset.idx);
    if (Number.isNaN(idx)) return;

    const action = btn.dataset.action;
    if (action === 'detail') openStudentModal(idx);
    else if (action === 'send') handleExportStudent(idx);
    else if (action === 'delete') deleteStudentAt(idx);
  });

  // Re-render si cambian los trimestres activos (en Planilla Trimestral solo permite 1 a la vez)
  ['chk-t1', 'chk-t2', 'chk-t3'].forEach((id) => {
    $(id).addEventListener('change', (e) => {
      const course = state.courses[state.activeCourseIndex];
      if (course && course.planillaTipo !== 'FINAL') {
        if (e.target.checked) {
          ['chk-t1', 'chk-t2', 'chk-t3'].forEach((otherId) => {
            if (otherId !== id) $(otherId).checked = false;
          });
        } else {
          // Evitar dejar los 3 desmarcados en planilla trimestral
          e.target.checked = true;
        }
      }
      renderStudentsTable();
    });
  });

  // Modal estudiante (Guardar / Cancelar)
  $('btn-close-modal').addEventListener('click', closeStudentModal);
  $('btn-modal-cancel').addEventListener('click', closeStudentModal);
  $('btn-modal-save').addEventListener('click', () => {
    saveStudentModalChanges();
  });

  // Panel Admin: Crear usuario
  $('create-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await createUser({
      nombre: $('new-user-name').value.trim(),
      usuario: $('new-user-login').value.trim(),
      password: $('new-user-pass').value,
      rol: $('new-user-role').value
    });
    if (!res.ok) {
      alert(res.message);
      return;
    }
    e.target.reset();
    await renderAdminUsers();
  });
}

async function enterApp(user) {
  state.user = user;
  document.documentElement.classList.add('has-session');
  loginView.classList.add('hidden');
  appView.classList.remove('hidden');

  $('user-name-label').textContent = user.nombre;
  const roleBadge = $('user-role-badge');
  roleBadge.textContent = user.rol.toUpperCase();
  roleBadge.className = user.rol === 'admin' ? 'badge badge-primary' : 'badge badge-success';

  const isAdmin = user.rol === 'admin';
  $('subnav-bar')?.classList.toggle('hidden', !isAdmin);
  $('btn-nav-admin').classList.toggle('hidden', !isAdmin);
  $('btn-nav-grades').classList.toggle('hidden', !isAdmin);

  // Cargar cursos guardados localmente y mostrar fecha del último guardado
  state.courses = await loadCoursesIndexedDB(user.id);
  const demoSeedKey = `synapsys_minedu_demo_seeded_${user.id}`;
  if (!isAdmin && state.courses.length === 0 && !localStorage.getItem(demoSeedKey)) {
    const curriculum = getOfficialCurriculum('SECUNDARIA_3_6');
    state.courses = [
      {
        id: `curso-manual-demo-${Date.now()}`,
        isManual: true,
        sheetName: 'TERCERO Secundaria A',
        planillaTipo: 'TRIMESTRAL',
        esCualitativa: curriculum.esCualitativa,
        nivel: 'SECUNDARIA',
        grado: 'TERCERO',
        paralelo: 'A',
        turno: 'MAÑANA',
        gestion: String(new Date().getFullYear()),
        areas: curriculum.materias,
        estudiantes: createSampleStudents(curriculum, 'TRIMESTRAL', 't3')
      }
    ];
    localStorage.setItem(demoSeedKey, '1');
    await saveCoursesIndexedDB(user.id, state.courses);
  }
  state.activeCourseIndex = 0;
  updateDbStatusUI();

  showSection(isAdmin ? 'admin' : 'docente');
  if (!isAdmin || state.courses.length > 0) {
    renderCoursesWorkspace();
  }
}

function showSection(section) {
  const isAdminPanel = section === 'admin' && state.user?.rol === 'admin';
  $('btn-nav-admin')?.classList.toggle('active', isAdminPanel);
  $('btn-nav-grades')?.classList.toggle('active', !isAdminPanel);

  if (isAdminPanel) {
    docentePanel.classList.add('hidden');
    adminPanel.classList.remove('hidden');
    renderAdminUsers();
  } else {
    adminPanel.classList.add('hidden');
    docentePanel.classList.remove('hidden');
    renderCoursesWorkspace();
  }
}

// ==================== RENDERIZADO DE CURSOS (PESTAÑAS) ====================
function renderCoursesWorkspace() {
  const emptyEl = $('empty-courses-state');
  const wsEl = $('courses-workspace');
  const clearBtn = $('btn-clear-excel');
  const exportBtn = $('btn-export-excel');
  const backupBtn = $('btn-backup-menu');

  if (!state.courses.length) {
    emptyEl.classList.remove('hidden');
    wsEl.classList.add('hidden');
    clearBtn?.classList.add('hidden');
    exportBtn?.classList.add('hidden');
    backupBtn?.classList.add('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  wsEl.classList.remove('hidden');
  clearBtn?.classList.remove('hidden');
  exportBtn?.classList.remove('hidden');
  backupBtn?.classList.remove('hidden');

  renderCourseTabs();
  loadActiveCourseMeta();
  renderActiveCourseHeader();
  renderStudentsTable();
}

function renderCourseTabs() {
  const bar = $('course-tabs-bar');
  bar.innerHTML = '';
  const frag = document.createDocumentFragment();

  state.courses.forEach((course, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `course-tab ${idx === state.activeCourseIndex ? 'active' : ''}`;
    btn.setAttribute('role', 'tab');
    btn.innerHTML = `
      <span>${escapeHtml(course.sheetName)}</span>
      <span class="tab-count">${course.estudiantes.length}</span>
    `;
    btn.addEventListener('click', () => {
      state.activeCourseIndex = idx;
      renderCourseTabs();
      loadActiveCourseMeta();
      renderActiveCourseHeader();
      renderStudentsTable();
    });
    frag.appendChild(btn);
  });

  bar.appendChild(frag);
}

function loadActiveCourseMeta() {
  const course = state.courses[state.activeCourseIndex];
  if (!course) return;
  const isManualCourse = Boolean(course.isManual || String(course.id || '').startsWith('curso-manual-'));
  $('meta-nivel').value = course.nivel || 'PRIMARIA';
  $('meta-nivel').disabled = isManualCourse;
  $('meta-nivel').title = isManualCourse
    ? 'El nivel educativo se define al crear el curso manualmente'
    : '';
  $('meta-grado').value = course.grado || '';
  $('meta-paralelo').value = course.paralelo || '';
  $('meta-turno').value = course.turno || 'MAÑANA';
  $('meta-gestion').value = course.gestion || '2026';
}

function renderActiveCourseHeader() {
  const course = state.courses[state.activeCourseIndex];
  if (!course) return;
  $('active-course-title').textContent = `${course.sheetName} — ${course.nivel} (${course.grado} "${course.paralelo}")`;
  $('active-course-stats').textContent = `${course.estudiantes.length} estudiante(s) · ${course.areas.length} área(s)`;

  const typeBadge = $('course-type-badge');
  if (typeBadge) {
    const isFinal = course.planillaTipo === 'FINAL';
    typeBadge.classList.remove('hidden');
    typeBadge.className = `badge ${isFinal ? 'badge-primary' : 'badge-success'}`;
    typeBadge.textContent = isFinal
      ? 'Planilla Final (T1 · T2 · T3 · Nota Final)'
      : 'Calificación Trimestral';
  }
}

function getActiveTrimesters() {
  return {
    t1: $('chk-t1').checked,
    t2: $('chk-t2').checked,
    t3: $('chk-t3').checked
  };
}

function renderStudentsTable() {
  const course = state.courses[state.activeCourseIndex];
  if (!course) return;

  const thead = $('grades-thead');
  const tbody = $('grades-tbody');
  const isFinal = course.planillaTipo === 'FINAL';
  const isCualitativa = Boolean(course.esCualitativa || course.nivel === 'INICIAL');
  const activos = getActiveTrimesters();
  const activeKey = activos.t3 ? 't3' : activos.t2 ? 't2' : activos.t1 ? 't1' : 'promedio';

  if (isFinal) {
    const colSpan = isCualitativa ? 3 : 4;
    const areaHeaders = course.areas
      .map((area, idx) => {
        const colorClass = `th-area-${idx % 8}`;
        return `<th colspan="${colSpan}" class="th-colored th-center th-area th-area-final ${colorClass}" title="${escapeHtml(area)}">${escapeHtml(shortenArea(area, 40))}</th>`;
      })
      .join('');

    const subHeaders = course.areas
      .map((_, idx) => {
        const colorClass = `th-area-${idx % 8}`;
        if (isCualitativa) {
          return `
            <th class="th-sub ${colorClass}">1er Trim</th>
            <th class="th-sub ${colorClass}">2do Trim</th>
            <th class="th-sub ${colorClass}">3er Trim</th>
          `;
        }
        return `
          <th class="th-sub ${colorClass}">T1</th>
          <th class="th-sub ${colorClass}">T2</th>
          <th class="th-sub ${colorClass}">T3</th>
          <th class="th-sub th-sub-final ${colorClass}">Final</th>
        `;
      })
      .join('');

    thead.innerHTML = `
      <tr>
        <th rowspan="2" class="th-colored th-num">#</th>
        <th rowspan="2" class="th-colored th-student">Estudiante</th>
        <th rowspan="2" class="th-colored th-actions">ACCIONES</th>
        <th rowspan="2" class="th-colored th-siged">Estado SIGED</th>
        ${areaHeaders}
      </tr>
      <tr>
        ${subHeaders}
      </tr>
    `;
  } else {
    const areaHeaders = course.areas
      .map((area, idx) => {
        const colorClass = `th-area-${idx % 8}`;
        return `<th class="th-colored th-area ${colorClass}" title="${escapeHtml(area)}">${escapeHtml(area)}</th>`;
      })
      .join('');

    thead.innerHTML = `
      <tr>
        <th class="th-colored th-num">#</th>
        <th class="th-colored th-student">Estudiante</th>
        <th class="th-colored th-actions">ACCIONES</th>
        <th class="th-colored th-siged">Estado SIGED</th>
        ${areaHeaders}
      </tr>
    `;
  }

  tbody.innerHTML = '';
  const query = state.searchQuery;

  const renderQualTd = (rawText) => {
    const text = String(rawText ?? '').trim();
    if (!text) return `<td class="qual-cell"><span class="muted-text">—</span></td>`;
    const len = text.length;
    const badgeCls = len >= 200 && len <= 300 ? 'badge-success' : len > 300 ? 'badge-danger' : 'badge-warning';
    const preview = text.length > 75 ? text.slice(0, 74) + '…' : text;
    return `
      <td class="qual-cell" title="${escapeHtml(text)}">
        <div class="qual-preview">${escapeHtml(preview)}</div>
        <span class="badge ${badgeCls}">${len}/300 car.</span>
      </td>
    `;
  };

  const frag = document.createDocumentFragment();

  course.estudiantes.forEach((est, idx) => {
    if (
      query &&
      !est.nombreCompleto.toLowerCase().includes(query) &&
      !est.codigoRude.toLowerCase().includes(query)
    ) {
      return;
    }

    const gradeCells = est.notas
      .map((n) => {
        if (isCualitativa) {
          if (isFinal) {
            return ['t1', 't2', 't3'].map((k) => renderQualTd(n[k])).join('');
          }
          return renderQualTd(n[activeKey]);
        }
        if (isFinal) {
          return ['t1', 't2', 't3', 'promedio']
            .map((k) => {
              const val = n[k];
              const cls = typeof val === 'number' ? (val >= 51 ? 'grade-pass' : 'grade-fail') : '';
              const extra = k === 'promedio' ? 'grade-final-col' : '';
              return `<td class="grade-cell ${cls} ${extra}">${val !== '' && val !== undefined ? val : '—'}</td>`;
            })
            .join('');
        }
        const val = n[activeKey] !== '' && n[activeKey] !== undefined ? n[activeKey] : n.promedio;
        const cls = typeof val === 'number' ? (val >= 51 ? 'grade-pass' : 'grade-fail') : '';
        return `<td class="grade-cell ${cls}">${val !== '' && val !== undefined ? val : '—'}</td>`;
      })
      .join('');

    const statusBadge = est.sigedStatus
      ? `<span class="badge ${est.sigedStatus.ok ? 'badge-success' : 'badge-danger'}">${escapeHtml(est.sigedStatus.label)}</span>`
      : `<span class="badge badge-neutral">Pendiente</span>`;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="td-center">${idx + 1}</td>
      <td>${formatStudentNameHtml(est.nombreCompleto, est.ci)}</td>
      <td class="td-center">
        <div class="action-group">
          <button type="button" class="btn btn-warning btn-xs btn-detail" data-action="detail" data-idx="${idx}">Ver / Editar</button>
          <button type="button" class="btn btn-primary btn-xs btn-send" data-action="send" data-idx="${idx}">Enviar a SIGED</button>
          <button type="button" class="btn btn-danger-outline btn-xs btn-del-student" data-action="delete" data-idx="${idx}">Eliminar</button>
        </div>
      </td>
      <td class="td-center">${statusBadge}</td>
      ${gradeCells}
    `;

    frag.appendChild(tr);
  });

  tbody.appendChild(frag);
}

async function deleteStudentAt(studentIdx) {
  const course = state.courses[state.activeCourseIndex];
  const est = course?.estudiantes[studentIdx];
  if (!course || !est) return;
  const confirmed = await confirmDeleteModal({
    title: 'Eliminar Estudiante',
    message: `¿Estás seguro de que deseas eliminar a "${est.nombreCompleto}" de este curso?`
  });
  if (!confirmed) return;
  course.estudiantes.splice(studentIdx, 1);
  await saveCoursesIndexedDB(state.user.id, state.courses);
  renderCoursesWorkspace();
  setFeedback(`Estudiante eliminado.`, 'info');
}

// ==================== COMUNICACIÓN CON SIGED (PLUGIN) ====================
async function handleExportStudent(studentIdx) {
  const course = state.courses[state.activeCourseIndex];
  const est = course?.estudiantes[studentIdx];
  if (!course || !est) return;

  const trimestres = getActiveTrimesters();
  if (!trimestres.t1 && !trimestres.t2 && !trimestres.t3) {
    alert('Selecciona al menos un trimestre para enviar a SIGED.');
    return;
  }

  setFeedback(`Enviando notas de ${est.nombreCompleto} a SIGED...`, 'info');
  const res = await bridge.exportStudentGrades(course, est, trimestres);

  if (res.ok) {
    est.sigedStatus = { ok: true, label: `Enviado (${res.copiedCount || 0})` };
    setFeedback(
      `✅ Notas enviadas para ${est.nombreCompleto} (${res.copiedCount || 0} campos llenados).`,
      'success'
    );
  } else {
    est.sigedStatus = { ok: false, label: 'Error envío' };
    const msg = (res.mismatches || ['No se pudo exportar']).join(' | ');
    setFeedback(`❌ ${est.nombreCompleto}: ${msg}`, 'danger');
  }
  saveCoursesIndexedDB(state.user.id, state.courses);
  renderStudentsTable();
}

function setFeedback(text, tone = 'info') {
  const el = $('siged-feedback');
  if (!el) return;
  el.textContent = text;
  const colors = {
    success: 'var(--success-text)',
    warning: 'var(--warning-text)',
    danger: 'var(--danger-text)',
    info: 'var(--primary-text)'
  };
  el.style.color = colors[tone] || colors.info;
}

// ==================== MODAL VER / EDITAR NOTAS ====================
function getGradeValidationClass(val) {
  if (val === '' || val === null || val === undefined) return '';
  const num = Number(val);
  if (Number.isNaN(num)) return '';
  return num >= 51 ? 'grade-input-pass' : 'grade-input-fail';
}

function getQualValidationClass(text) {
  const len = String(text || '').trim().length;
  if (len === 0) return '';
  return len >= 200 && len <= 300 ? 'grade-input-pass' : 'grade-input-fail';
}

function formatAreaCellHtml(areaName) {
  const text = String(areaName || '');
  const match = text.match(/^(.+?)\s*(\([^()]+\))\s*$/);
  if (!match) {
    return `<strong>${escapeHtml(text)}</strong>`;
  }
  return `<strong>${escapeHtml(match[1])}</strong><div class="area-subnote">${escapeHtml(match[2])}</div>`;
}

function openStudentModal(studentIdx) {
  const course = state.courses[state.activeCourseIndex];
  const est = course?.estudiantes[studentIdx];
  if (!est) return;

  state.modalStudentIndex = studentIdx;
  $('modal-student-name').textContent = est.nombreCompleto;
  $('modal-student-rude').textContent = est.ci ? `Curso: ${course.sheetName} · CI: ${est.ci}` : `Curso: ${course.sheetName}`;

  const thead = $('modal-grades-thead');
  const tbody = $('modal-grades-tbody');
  tbody.innerHTML = '';

  const isTrimestral = course.planillaTipo !== 'FINAL';
  const isCualitativa = Boolean(course.esCualitativa || course.nivel === 'INICIAL');
  const modalTable = tbody.closest('table');
  if (modalTable) {
    modalTable.classList.toggle('qual-single-table', isCualitativa && isTrimestral);
  }
  const activos = getActiveTrimesters();
  const activeTrimKey = activos.t1 ? 't1' : activos.t2 ? 't2' : 't3';
  const trimLabels = { t1: '1er Trim', t2: '2do Trim', t3: '3er Trim' };

  if (thead) {
    if (isTrimestral) {
      thead.innerHTML = `
        <tr>
          <th>Nro</th>
          <th>Área / Materia</th>
          <th>${trimLabels[activeTrimKey]}</th>
          ${isCualitativa ? '' : '<th>Promedio</th>'}
        </tr>
      `;
    } else {
      thead.innerHTML = `
        <tr>
          <th>Nro</th>
          <th>Área / Materia</th>
          <th>1er Trim</th>
          <th>2do Trim</th>
          <th>3er Trim</th>
          ${isCualitativa ? '' : '<th>Promedio</th>'}
        </tr>
      `;
    }
  }

  est.notas.forEach((n, areaIdx) => {
    const tr = document.createElement('tr');

    if (isCualitativa) {
      const renderQualField = (key) => {
        const rawText = String(n[key] ?? '');
        const len = rawText.trim().length;
        const valClass = getQualValidationClass(rawText);
        return `
          <td>
            <textarea class="qual-textarea ${valClass}" data-field="${key}" maxlength="300" rows="${isTrimestral ? 6 : 4}" placeholder="Escribe entre 200 y 300 caracteres en MAYÚSCULAS...">${escapeHtml(rawText)}</textarea>
            <div class="qual-counter">${len} / 300 car.</div>
          </td>
        `;
      };

      const qualCells = isTrimestral
        ? renderQualField(activeTrimKey)
        : `${renderQualField('t1')}${renderQualField('t2')}${renderQualField('t3')}`;

      tr.innerHTML = `
        <td><strong>${areaIdx + 1}</strong></td>
        <td>${formatAreaCellHtml(n.area)}</td>
        ${qualCells}
      `;

      tr.querySelectorAll('textarea').forEach((ta) => {
        ta.addEventListener('input', () => {
          const start = ta.selectionStart;
          const end = ta.selectionEnd;
          ta.value = ta.value.toUpperCase();
          if (typeof start === 'number' && typeof end === 'number') {
            ta.setSelectionRange(start, end);
          }

          const len = ta.value.trim().length;
          ta.classList.remove('grade-input-pass', 'grade-input-fail');
          const cls = getQualValidationClass(ta.value);
          if (cls) ta.classList.add(cls);
          const counter = ta.parentElement.querySelector('.qual-counter');
          if (counter) counter.textContent = `${len} / 300 car.`;
        });
      });

      tbody.appendChild(tr);
      return;
    }

    const renderInputCell = (key) => {
      const rawVal = n[key] ?? '';
      const valClass = getGradeValidationClass(rawVal);
      return `<td><input type="text" class="grade-input-inline ${valClass}" data-field="${key}" value="${rawVal}" /></td>`;
    };

    const gradeCells = isTrimestral
      ? renderInputCell(activeTrimKey)
      : `${renderInputCell('t1')}${renderInputCell('t2')}${renderInputCell('t3')}`;

    const promVal = isTrimestral
      ? (n[activeTrimKey] !== '' && n[activeTrimKey] !== undefined ? n[activeTrimKey] : n.promedio)
      : n.promedio;

    tr.innerHTML = `
      <td><strong>${areaIdx + 1}</strong></td>
      <td>${formatAreaCellHtml(n.area)}</td>
      ${gradeCells}
      <td class="grade-cell"><span class="grade-prom-pill ${getGradeValidationClass(promVal)}">${promVal ?? '—'}</span></td>
    `;
    const promEl = tr.querySelector('.grade-prom-pill');

    tr.querySelectorAll('input').forEach((inp) => {
      const updateInputColor = () => {
        inp.classList.remove('grade-input-pass', 'grade-input-fail');
        const cls = getGradeValidationClass(inp.value);
        if (cls) inp.classList.add(cls);
      };

      inp.addEventListener('input', () => {
        updateInputColor();
        const num = Number(inp.value);
        const cleanVal = inp.value.trim() === '' || Number.isNaN(num) ? '' : Math.round(num);
        let prom = '';
        if (isTrimestral) {
          prom = cleanVal;
        } else {
          const rowInputs = Array.from(tr.querySelectorAll('input'));
          const vals = rowInputs
            .map((el) => {
              const v = Number(el.value);
              return el.value.trim() === '' || Number.isNaN(v) ? null : Math.round(v);
            })
            .filter((v) => typeof v === 'number');
          prom = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : '';
        }
        promEl.textContent = prom !== '' ? prom : '—';
        promEl.classList.remove('grade-input-pass', 'grade-input-fail');
        const promCls = getGradeValidationClass(prom);
        if (promCls) promEl.classList.add(promCls);
      });
    });
    tbody.appendChild(tr);
  });

  $('student-modal').classList.remove('hidden');
}

async function saveStudentModalChanges() {
  const course = state.courses[state.activeCourseIndex];
  const est = course?.estudiantes[state.modalStudentIndex];
  if (!course || !est) {
    closeStudentModal();
    return;
  }

  const isTrimestral = course.planillaTipo !== 'FINAL';
  const isCualitativa = Boolean(course.esCualitativa || course.nivel === 'INICIAL');
  const tbody = $('modal-grades-tbody');
  const rows = Array.from(tbody.querySelectorAll('tr'));

  // Validar que ningún campo editable esté vacío ni fuera de rango
  let hasError = false;
  let errorMsg = '';

  rows.forEach((tr) => {
    if (isCualitativa) {
      tr.querySelectorAll('textarea:not([readonly])').forEach((ta) => {
        ta.value = ta.value.trim().toUpperCase();
        const len = ta.value.length;
        if (len === 0 || len < 200 || len > 300) {
          hasError = true;
          ta.classList.remove('grade-input-pass');
          ta.classList.add('grade-input-fail');
          errorMsg = len === 0
            ? 'La valoración cualitativa no puede estar vacía.'
            : `La valoración cualitativa debe tener entre 200 y 300 caracteres (actual: ${len}).`;
        }
      });
    } else {
      tr.querySelectorAll('input:not([readonly])').forEach((inp) => {
        const raw = inp.value.trim();
        const num = Number(raw);
        if (raw === '' || Number.isNaN(num) || num < 0 || num > 100) {
          hasError = true;
          inp.classList.remove('grade-input-pass');
          inp.classList.add('grade-input-fail');
          errorMsg = 'Todas las notas editables son obligatorias y deben estar entre 0 y 100.';
        }
      });
    }
  });

  if (hasError) {
    alert(errorMsg);
    return;
  }

  rows.forEach((tr, areaIdx) => {
    const notaObj = est.notas[areaIdx];
    if (!notaObj) return;

    if (isCualitativa) {
      tr.querySelectorAll('textarea:not([readonly])').forEach((ta) => {
        const field = ta.dataset.field;
        notaObj[field] = ta.value.trim().toUpperCase();
      });
      notaObj.promedio = '';
      return;
    }

    tr.querySelectorAll('input:not([readonly])').forEach((inp) => {
      const field = inp.dataset.field;
      const num = Number(inp.value);
      notaObj[field] = inp.value.trim() === '' || Number.isNaN(num) ? '' : Math.round(num);
    });

    if (isTrimestral) {
      const activos = getActiveTrimesters();
      const activeKey = activos.t1 ? 't1' : activos.t2 ? 't2' : 't3';
      notaObj.promedio = notaObj[activeKey];
    } else {
      const vals = ['t1', 't2', 't3']
        .map((k) => notaObj[k])
        .filter((v) => typeof v === 'number');
      notaObj.promedio = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : '';
    }
  });

  await persistCoursesLocal();
  renderStudentsTable();
  setFeedback(`Notas de ${est.nombreCompleto} actualizadas y respaldadas localmente.`, 'success');
  closeStudentModal();
}

function closeStudentModal() {
  state.modalStudentIndex = null;
  $('student-modal').classList.add('hidden');
}

// ==================== PANEL ADMIN ====================
async function renderAdminUsers() {
  const users = await listUsers();
  const tbody = $('admin-users-tbody');
  tbody.innerHTML = '';
  const frag = document.createDocumentFragment();

  users.forEach((u) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(u.nombre)}</td>
      <td><code>${escapeHtml(u.usuario)}</code></td>
      <td><span class="badge ${u.rol === 'admin' ? 'badge-primary' : 'badge-success'}">${escapeHtml(u.rol.toUpperCase())}</span></td>
      <td>
        ${
          u.id !== state.user?.id
            ? `<button type="button" class="btn btn-danger-outline btn-xs btn-del-user">Eliminar</button>`
            : '<span class="muted-text">Sesión actual</span>'
        }
      </td>
    `;
    const delBtn = tr.querySelector('.btn-del-user');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        const confirmed = await confirmDeleteModal({
          title: 'Eliminar Usuario',
          message: `¿Estás seguro de que deseas eliminar al usuario "${u.nombre}" (${u.usuario})?`
        });
        if (!confirmed) return;
        await deleteUser(u.id);
        await renderAdminUsers();
      });
    }
    frag.appendChild(tr);
  });

  tbody.appendChild(frag);
}

function confirmDeleteModal({ title = 'Confirmar Eliminación', message, confirmText = 'Sí, Eliminar' }) {
  const modal = $('confirm-delete-modal');
  if (!modal) return Promise.resolve(false);

  $('confirm-delete-title').textContent = title;
  $('confirm-delete-message').textContent = message;
  $('btn-confirm-delete').textContent = confirmText;
  modal.classList.remove('hidden');

  return new Promise((resolve) => {
    const confirmBtn = $('btn-confirm-delete');
    const cancelBtn = $('btn-cancel-delete');
    const closeXBtn = $('btn-cancel-delete-x');

    const cleanup = (result) => {
      modal.classList.add('hidden');
      confirmBtn.removeEventListener('click', onConfirm);
      cancelBtn.removeEventListener('click', onCancel);
      closeXBtn.removeEventListener('click', onCancel);
      modal.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKeydown);
      resolve(result);
    };

    const onConfirm = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onBackdrop = (e) => {
      if (e.target === modal) cleanup(false);
    };
    const onKeydown = (e) => {
      if (e.key === 'Escape') cleanup(false);
    };

    confirmBtn.addEventListener('click', onConfirm);
    cancelBtn.addEventListener('click', onCancel);
    closeXBtn.addEventListener('click', onCancel);
    modal.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKeydown);
  });
}

// ==================== UTILIDADES ====================
function formatStudentNameHtml(fullName, ci = '') {
  const clean = String(fullName || '').trim();
  if (!clean) return '<strong>—</strong>';

  let apellidos = clean;
  let nombres = '';

  if (clean.includes(',')) {
    const [last, ...rest] = clean.split(',');
    apellidos = last.trim();
    nombres = rest.join(',').trim();
  } else {
    const parts = clean.split(/\s+/);
    if (parts.length >= 3) {
      apellidos = parts.slice(0, 2).join(' ');
      nombres = parts.slice(2).join(' ');
    }
  }

  return `
    <div class="student-name-stack">
      <span class="student-last">${escapeHtml(apellidos)}</span>
      ${nombres ? `<span class="student-first">${escapeHtml(nombres)}</span>` : ''}
      ${ci ? `<span class="muted-text" style="font-size:0.72rem;">CI: ${escapeHtml(ci)}</span>` : ''}
    </div>
  `;
}

function shortenArea(name, maxLen = 34) {
  return name.length > maxLen ? name.slice(0, maxLen - 1) + '…' : name;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

document.addEventListener('DOMContentLoaded', init);
