// Constantes locales y credenciales iniciales (Solo Docente)

export const STORAGE_KEYS = {
  USERS: 'synapsys_minedu_local_users',
  SESSION: 'synapsys_minedu_session',
  COURSES: 'synapsys_minedu_courses'
};

// Usuario docente por defecto
export const DEFAULT_LOCAL_USERS = [
  {
    id: 'local-docente-1',
    nombre: 'Docente Demo Bolivia',
    usuario: 'docente',
    password: 'docente123',
    rol: 'docente'
  }
];
