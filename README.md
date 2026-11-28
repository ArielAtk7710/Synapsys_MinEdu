# SynapSys MINEDU — Carga de Notas SIGED (Bolivia)

Aplicación web 100% estática (HTML + CSS + JavaScript) compatible con **GitHub Pages**, **Supabase** y el **Plugin Chrome de MINEDU** (`chrome-extension-minedu`), diseñada para que docentes de Bolivia (Inicial, Primaria y Secundaria) suban sus planillas Excel y envíen sus notas al sistema **SIGED**.

## Características

- **Login con Roles (`Admin` y `Docente`)**:
  - Funciona de inmediato en modo local (`admin` / `admin123` y `docente` / `docente123`) y se conecta a **Supabase** cuando configures tu `Project URL` y `Anon Key` desde el Panel Admin.
- **Carga de Excel por Pestañas**:
  - Cada pestaña (hoja) del archivo `.xlsx` o `.xls` se convierte automáticamente en una pestaña de curso dentro de la interfaz web.
  - Incluye botón **Descargar Plantilla Excel** con ejemplos de Inicial, Primaria y Secundaria.
- **Compatible con el Plugin de MINEDU (sin modificar el plugin)**:
  - Detecta automáticamente el plugin Chrome (`SYNAPSYS_PING` / `SYNAPSYS_PONG`).
  - Envía los eventos `SYNAPSYS_VALIDATE_STUDENT` y `SYNAPSYS_EXPORT_MINEDU` con la estructura exacta que espera `siged-injector.js`.

## Cómo probar en local con el Plugin de MINEDU

El plugin actual (`chrome-extension-minedu/manifest.json`) escucha en `http://localhost:5173/*` y `http://127.0.0.1:5173/*`. Para probarlo en local sin modificar el plugin, levanta esta carpeta en el puerto `5173`:

```bash
cd Synapsys_MinEdu
npx serve -l 5173
```

Luego abre `http://localhost:5173` en Chrome.

## Cómo publicar en GitHub Pages

1. Sube la carpeta `Synapsys_MinEdu` a tu repositorio de GitHub (o configura GitHub Pages apuntando a esa carpeta / rama).
2. *(Cuando estés listo para usar el plugin en producción)*, recuerda agregar tu dominio `https://tu-usuario.github.io/*` en `host_permissions` y `content_scripts.matches` del `manifest.json` de tu extensión.

## Cómo conectar Supabase

1. Crea un proyecto gratuito en [Supabase](https://supabase.com).
2. Ejecuta el archivo `supabase_schema.sql` en el **SQL Editor** de Supabase.
3. Inicia sesión como **Admin** en la web, ve al **Panel Admin**, pega tu **Project URL** y **Anon Public Key**, y presiona **Probar Conexión**.
