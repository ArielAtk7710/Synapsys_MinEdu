# SynapSys MINEDU — Carga de Notas SIGED (Bolivia)

Aplicación web estática diseñada para **GitHub Pages** y compatible con el **Plugin Chrome de MINEDU**, para que docentes de Bolivia (Inicial, Primaria y Secundaria) carguen sus planillas Excel o registren notas manualmente y las envíen al sistema **SIGED**.

## Características

- **Acceso Docente**:
  - Usuario: `docente` / Contraseña: `docente123` *(usuario y contraseña siempre en minúsculas)*.
  - La sesión se cierra automáticamente al cerrar la pestaña del navegador.
- **Carga de Excel por Pestañas y Registro Manual**:
  - Cada pestaña (hoja) del archivo `.xlsx` o `.xls` se convierte automáticamente en una pestaña de curso dentro de la interfaz web.
  - Incluye plantillas oficiales de Inicial, Primaria y Secundaria (Trimestral y Final).
  - Respaldo y restauración de cursos en formato **CSV** y **JSON**.
- **Modo Offline en Navegador**:
  - Las librerías de Excel funcionan directamente en el navegador sin necesidad de internet para preparar tus notas; solo necesitas conexión al enviar tus notas al portal **SIGED**.
- **Compatible con el Plugin de MINEDU**:
  - Detecta automáticamente el plugin Chrome y permite validar y transferir calificaciones hacia SIGED.

## Instalación del Plugin Chrome (`Plugin MINEDU`)

1. Ubica o descarga la carpeta `Plugin MINEDU` en tu computadora.
2. Abre Google Chrome y entra a `chrome://extensions/` *(desde SynapSys puedes usar el botón de herramienta en la barra superior para copiar este enlace)*.
3. Activa el interruptor **Modo de desarrollador** en la esquina superior derecha.
4. Haz clic en **Cargar descomprimida** (*Load unpacked*) y selecciona la carpeta `Plugin MINEDU`.
5. Verifica que la extensión **SynapSys → SIGED MINEDU Bridge** quede habilitada.

## Cómo usar el Plugin con SIGED

1. Abre la versión web de **SynapSys MINEDU** en Chrome y verifica en la barra superior que aparezca la insignia **Plugin SynapSys SIDEG Conectado**.
2. Inicia sesión, sube tu planilla Excel o registra tus cursos/notas manualmente.
3. Abre el portal **SIGED** (`https://academico.sie.gob.bo/`) en otra ventana o usa el botón **Modo Ventana** para dividir la pantalla (SIGED a la izquierda y SynapSys a la derecha).
4. En SIGED, ingresa al curso y abre el modal **Calificaciones del Estudiante** del alumno que deseas llenar.
5. En SynapSys, verifica que esté marcado el trimestre que quieres enviar (1T, 2T o 3T) y presiona **Enviar a SIGED** en la fila del estudiante.
6. El plugin validará **únicamente el nombre completo del estudiante** en SIGED (sin exigir ni validar Código RUDE), llenará las notas en los campos editables y te mostrará un aviso de confirmación. Revisa los valores y presiona **Guardar Cambios** en SIGED.

> **Nota de validación:** El plugin compara únicamente el **nombre completo del estudiante** entre tu planilla de SynapSys y el modal abierto en SIGED (ignorando mayúsculas, tildes y comas). Si el nombre no coincide, no copiará ninguna nota para evitar errores.

## Licencia y Libre Uso

Este proyecto es de **libre uso** bajo la **Licencia MIT** ([LICENSE](LICENSE)), siempre y cuando se conserve el aviso de derechos de autor y se otorgue el crédito correspondiente al autor principal (**ArielAtk** — [GitHub](https://github.com/ArielAtk7710)).
