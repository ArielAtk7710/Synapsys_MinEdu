// Puente de comunicación con los plugins Chrome de MINEDU (sin modificar los plugins)

export class MineduBridge {
  constructor(onStatusChange) {
    this.bridgeConnected = false;
    this.bulkConnected = false;
    this.version = null;
    this.onStatusChange = onStatusChange;
    this.pendingResolvers = new Map();
    this.targetOrigin =
      window.location.origin && window.location.origin !== 'null' ? window.location.origin : '*';

    window.addEventListener('message', (event) => this.handleMessage(event));
    this.checkInitialDataset();
    this.ping();
    setInterval(() => {
      if (document.visibilityState === 'visible') {
        this.ping();
      }
    }, 4000);
  }

  checkInitialDataset() {
    if (document.documentElement.dataset.synapsysExtension) {
      this.bridgeConnected = true;
      this.version = document.documentElement.dataset.synapsysExtension;
    }
    if (document.documentElement.dataset.synapsysBulkExtension) {
      this.bulkConnected = true;
    }
    this.notifyStatus();
  }

  ping() {
    this.checkInitialDataset();
    window.postMessage({ type: 'SYNAPSYS_PING' }, this.targetOrigin);
    window.postMessage({ type: 'SYNAPSYS_BULK_PING' }, this.targetOrigin);
  }

  notifyStatus() {
    if (typeof this.onStatusChange === 'function') {
      this.onStatusChange({
        bridgeConnected: this.bridgeConnected,
        bulkConnected: this.bulkConnected,
        version: this.version
      });
    }
  }

  handleMessage(event) {
    if (event.source !== window || !event.data) return;
    const data = event.data;

    if (data.type === 'SYNAPSYS_PONG') {
      this.bridgeConnected = true;
      this.version = data.version || '1.1.0';
      this.notifyStatus();
      return;
    }

    if (data.type === 'SYNAPSYS_BULK_PONG') {
      this.bulkConnected = true;
      this.notifyStatus();
      return;
    }

    if (data.type === 'SYNAPSYS_VALIDATE_RESULT') {
      const pending = this.pendingResolvers.get('validate');
      if (pending) {
        this.pendingResolvers.delete('validate');
        pending.resolve(data.result);
      }
      return;
    }

    if (data.type === 'SYNAPSYS_EXPORT_RESULT') {
      const pending = this.pendingResolvers.get('export');
      if (pending) {
        this.pendingResolvers.delete('export');
        pending.resolve(data.result);
      }
      return;
    }

    if (data.type === 'SYNAPSYS_BULK_RESULT') {
      const pending = this.pendingResolvers.get('bulk');
      if (pending) {
        this.pendingResolvers.delete('bulk');
        pending.resolve(data.result);
      }
    }
  }

  registerPending(key, timeoutMs, timeoutMessage) {
    const prev = this.pendingResolvers.get(key);
    if (prev) {
      clearTimeout(prev.timeout);
      this.pendingResolvers.delete(key);
      prev.resolve({ ok: false, mismatches: ['Solicitud reemplazada por una nueva.'] });
    }

    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.pendingResolvers.delete(key);
        resolve({ ok: false, mismatches: [timeoutMessage] });
      }, timeoutMs);

      this.pendingResolvers.set(key, {
        timeout,
        resolve: (res) => {
          clearTimeout(timeout);
          resolve(res || { ok: false, mismatches: ['Sin respuesta del plugin.'] });
        }
      });
    });
  }

  validateStudent(curso, estudiante) {
    if (!this.bridgeConnected) {
      return Promise.resolve({
        ok: false,
        mismatches: ['Plugin Chrome "SynapSys → SIGED MINEDU Bridge" no detectado en esta pestaña.']
      });
    }

    const promise = this.registerPending(
      'validate',
      6000,
      'Tiempo de espera agotado al validar con SIGED. Asegúrate de tener SIGED abierto.'
    );

    window.postMessage(
      {
        type: 'SYNAPSYS_VALIDATE_STUDENT',
        requestId: Date.now(),
        curso: {
          nivel: curso.nivel,
          turno: curso.turno,
          grado: curso.grado,
          paralelo: curso.paralelo,
          gestion: curso.gestion
        },
        estudiante: {
          codigoRude: estudiante.codigoRude,
          nombreCompleto: estudiante.nombreCompleto,
          estadoMatricula: estudiante.estadoMatricula
        }
      },
      this.targetOrigin
    );

    return promise;
  }

  exportStudentGrades(curso, estudiante, trimestresActivos) {
    if (!this.bridgeConnected) {
      return Promise.resolve({
        ok: false,
        mismatches: ['Plugin Chrome "SynapSys → SIGED MINEDU Bridge" no detectado.']
      });
    }

    const promise = this.registerPending(
      'export',
      10000,
      'Tiempo de espera agotado al enviar notas a SIGED.'
    );

    window.postMessage(
      {
        type: 'SYNAPSYS_EXPORT_MINEDU',
        payload: {
          source: 'SYNAPSYS_MINEDU_EXPORT',
          curso: {
            nivel: curso.nivel,
            turno: curso.turno,
            grado: curso.grado,
            paralelo: curso.paralelo,
            gestion: curso.gestion
          },
          estudiante: {
            codigoRude: estudiante.codigoRude,
            nombreCompleto: estudiante.nombreCompleto,
            estadoMatricula: estudiante.estadoMatricula
          },
          trimestresActivos,
          notas: estudiante.notas
        }
      },
      this.targetOrigin
    );

    return promise;
  }
}
