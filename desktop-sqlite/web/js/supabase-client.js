import { DEFAULT_LOCAL_USERS, STORAGE_KEYS } from './config.js';

const HAS_UPPERCASE_RE = /[A-ZÁÉÍÓÚÜÑ]/;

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

export async function loginUser(identifier, password) {
  const cleanId = String(identifier || '').trim();
  const rawPass = String(password || '');

  if (HAS_UPPERCASE_RE.test(cleanId) || HAS_UPPERCASE_RE.test(rawPass)) {
    return {
      ok: false,
      message: 'El usuario y la contraseña deben escribirse siempre en minúsculas.'
    };
  }

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: cleanId, password: rawPass })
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
  const cleanUser = String(usuario || '').trim();
  const rawPass = String(password || '');

  if (HAS_UPPERCASE_RE.test(cleanUser) || HAS_UPPERCASE_RE.test(rawPass)) {
    return {
      ok: false,
      message: 'El usuario y la contraseña deben estar siempre en minúsculas.'
    };
  }

  try {
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre, usuario: cleanUser, password: rawPass, rol })
    });
    const data = await res.json();
    return { ok: Boolean(data.ok), message: data.message };
  } catch {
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
