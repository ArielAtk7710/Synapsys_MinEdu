// Constantes locales y credenciales iniciales (Modo Local / Demo)

export const STORAGE_KEYS = {
  USERS: 'synapsys_minedu_local_users',
  SESSION: 'synapsys_minedu_session',
  COURSES: 'synapsys_minedu_courses'
};

// Usuarios por defecto cuando aún no se ha conectado Supabase
export const DEFAULT_LOCAL_USERS = [
  {
    id: 'local-admin-1',
    nombre: 'Administrador General',
    usuario: 'admin',
    password: 'admin123',
    rol: 'admin'
  },
  {
    id: 'local-docente-1',
    nombre: 'Docente Demo Bolivia',
    usuario: 'docente',
    password: 'docente123',
    rol: 'docente'
  }
];
