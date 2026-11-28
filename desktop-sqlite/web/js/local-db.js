// Almacenamiento local persistente sin base de datos externa (IndexedDB + respaldo en localStorage)

const DB_NAME = 'SynapSysMinEduDB';
const DB_VERSION = 1;
const STORE_NAME = 'courses_store';

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'userId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCoursesIndexedDB(userId, courses) {
  const updatedAt = new Date().toISOString();

  try {
    await fetch('/api/courses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, courses })
    });
  } catch {
    // Si falla el endpoint local, seguimos guardando en respaldo de navegador
  }

  try {
    localStorage.setItem(`synapsys_minedu_courses_${userId}`, JSON.stringify(courses));
    localStorage.setItem(`synapsys_minedu_last_saved_${userId}`, updatedAt);
    localStorage.setItem(
      `synapsys_minedu_auto_backup_json_${userId}`,
      JSON.stringify({
        app: 'SynapSys_MinEdu',
        version: '1.0.0',
        updatedAt,
        courses
      })
    );
  } catch {
    // Si excede cuota de localStorage, SQLite e IndexedDB siguen guardando todo
  }

  try {
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        userId,
        courses,
        updatedAt
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback ya guardado en localStorage
  }

  return updatedAt;
}

export function getLastSavedTimestamp(userId) {
  try {
    return localStorage.getItem(`synapsys_minedu_last_saved_${userId}`) || null;
  } catch {
    return null;
  }
}

export async function loadCoursesIndexedDB(userId) {
  let sqliteCourses = null;
  try {
    const res = await fetch(`/api/courses?userId=${encodeURIComponent(userId)}`);
    if (res.ok) {
      const data = await res.json();
      if (data.ok && Array.isArray(data.courses) && data.courses.length > 0) {
        return data.courses;
      }
      sqliteCourses = Array.isArray(data.courses) ? data.courses : [];
    }
  } catch {
    // Fallback a IndexedDB / localStorage
  }

  let legacyCourses = [];
  try {
    const db = await openDatabase();
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(userId);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (record && Array.isArray(record.courses)) {
      legacyCourses = record.courses;
    }
  } catch {
    // Fallback a localStorage
  }

  if (legacyCourses.length === 0) {
    try {
      legacyCourses = JSON.parse(localStorage.getItem(`synapsys_minedu_courses_${userId}`) || '[]');
    } catch {
      legacyCourses = [];
    }
  }

  // Migración automática: si SQLite estaba vacío y había cursos en el navegador, los migramos a SQLite
  if (sqliteCourses && sqliteCourses.length === 0 && legacyCourses.length > 0) {
    try {
      await fetch('/api/courses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, courses: legacyCourses })
      });
    } catch {
      // Ignorar si falla
    }
  }

  return legacyCourses;
}

