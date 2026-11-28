import { DEFAULT_LOCAL_USERS, STORAGE_KEYS } from './config.js';

function ensureLocalUsers() {
  const raw = localStorage.getItem(STORAGE_KEYS.USERS);
  if (!raw) {
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(DEFAULT_LOCAL_USERS));
    return [...DEFAULT_LOCAL_USERS];
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [...DEFAULT_LOCAL_USERS];
    }
    if (!parsed.some((u) => String(u.usuario || '').toLowerCase() === 'admin')) {
      parsed.unshift(DEFAULT_LOCAL_USERS[0]);
      localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    return [...DEFAULT_LOCAL_USERS];
  }
}

export async function loginUser(identifier, password) {
  const cleanId = identifier.trim();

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

export async function logoutUser() {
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

export async function listUsers() {
  return ensureLocalUsers();
}

export async function createUser({ nombre, usuario, password, rol }) {
  const users = ensureLocalUsers();
  if (users.some((u) => u.usuario.toLowerCase() === usuario.toLowerCase())) {
    return { ok: false, message: 'Ese usuario ya existe.' };
  }
  users.push({
    id: 'local-' + Date.now(),
    nombre,
    usuario,
    password,
    rol: rol === 'admin' ? 'admin' : 'docente'
  });
  localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  return { ok: true };
}

export async function deleteUser(userId) {
  const users = ensureLocalUsers().filter((u) => u.id !== userId);
  localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  return { ok: true };
}
