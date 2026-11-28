import { DEFAULT_LOCAL_USERS, STORAGE_KEYS } from './config.js';
import { supabaseConnection } from './supabase-connection.js';

function ensureLocalUsers() {
  const raw = localStorage.getItem(STORAGE_KEYS.USERS);
  if (!raw) {
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(DEFAULT_LOCAL_USERS));
    return [...DEFAULT_LOCAL_USERS];
  }
  try {
    return JSON.parse(raw);
  } catch {
    return [...DEFAULT_LOCAL_USERS];
  }
}

export function isSupabaseConfigured() {
  return supabaseConnection.isConfigured();
}

export function getSupabaseClient() {
  return supabaseConnection.getClient();
}

export async function loginUser(identifier, password) {
  const cleanId = identifier.trim();

  // 1. Intentar con Supabase si está configurado y el identificador parece correo
  if (isSupabaseConfigured() && cleanId.includes('@')) {
    const sb = getSupabaseClient();
    const { data, error } = await sb.auth.signInWithPassword({
      email: cleanId,
      password
    });

    if (error) {
      return { ok: false, message: error.message };
    }

    const userId = data.user.id;
    const { data: profile } = await sb
      .from('profiles')
      .select('nombre, rol')
      .eq('id', userId)
      .single();

    const sessionUser = {
      id: userId,
      nombre: profile?.nombre || data.user.email,
      usuario: data.user.email,
      rol: profile?.rol || 'docente',
      mode: 'supabase'
    };
    sessionStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sessionUser));
    return { ok: true, user: sessionUser };
  }

  // 2. Modo SQLite Local (servidor Rust)
  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: cleanId, password })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        message: data.message || 'Usuario o contraseña incorrectos.'
      };
    }
    sessionStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(data.user));
    return { ok: true, user: data.user };
  } catch {
    // Fallback si se abre fuera del servidor Rust
    const users = ensureLocalUsers();
    const found = users.find(
      (u) => u.usuario.toLowerCase() === cleanId.toLowerCase() && u.password === password
    );

    if (!found) {
      return {
        ok: false,
        message: 'Usuario o contraseña incorrectos.'
      };
    }

    const sessionUser = {
      id: found.id,
      nombre: found.nombre,
      usuario: found.usuario,
      rol: found.rol,
      mode: 'local'
    };
    sessionStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sessionUser));
    return { ok: true, user: sessionUser };
  }
}

export async function logoutUser() {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseClient();
    await sb?.auth.signOut().catch(() => {});
  }
  sessionStorage.removeItem(STORAGE_KEYS.SESSION);
  localStorage.removeItem(STORAGE_KEYS.SESSION);
}

export function getCurrentSession() {
  try {
    localStorage.removeItem(STORAGE_KEYS.SESSION);
    return JSON.parse(sessionStorage.getItem(STORAGE_KEYS.SESSION) || 'null');
  } catch {
    return null;
  }
}

// ==================== GESTIÓN DE USUARIOS (ADMIN) ====================

export async function listUsers() {
  if (isSupabaseConfigured()) {
    const sb = getSupabaseClient();
    const { data, error } = await sb
      .from('profiles')
      .select('id, nombre, email, rol')
      .order('nombre');
    if (!error && Array.isArray(data)) {
      return data.map((u) => ({
        id: u.id,
        nombre: u.nombre,
        usuario: u.email,
        rol: u.rol
      }));
    }
  }
  try {
    const res = await fetch('/api/users');
    if (res.ok) {
      const data = await res.json();
      if (data.ok && Array.isArray(data.users)) return data.users;
    }
  } catch {
    // Fallback
  }
  return ensureLocalUsers();
}

export async function createUser({ nombre, usuario, password, rol }) {
  if (isSupabaseConfigured() && usuario.includes('@')) {
    const sb = getSupabaseClient();
    const { data, error } = await sb.auth.signUp({
      email: usuario,
      password,
      options: {
        data: { nombre, rol }
      }
    });
    if (error) return { ok: false, message: error.message };

    if (data.user) {
      await sb.from('profiles').upsert({
        id: data.user.id,
        nombre,
        email: usuario,
        rol
      });
    }
    return { ok: true };
  }

  try {
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre, usuario, password, rol })
    });
    const data = await res.json();
    return { ok: Boolean(data.ok), message: data.message };
  } catch {
    const users = ensureLocalUsers();
    if (users.some((u) => u.usuario.toLowerCase() === usuario.toLowerCase())) {
      return { ok: false, message: 'Ese usuario ya existe.' };
    }
    users.push({
      id: 'local-' + Date.now(),
      nombre,
      usuario,
      password,
      rol
    });
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
    return { ok: true };
  }
}

export async function deleteUser(userId) {
  try {
    await fetch(`/api/users?id=${encodeURIComponent(userId)}`, { method: 'DELETE' });
    return { ok: true };
  } catch {
    const users = ensureLocalUsers().filter((u) => u.id !== userId);
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
    return { ok: true };
  }
}

// ==================== CURSOS Y NOTAS ====================

export function saveCoursesLocal(userId, courses) {
  localStorage.setItem(`${STORAGE_KEYS.COURSES}_${userId}`, JSON.stringify(courses));
}

export function loadCoursesLocal(userId) {
  try {
    return JSON.parse(localStorage.getItem(`${STORAGE_KEYS.COURSES}_${userId}`) || '[]');
  } catch {
    return [];
  }
}

export async function saveCoursesToSupabase(userId, courses) {
  saveCoursesLocal(userId, courses);
  if (!isSupabaseConfigured()) {
    return { ok: false, message: 'Supabase no está configurado aún. Guardado localmente.' };
  }

  const sb = getSupabaseClient();
  const payload = courses.map((c) => ({
    docente_id: userId,
    nombre_curso: c.sheetName,
    nivel: c.nivel,
    grado: c.grado,
    paralelo: c.paralelo,
    turno: c.turno,
    gestion: c.gestion,
    datos_json: {
      areas: c.areas,
      estudiantes: c.estudiantes
    }
  }));

  const { error } = await sb.from('cursos_notas').upsert(payload, {
    onConflict: 'docente_id,nombre_curso'
  });

  if (error) {
    return { ok: false, message: `Error al guardar en Supabase: ${error.message}` };
  }
  return { ok: true, message: `${courses.length} curso(s) guardados en Supabase.` };
}