function csvEscape(val) {
  const str = String(val ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const cleanText = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function exportCoursesBackupCsv(courses) {
  const headers = [
    'Curso',
    'Nivel',
    'Grado',
    'Paralelo',
    'Turno',
    'Gestion',
    'TipoPlanilla',
    'EsCualitativa',
    'Estudiante',
    'CI',
    'Area',
    'T1',
    'T2',
    'T3',
    'Promedio'
  ];

  const lines = [headers.join(',')];

  (courses || []).forEach((c) => {
    const isCual = Boolean(c.esCualitativa || c.nivel === 'INICIAL');
    if (!c.estudiantes || c.estudiantes.length === 0) {
      (c.areas || []).forEach((area) => {
        lines.push(
          [
            c.sheetName,
            c.nivel,
            c.grado,
            c.paralelo,
            c.turno,
            c.gestion,
            c.planillaTipo || 'TRIMESTRAL',
            isCual ? 'SI' : 'NO',
            '',
            '',
            area,
            '',
            '',
            '',
            ''
          ]
            .map(csvEscape)
            .join(',')
        );
      });
      return;
    }

    c.estudiantes.forEach((est) => {
      (est.notas || []).forEach((n) => {
        lines.push(
          [
            c.sheetName,
            c.nivel,
            c.grado,
            c.paralelo,
            c.turno,
            c.gestion,
            c.planillaTipo || 'TRIMESTRAL',
            isCual ? 'SI' : 'NO',
            est.nombreCompleto,
            est.ci || '',
            n.area,
            n.t1 ?? '',
            n.t2 ?? '',
            n.t3 ?? '',
            n.promedio ?? ''
          ]
            .map(csvEscape)
            .join(',')
        );
      });
    });
  });

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Respaldo_SynapSys_MinEdu_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function parseCoursesBackupCsv(file) {
  const text = await file.text();
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    throw new Error('El archivo CSV está vacío o no tiene filas de datos.');
  }

  const headers = rows[0].map((h) => h.trim().toUpperCase());
  const idx = (name) => headers.indexOf(name);

  const iCurso = idx('CURSO');
  const iNivel = idx('NIVEL');
  const iGrado = idx('GRADO');
  const iParalelo = idx('PARALELO');
  const iTurno = idx('TURNO');
  const iGestion = idx('GESTION');
  const iTipo = idx('TIPOPLANILLA');
  const iCual = idx('ESCUALITATIVA');
  const iEst = idx('ESTUDIANTE');
  const iCi = idx('CI');
  const iArea = idx('AREA');
  const iT1 = idx('T1');
  const iT2 = idx('T2');
  const iT3 = idx('T3');
  const iProm = idx('PROMEDIO');

  if (iCurso === -1 || iArea === -1) {
    throw new Error('El CSV no tiene el formato de respaldo de SynapSys_MinEdu (faltan columnas Curso/Area).');
  }

  const toVal = (raw) => {
    const s = String(raw ?? '').trim();
    if (s === '') return '';
    const n = Number(s.replace(',', '.'));
    return Number.isNaN(n) ? s.toUpperCase() : Math.round(n);
  };

  const coursesMap = new Map();

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length < 2) continue;
    const sheetName = String(row[iCurso] || '').trim();
    const area = String(row[iArea] || '').trim();
    if (!sheetName || !area) continue;

    if (!coursesMap.has(sheetName)) {
      const nivel = iNivel >= 0 ? String(row[iNivel] || 'PRIMARIA').trim().toUpperCase() : 'PRIMARIA';
      const esCualitativa =
        (iCual >= 0 && String(row[iCual] || '').trim().toUpperCase() === 'SI') || nivel === 'INICIAL';
      coursesMap.set(sheetName, {
        id: `curso-csv-${Date.now()}-${coursesMap.size}`,
        sheetName,
        nivel,
        grado: iGrado >= 0 ? String(row[iGrado] || '').trim().toUpperCase() : '',
        paralelo: iParalelo >= 0 ? String(row[iParalelo] || 'A').trim().toUpperCase() : 'A',
        turno: iTurno >= 0 ? String(row[iTurno] || 'MAÑANA').trim().toUpperCase() : 'MAÑANA',
        gestion: iGestion >= 0 ? String(row[iGestion] || String(new Date().getFullYear())).trim() : String(new Date().getFullYear()),
        planillaTipo: iTipo >= 0 ? String(row[iTipo] || 'TRIMESTRAL').trim().toUpperCase() : 'TRIMESTRAL',
        esCualitativa,
        areas: [],
        studentsMap: new Map()
      });
    }

    const course = coursesMap.get(sheetName);
    if (!course.areas.includes(area)) {
      course.areas.push(area);
    }

    const estName = iEst >= 0 ? String(row[iEst] || '').trim().toUpperCase() : '';
    if (!estName) continue;

    if (!course.studentsMap.has(estName)) {
      course.studentsMap.set(estName, {
        codigoRude: `CSV-${course.studentsMap.size + 1}`,
        ci: iCi >= 0 ? String(row[iCi] || '').trim().toUpperCase() : '',
        nombreCompleto: estName,
        estadoMatricula: 'EFECTIVO',
        notas: [],
        sigedStatus: null
      });
    }

    const est = course.studentsMap.get(estName);
    est.notas.push({
      area,
      t1: iT1 >= 0 ? toVal(row[iT1]) : '',
      t2: iT2 >= 0 ? toVal(row[iT2]) : '',
      t3: iT3 >= 0 ? toVal(row[iT3]) : '',
      promedio: iProm >= 0 ? toVal(row[iProm]) : ''
    });
  }

  return Array.from(coursesMap.values()).map((c) => ({
    id: c.id,
    sheetName: c.sheetName,
    nivel: c.nivel,
    grado: c.grado,
    paralelo: c.paralelo,
    turno: c.turno,
    gestion: c.gestion,
    planillaTipo: c.planillaTipo,
    esCualitativa: c.esCualitativa,
    areas: c.areas,
    estudiantes: Array.from(c.studentsMap.values())
  }));
}

export function exportCoursesBackupJson(courses, userName = 'Docente') {
  const payload = {
    app: 'SynapSys_MinEdu',
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    user: userName,
    courses
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Respaldo_SynapSys_MinEdu_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function parseCoursesBackupJson(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.courses)) return parsed.courses;
  throw new Error('El archivo JSON no contiene una estructura válida de SynapSys_MinEdu.');
}
