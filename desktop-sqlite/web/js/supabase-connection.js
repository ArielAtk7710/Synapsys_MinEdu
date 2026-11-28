// Clase exclusiva para la conexión con Supabase.
// Configura aquí tu Project URL y Anon Public Key directamente por código.

export class SupabaseConnection {
  static SUPABASE_URL = '';
  static SUPABASE_ANON_KEY = '';

  constructor(url = SupabaseConnection.SUPABASE_URL, anonKey = SupabaseConnection.SUPABASE_ANON_KEY) {
    this.url = String(url || '').trim();
    this.anonKey = String(anonKey || '').trim();
    this.client = null;
  }

  isConfigured() {
    return Boolean(this.url && this.anonKey && typeof window !== 'undefined' && window.supabase);
  }

  getClient() {
    if (!this.isConfigured()) return null;
    if (!this.client) {
      this.client = window.supabase.createClient(this.url, this.anonKey);
    }
    return this.client;
  }

  async testConnection() {
    const sb = this.getClient();
    if (!sb) {
      return {
        ok: false,
        message: 'Configura SUPABASE_URL y SUPABASE_ANON_KEY en js/supabase-connection.js.'
      };
    }
    try {
      const { error } = await sb.from('profiles').select('id').limit(1);
      if (error) {
        return { ok: false, message: `Conectado, pero revisa el esquema SQL: ${error.message}` };
      }
      return { ok: true, message: 'Conexión exitosa con Supabase.' };
    } catch (err) {
      return { ok: false, message: err.message || 'Error de red al conectar con Supabase.' };
    }
  }
}

export const supabaseConnection = new SupabaseConnection();
