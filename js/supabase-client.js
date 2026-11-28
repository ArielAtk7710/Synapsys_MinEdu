import { DEFAULT_LOCAL_USERS, STORAGE_KEYS } from './config.js';

function ensureLocalUsers() {
  const raw = localStorage.getItem(STORAGE_KEYS.USERS);
  if (!raw) {
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(DEFAULT_LOCAL_USERS));
    return [...DEFAULT_LOCAL_USERS];
  }
  try {
    const parsed = JSON.parse(raw);
    const onlyDocentes = Array.isArray(parsed)
      ? parsed.filter((u) => u.rol !== 'admin' && String(u.usuario || '').toLowerCase() !== 'admin')
      : [];
    return onlyDocentes.length > 0 ? onlyDocentes : [...DEFAULT_LOCAL_USERS];
  } catch {
    return [...DEFAULT_LOCAL_USERS];
  }
}

export async function loginUser(identifier, password) {
  const cleanId = identifier.trim();

  if (cleanId.toLowerCase() === 'admin') {
    return {
      ok: false,
      message: 'El acceso de administrador está bloqueado.'
    };
  }

  const users = ensureLocalUsers();
  const found = users.find(
    (u) => u.usuario.toLowerCase() === cleanId.toLowerCase() && u.password === password
  );

  if (!found || found.rol === 'admin') {
    return {
      ok: false,
      message: 'Usuario o contraseña incorrectos.'
    };
  }

  const sessionUser = {
    id: found.id,
    nombre: found.nombre,
    usuario: found.usuario,
    rol: 'docente',
    mode: 'local'
  };
  sessionStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sessionUser));
  return { ok: true, user: sessionUser };
}

export async function logoutUser() {
  sessionStorage.removeItem(STORAGE_KEYS.SESSION);
  localStorage.removeItem(STORAGE_KEYS.SESSION);
}

export function getCurrentSession() {
  try {
    localStorage.removeItem(STORAGE_KEYS.SESSION);
    const session = JSON.parse(sessionStorage.getItem(STORAGE_KEYS.SESSION) || 'null');
    if (session && session.rol === 'admin') {
      sessionStorage.removeItem(STORAGE_KEYS.SESSION);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export async function listUsers() {
  return ensureLocalUsers();
}

export async function createUser({ nombre, usuario, password }) {
  const users = ensureLocalUsers();
  if (usuario.toLowerCase() === 'admin') {
    return { ok: false, message: 'El usuario admin está bloqueado.' };
  }
  if (users.some((u) => u.usuario.toLowerCase() === usuario.toLowerCase())) {
    return { ok: false, message: 'Ese usuario ya existe.' };
  }
  users.push({
    id: 'local-' + Date.now(),
    nombre,
    usuario,
    password,
    rol: 'docente'
  });
  localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  return { ok: true };
}

export async function deleteUser(userId) {
  const users = ensureLocalUsers().filter((u) => u.id !== userId);
  localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  return { ok: true };
}
