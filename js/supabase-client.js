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

const HAS_UPPERCASE_RE = /[A-ZÁÉÍÓÚÜÑ]/;

export async function loginUser(identifier, password) {
  const cleanId = String(identifier || '').trim();
  const rawPass = String(password || '');

  if (HAS_UPPERCASE_RE.test(cleanId) || HAS_UPPERCASE_RE.test(rawPass)) {
    return {
      ok: false,
      message: 'El usuario y la contraseña deben escribirse siempre en minúsculas.'
    };
  }

  const users = ensureLocalUsers();
  const found = users.find(
    (u) => u.usuario === cleanId && u.password === rawPass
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
  const cleanUser = String(usuario || '').trim();
  const rawPass = String(password || '');

  if (HAS_UPPERCASE_RE.test(cleanUser) || HAS_UPPERCASE_RE.test(rawPass)) {
    return {
      ok: false,
      message: 'El usuario y la contraseña deben estar siempre en minúsculas.'
    };
  }

  const users = ensureLocalUsers();
  if (users.some((u) => u.usuario.toLowerCase() === cleanUser.toLowerCase())) {
    return { ok: false, message: 'Ese usuario ya existe.' };
  }
  users.push({
    id: 'local-' + Date.now(),
    nombre,
    usuario: cleanUser,
    password: rawPass,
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
