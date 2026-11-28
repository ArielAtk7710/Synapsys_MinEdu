// Parser y generador de archivos Excel (.xlsx / .xls) para Bolivia MINEDU (Trimestral y Final)

const normalize = (str) =>
  String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

const SAMPLE_NAMES = [
  'MENDOZA QUISPE, LUCIA VALERIA',
  'ROJAS MAMANI, DIEGO ALEJANDRO',
  'VARGAS CONDORI, SOFIA CAMILA'
];

function getGradeTabColor(tabName) {
  const upper = normalize(tabName);
  if (upper.includes('1RA') || upper.includes('1RO')) return '3B82F6'; // Azul
  if (upper.includes('2DA') || upper.includes('2DO')) return '10B981'; // Verde esmeralda
  if (upper.includes('3RO')) return 'F59E0B'; // Ámbar
  if (upper.includes('4TO')) return 'EC4899'; // Rosa
  if (upper.includes('5TO')) return '8B5CF6'; // Violeta
  if (upper.includes('6TO')) return 'EF4444'; // Rojo
  return '64748B';
}

export function getOfficialCurriculum(levelKey) {
  const cfg = PLANTILLAS_OFICIALES[levelKey] || PLANTILLAS_OFICIALES.SECUNDARIA_3_6;
  return {
    esCualitativa: Boolean(cfg.esCualitativa),
    materias: [...cfg.materias]
  };
}

/**
 * Genera los 3 estudiantes de ejemplo (con notas de muestra) para cursos creados manualmente.
 */
export function createSampleStudents(curriculum, planillaTipo = 'TRIMESTRAL', activeTrim = 't3') {
  const isFinal = planillaTipo === 'FINAL';
  const isCualitativa = Boolean(curriculum?.esCualitativa);
  const materias = curriculum?.materias || [];

  return SAMPLE_NAMES.map((nombre, sIdx) => {
    const notas = materias.map((area, mIdx) => {
      if (isCualitativa) {
        if (isFinal) {
          return {
            area,
            t1: INICIAL_TEXTOS_DEMO.t1[sIdx % INICIAL_TEXTOS_DEMO.t1.length],
            t2: INICIAL_TEXTOS_DEMO.t2[sIdx % INICIAL_TEXTOS_DEMO.t2.length],
            t3: INICIAL_TEXTOS_DEMO.t3[sIdx % INICIAL_TEXTOS_DEMO.t3.length],
            promedio: ''
          };
        }
        const textos = INICIAL_TEXTOS_DEMO[activeTrim] || INICIAL_TEXTOS_DEMO.t3;
        return {
          area,
          t1: activeTrim === 't1' ? textos[sIdx % textos.length] : '',
          t2: activeTrim === 't2' ? textos[sIdx % textos.length] : '',
          t3: activeTrim === 't3' ? textos[sIdx % textos.length] : '',
          promedio: ''
        };
      }

      const base = 75 + ((sIdx * 4) % 20);
      const val1 = Math.min(100, base + ((mIdx * 3) % 15));
      if (isFinal) {
        const val2 = Math.min(100, val1 + 2);
        const val3 = Math.min(100, val1 - 1);
        return {
          area,
          t1: val1,
          t2: val2,
          t3: val3,
          promedio: Math.round((val1 + val2 + val3) / 3)
        };
      }
      return {
        area,
        t1: activeTrim === 't1' ? val1 : '',
        t2: activeTrim === 't2' ? val1 : '',
        t3: activeTrim === 't3' ? val1 : '',
        promedio: val1
      };
    });

    return {
      codigoRude: `MAN-${Date.now()}-${sIdx + 1}`,
      ci: '',
      nombreCompleto: nombre,
      estadoMatricula: 'EFECTIVO',
      notas,
      sigedStatus: null
    };
  });
}

/**
 * Exporta los cursos actuales (creados manualmente o editados en la web) a un archivo Excel estilizado.
 */
export async function exportCoursesToExcel(courses) {
  if (!window.XLSX || !Array.isArray(courses) || courses.length === 0) return;

  const wb = window.XLSX.utils.book_new();
  const tabColors = [];
  const qualRanges = [];

  courses.forEach((course) => {
    const isFinal = course.planillaTipo === 'FINAL';
    const isCualitativa = Boolean(course.esCualitativa || course.nivel === 'INICIAL');
    const cursoLabel = `${course.grado || ''} "${course.paralelo || 'A'}" (${course.nivel || 'PRIMARIA'})`.trim();
    const materias = course.areas || [];

    if (isFinal) {
      const row1 = ['N°', 'ESTUDIANTE', 'CI (OPCIONAL)', 'CURSO'];
      const row2 = ['', '', '', ''];
      const merges = [
        { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } },
        { s: { r: 0, c: 1 }, e: { r: 1, c: 1 } },
        { s: { r: 0, c: 2 }, e: { r: 1, c: 2 } },
        { s: { r: 0, c: 3 }, e: { r: 1, c: 3 } }
      ];

      if (isCualitativa) {
        row1.push('VALORACIÓN CUALITATIVA (200-300 CARACTERES POR TRIMESTRE)', '', '', '', '', '');
        row2.push('1ER. TRIMESTRE', 'CAR. T1', '2DO. TRIMESTRE', 'CAR. T2', '3ER. TRIMESTRE', 'CAR. T3');
        merges.push({ s: { r: 0, c: 4 }, e: { r: 0, c: 9 } });
      } else {
        materias.forEach((m, mIdx) => {
          const startCol = 4 + mIdx * 4;
          row1.push(m, '', '', '');
          row2.push('T1', 'T2', 'T3', 'NOTA FINAL');
          merges.push({ s: { r: 0, c: startCol }, e: { r: 0, c: startCol + 3 } });
        });
      }

      const rows = [row1, row2];
      course.estudiantes.forEach((est, sIdx) => {
        const sRow = [sIdx + 1, est.nombreCompleto, est.ci || '', cursoLabel];
        if (isCualitativa) {
          const n = est.notas[0] || {};
          const t1 = String(n.t1 ?? '').toUpperCase();
          const t2 = String(n.t2 ?? '').toUpperCase();
          const t3 = String(n.t3 ?? '').toUpperCase();
          sRow.push(t1, t1.length, t2, t2.length, t3, t3.length);
        } else {
          materias.forEach((_, mIdx) => {
            const n = est.notas[mIdx] || {};
            sRow.push(n.t1 ?? '', n.t2 ?? '', n.t3 ?? '', n.promedio ?? '');
          });
        }
        rows.push(sRow);
      });

      const ws = window.XLSX.utils.aoa_to_sheet(rows);
      ws['!merges'] = merges;

      for (let r = 0; r < rows.length; r++) {
        for (let col = 0; col < row1.length; col++) {
          const ref = window.XLSX.utils.encode_cell({ r, c: col });
          if (!ws[ref]) ws[ref] = { t: 's', v: '' };
          if (r === 0 || r === 1) {
            const colorIdx = col < 4 ? col : isCualitativa ? 4 : 4 + Math.floor((col - 4) / 4);
            ws[ref].s = {
              fill: { patternType: 'solid', fgColor: { rgb: HEADER_COLORS[colorIdx] || 'E2E8F0' } },
              font: { bold: true, sz: r === 0 ? 10 : 9, color: { rgb: '0F172A' } },
              alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
              border: THIN_BORDER
            };
          } else {
            const isQualCounter = isCualitativa && (col === 5 || col === 7 || col === 9);
            if (isQualCounter) {
              const textColLetter = col === 5 ? 'E' : col === 7 ? 'G' : 'I';
              ws[ref].f = `LEN(${textColLetter}${r + 1})`;
            }
            const isFinalCol = !isCualitativa && col >= 4 && (col - 4) % 4 === 3;
            ws[ref].s = {
              font: {
                sz: isCualitativa && !isQualCounter && col >= 4 ? 9 : 10,
                bold: isQualCounter || (isFinalCol && typeof ws[ref].v === 'number'),
                color: { rgb: '000000' }
              },
              alignment: {
                horizontal: col === 1 || (isCualitativa && !isQualCounter && col >= 4) ? 'left' : 'center',
                vertical: 'center',
                wrapText: Boolean(isCualitativa && !isQualCounter && col >= 4)
              },
              border: THIN_BORDER
            };
          }
        }
      }

      const gradeCols = isCualitativa
        ? [{ wch: 48 }, { wch: 9 }, { wch: 48 }, { wch: 9 }, { wch: 48 }, { wch: 9 }]
        : materias.flatMap(() => [{ wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 11 }]);
      ws['!cols'] = [{ wch: 5 }, { wch: 36 }, { wch: 14 }, { wch: 24 }, ...gradeCols];
      ws['!rows'] = [{ hpt: 32 }, { hpt: 22 }, ...course.estudiantes.map(() => ({ hpt: isCualitativa ? 74 : 22 }))];
      tabColors.push(getGradeTabColor(course.sheetName));
      qualRanges.push(isCualitativa ? { sqref: 'E3:E100 G3:G100 I3:I100', firstCell: 'E3' } : null);
      window.XLSX.utils.book_append_sheet(wb, ws, course.sheetName.slice(0, 31));
    } else {
      const headers = isCualitativa
        ? ['N°', 'ESTUDIANTE', 'CI (OPCIONAL)', 'CURSO', 'VALORACIÓN CUALITATIVA (200-300 CARACTERES)', 'CARACTERES']
        : ['N°', 'ESTUDIANTE', 'CI (OPCIONAL)', 'CURSO', ...materias];
      const rows = [headers];
      course.estudiantes.forEach((est, sIdx) => {
        if (isCualitativa) {
          const n = est.notas[0] || {};
          const text = String(n.t3 || n.t2 || n.t1 || '').toUpperCase();
          rows.push([sIdx + 1, est.nombreCompleto, est.ci || '', cursoLabel, text, text.length]);
        } else {
          const vals = materias.map((_, mIdx) => {
            const n = est.notas[mIdx] || {};
            return n.t3 !== '' && n.t3 !== undefined ? n.t3 : (n.t2 !== '' && n.t2 !== undefined ? n.t2 : (n.t1 ?? ''));
          });
          rows.push([sIdx + 1, est.nombreCompleto, est.ci || '', cursoLabel, ...vals]);
        }
      });

      const ws = window.XLSX.utils.aoa_to_sheet(rows);
      for (let r = 0; r < rows.length; r++) {
        for (let col = 0; col < headers.length; col++) {
          const ref = window.XLSX.utils.encode_cell({ r, c: col });
          if (!ws[ref]) continue;
          if (r === 0) {
            ws[ref].s = {
              fill: { patternType: 'solid', fgColor: { rgb: HEADER_COLORS[col] || 'E2E8F0' } },
              font: { bold: true, sz: 10, color: { rgb: '0F172A' } },
              alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
              border: THIN_BORDER
            };
          } else {
            if (isCualitativa && col === 5) ws[ref].f = `LEN(E${r + 1})`;
            ws[ref].s = {
              font: {
                sz: isCualitativa && col === 4 ? 9 : 10,
                bold: Boolean(isCualitativa && col === 5),
                color: { rgb: '000000' }
              },
              alignment: {
                horizontal: col === 1 || (isCualitativa && col === 4) ? 'left' : 'center',
                vertical: 'center',
                wrapText: Boolean(isCualitativa && col === 4)
              },
              border: THIN_BORDER
            };
          }
        }
      }

      ws['!cols'] = isCualitativa
        ? [{ wch: 5 }, { wch: 36 }, { wch: 14 }, { wch: 24 }, { wch: 68 }, { wch: 13 }]
        : [{ wch: 5 }, { wch: 36 }, { wch: 14 }, { wch: 24 }, ...materias.map(() => ({ wch: 18 }))];
      ws['!rows'] = [{ hpt: 36 }, ...course.estudiantes.map(() => ({ hpt: isCualitativa ? 62 : 22 }))];
      tabColors.push(getGradeTabColor(course.sheetName));
      qualRanges.push(isCualitativa ? { sqref: 'E2:E100', firstCell: 'E2' } : null);
      window.XLSX.utils.book_append_sheet(wb, ws, course.sheetName.slice(0, 31));
    }
  });

  await exportWorkbookWithTabColors(
    wb,
    `SynapSys_MinEdu_Notas_${new Date().toISOString().slice(0, 10)}.xlsx`,
    tabColors,
    qualRanges
  );
}

export async function exportWorkbookWithTabColors(wb, fileName, tabColors, qualRanges = []) {
  if (!window.JSZip) {
    window.XLSX.writeFile(wb, fileName);
    return;
  }

  const arrayBuffer = window.XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const zip = await window.JSZip.loadAsync(arrayBuffer);

  // Si hay rangos cualitativos (Inicial), registrar un estilo diferencial (<dxf>) con borde rojo en xl/styles.xml
  let redBorderDxfId = null;
  if (qualRanges.some(Boolean)) {
    const stylesFile = zip.file('xl/styles.xml');
    if (stylesFile) {
      let stylesXml = await stylesFile.async('string');
      const dxfXml =
        '<dxf><border>' +
        '<left style="medium"><color rgb="FFDC2626"/></left>' +
        '<right style="medium"><color rgb="FFDC2626"/></right>' +
        '<top style="medium"><color rgb="FFDC2626"/></top>' +
        '<bottom style="medium"><color rgb="FFDC2626"/></bottom>' +
        '</border></dxf>';

      const dxfsMatch = stylesXml.match(/<dxfs\s+count="(\d+)"(\s*\/>|>([\s\S]*?)<\/dxfs>)/);
      if (dxfsMatch) {
        const currentCount = Number(dxfsMatch[1]);
        redBorderDxfId = currentCount;
        const inner = dxfsMatch[3] || '';
        stylesXml = stylesXml.replace(
          dxfsMatch[0],
          `<dxfs count="${currentCount + 1}">${inner}${dxfXml}</dxfs>`
        );
      } else {
        redBorderDxfId = 0;
        const dxfsBlock = `<dxfs count="1">${dxfXml}</dxfs>`;
        if (stylesXml.includes('</cellXfs>')) {
          stylesXml = stylesXml.replace('</cellXfs>', `</cellXfs>${dxfsBlock}`);
        } else {
          stylesXml = stylesXml.replace('</styleSheet>', `${dxfsBlock}</styleSheet>`);
        }
      }
      zip.file('xl/styles.xml', stylesXml);
    }
  }

  for (let i = 0; i < tabColors.length; i++) {
    const sheetPath = `xl/worksheets/sheet${i + 1}.xml`;
    const file = zip.file(sheetPath);
    if (!file) continue;

    let xml = await file.async('string');
    const rgb = `FF${tabColors[i]}`;
    if (!xml.includes('<tabColor')) {
      if (xml.includes('<sheetPr>')) {
        xml = xml.replace('<sheetPr>', `<sheetPr><tabColor rgb="${rgb}"/>`);
      } else {
        xml = xml.replace(/(<worksheet[^>]*>)/, `$1<sheetPr><tabColor rgb="${rgb}"/></sheetPr>`);
      }
    }

    // Inyectar Formato Condicional (borde rojo si <200 o >300 car.) y Validación de Datos (200-300) para Inicial
    const qRange = qualRanges[i];
    if (qRange && redBorderDxfId !== null) {
      const cfBlock =
        `<conditionalFormatting sqref="${qRange.sqref}">` +
        `<cfRule type="expression" dxfId="${redBorderDxfId}" priority="1">` +
        `<formula>AND(LEN(${qRange.firstCell})&gt;0,OR(LEN(${qRange.firstCell})&lt;200,LEN(${qRange.firstCell})&gt;300,NOT(EXACT(${qRange.firstCell},UPPER(${qRange.firstCell})))))</formula>` +
        `</cfRule></conditionalFormatting>`;

      const dvBlock =
        `<dataValidations count="1">` +
        `<dataValidation type="textLength" operator="between" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorStyle="warning" ` +
        `promptTitle="Solo MAYÚSCULAS (200-300)" prompt="Escribe en MAYÚSCULAS entre 200 y 300 caracteres." ` +
        `errorTitle="Fuera de rango (200-300)" error="La valoración cualitativa debe estar en MAYÚSCULAS y tener entre 200 y 300 caracteres." ` +
        `sqref="${qRange.sqref}">` +
        `<formula1>200</formula1><formula2>300</formula2>` +
        `</dataValidation></dataValidations>`;

      if (xml.includes('</mergeCells>')) {
        xml = xml.replace('</mergeCells>', `</mergeCells>${cfBlock}${dvBlock}`);
      } else if (xml.includes('</sheetData>')) {
        xml = xml.replace('</sheetData>', `</sheetData>${cfBlock}${dvBlock}`);
      }
    }

    zip.file(sheetPath, xml);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildCursosPorGrados(gradosConfig) {
  const cursos = [];
  gradosConfig.forEach(({ tabPrefix, cursoPrefix }) => {
    ['A', 'B'].forEach((paralelo) => {
      cursos.push({
        tab: `${tabPrefix} ${paralelo}`,
        cursoLabel: `${cursoPrefix} "${paralelo}"`,
        estudiantes: SAMPLE_NAMES
      });
    });
  });
  return cursos;
}

const INICIAL_TEXTOS_DEMO = {
  t1: [
    'RECONOCE LAS EMOCIONES PROPIAS Y LA DE LOS DEMÁS EN DIFERENTES SITUACIONES O CONTEXTOS, SIN EMBARGO LA TOLERANCIA A LA FRUSTRACIÓN ESTÁ EN DESARROLLO, IDENTIFICA LAS PARTES DEL CUERPO HUMANO Y RELACIONA LAS FIGURAS GEOMÉTRICAS CON OBJETOS DEL ENTORNO.',
    'CUENTA, RECONOCE Y RELACIONA EL NÚMERO CON LA CANTIDAD DEL 1 AL 10, REALIZA TRAZOS CON FIRMEZA Y SEGURIDAD, ES AUTÓNOMA EN LAS ACTIVIDADES EN EL AULA, LOGRA IDENTIFICAR LOS SENTIDOS Y PARTES DEL CUERPO HUMANO CON BUENA DISPOSICIÓN.'
  ],
  t2: [
    'RECONOCE LAS VOCALES MEDIANTE LA IDENTIFICACIÓN DE SONIDOS DE FONEMAS Y GRÁFICOS, REALIZA CONTEO CON NÚMEROS DEL 1 AL 5 CON ELEMENTOS DEL ENTORNO, GENERA VÍNCULOS DE CUIDADO Y ARMONÍA CON LA MADRE TIERRA Y ORGANIZA SU ESPACIO ESCOLAR.',
    'CUENTA Y RELACIONA EL NÚMERO CON LA CANTIDAD DEL 1 AL 17, REALIZA TRAZOS CON FIRMEZA, ES AUTÓNOMA EN LAS ACTIVIDADES EN AULA, LOGRA IDENTIFICAR CONSONANTES EN PALABRAS CORTAS, RECONOCE LOS SÍMBOLOS PATRIOS DE BOLIVIA Y BUENOS HÁBITOS.'
  ],
  t3: [
    'EMITE SONIDOS INICIALES DE PALABRAS SENCILLAS Y CUENTA SÍLABAS CON PALMAS, APLICA NOCIONES DE ORDEN Y CORRESPONDENCIA DE CANTIDADES Y NÚMEROS EN SITUACIONES COTIDIANAS, CONOCE LA PLANTA Y SUS CUIDADOS E IDENTIFICA NORMAS DE CONVIVENCIA.',
    'RECONOCE Y RELACIONA EL NÚMERO CON LA CANTIDAD DEL 1 AL 30, COMPRENDE LAS ACCIONES DE CUIDADO Y PRESERVACIÓN DEL MEDIO AMBIENTE, LOGRA RESOLVER PROBLEMAS DE ADICIÓN Y SUSTRACCIÓN SENCILLOS Y REALIZA LA ESCRITURA DE SU NOMBRE SIN DIFICULTAD.'
  ]
};

const PLANTILLAS_OFICIALES = {
  INICIAL: {
    filePrefix: 'Inicial_Cualitativa',
    esCualitativa: true,
    materias: ['VALORACIÓN CUALITATIVA (200-300 CARACTERES)'],
    cursos: buildCursosPorGrados([
      { tabPrefix: '1ra Sec Inicial', cursoPrefix: '1RA SECCIÓN INICIAL' },
      { tabPrefix: '2da Sec Inicial', cursoPrefix: '2DA SECCIÓN INICIAL' }
    ])
  },
  PRIMARIA: {
    filePrefix: 'Primaria_1ro_a_6to',
    materias: [
      'COMUNICACIÓN Y LENGUAJES (CASTELLANA, ORIGINARIA Y LENGUA EXTRANJERA)',
      'CIENCIAS SOCIALES',
      'EDUCACIÓN FÍSICA Y DEPORTES',
      'EDUCACIÓN MUSICAL',
      'ARTES PLÁSTICAS Y VISUALES',
      'MATEMÁTICA',
      'TÉCNICA TECNOLÓGICA',
      'CIENCIAS NATURALES',
      'VALORES, ESPIRITUALIDAD Y RELIGIONES'
    ],
    cursos: buildCursosPorGrados([
      { tabPrefix: '1ro Primaria', cursoPrefix: '1RO DE PRIMARIA' },
      { tabPrefix: '2do Primaria', cursoPrefix: '2DO DE PRIMARIA' },
      { tabPrefix: '3ro Primaria', cursoPrefix: '3RO DE PRIMARIA' },
      { tabPrefix: '4to Primaria', cursoPrefix: '4TO DE PRIMARIA' },
      { tabPrefix: '5to Primaria', cursoPrefix: '5TO DE PRIMARIA' },
      { tabPrefix: '6to Primaria', cursoPrefix: '6TO DE PRIMARIA' }
    ])
  },
  SECUNDARIA_1_2: {
    filePrefix: 'Secundaria_1ro_y_2do',
    materias: [
      'COMUNICACIÓN Y LENGUAJES: LENGUA CASTELLANA Y ORIGINARIA',
      'LENGUA EXTRANJERA',
      'CIENCIAS SOCIALES',
      'EDUCACIÓN FÍSICA Y DEPORTES',
      'EDUCACIÓN MUSICAL',
      'ARTES PLÁSTICAS Y VISUALES',
      'MATEMÁTICA',
      'TÉCNICA TECNOLÓGICA GENERAL',
      'CIENCIAS NATURALES: BIOLOGÍA - GEOGRAFÍA',
      'COSMOVISIÓNES, FILOSOFÍA Y SICOLOGÍA',
      'VALORES, ESPIRITUALIDAD Y RELIGIONES'
    ],
    cursos: buildCursosPorGrados([
      { tabPrefix: '1ro Secundaria', cursoPrefix: '1RO DE SECUNDARIA' },
      { tabPrefix: '2do Secundaria', cursoPrefix: '2DO DE SECUNDARIA' }
    ])
  },
  SECUNDARIA_3_6: {
    filePrefix: 'Secundaria_3ro_a_6to',
    materias: [
      'COMUNICACIÓN Y LENGUAJES: LENGUA CASTELLANA Y ORIGINARIA',
      'LENGUA EXTRANJERA',
      'CIENCIAS SOCIALES',
      'EDUCACIÓN FÍSICA Y DEPORTES',
      'EDUCACIÓN MUSICAL',
      'ARTES PLÁSTICAS Y VISUALES',
      'MATEMÁTICA',
      'CIENCIAS NATURALES: BIOLOGÍA - GEOGRAFÍA',
      'CIENCIAS NATURALES: FÍSICA',
      'CIENCIAS NATURALES: QUÍMICA',
      'COSMOVISIÓNES, FILOSOFÍA Y SICOLOGÍA',
      'VALORES, ESPIRITUALIDAD Y RELIGIONES'
    ],
    cursos: buildCursosPorGrados([
      { tabPrefix: '3ro Secundaria', cursoPrefix: '3RO DE SECUNDARIA' },
      { tabPrefix: '4to Secundaria', cursoPrefix: '4TO DE SECUNDARIA' },
      { tabPrefix: '5to Secundaria', cursoPrefix: '5TO DE SECUNDARIA' },
      { tabPrefix: '6to Secundaria', cursoPrefix: '6TO DE SECUNDARIA' }
    ])
  }
};

const HEADER_COLORS = [
  'E2E8F0', // N°
  'DBEAFE', // Estudiante
  'EDE9FE', // Curso
  'DCFCE7', // Materia 0
  'FEF3C7', // Materia 1
  'FCE7F3', // Materia 2
  'CFFAFE', // Materia 3
  'FFEDD5', // Materia 4
  'E0E7FF', // Materia 5
  'FEE2E2', // Materia 6
  'ECFCCB', // Materia 7
  'CCFBF1', // Materia 8
  'FAE8FF', // Materia 9
  'FEF9C3', // Materia 10
  'E0F2FE', // Materia 11
  'F3E8FF'  // Materia 12
];

const THIN_BORDER = {
  top: { style: 'thin', color: { rgb: 'CBD5E1' } },
  bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
  left: { style: 'thin', color: { rgb: 'CBD5E1' } },
  right: { style: 'thin', color: { rgb: 'CBD5E1' } }
};

function inferCourseMetaFromSheetName(sheetName) {
  const upper = normalize(sheetName);
  let nivel = 'PRIMARIA';
  if (upper.includes('INI')) nivel = 'INICIAL';
  else if (upper.includes('SEC')) nivel = 'SECUNDARIA';
  else if (upper.includes('PRI')) nivel = 'PRIMARIA';

  let grado = 'PRIMERO';
  const gradoMap = [
    ['1', 'PRIMERO'],
    ['PRIMERO', 'PRIMERO'],
    ['1RO', 'PRIMERO'],
    ['1RA', 'PRIMERO'],
    ['2', 'SEGUNDO'],
    ['SEGUNDO', 'SEGUNDO'],
    ['2DO', 'SEGUNDO'],
    ['2DA', 'SEGUNDO'],
    ['3', 'TERCERO'],
    ['TERCERO', 'TERCERO'],
    ['3RO', 'TERCERO'],
    ['4', 'CUARTO'],
    ['CUARTO', 'CUARTO'],
    ['4TO', 'CUARTO'],
    ['5', 'QUINTO'],
    ['QUINTO', 'QUINTO'],
    ['5TO', 'QUINTO'],
    ['6', 'SEXTO'],
    ['SEXTO', 'SEXTO'],
    ['6TO', 'SEXTO']
  ];
  for (const [token, val] of gradoMap) {
    if (upper.includes(token)) {
      grado = val;
      break;
    }
  }

  let paralelo = 'A';
  const parMatch = upper.match(/\b([A-F])\b/);
  if (parMatch) paralelo = parMatch[1];

  return {
    nivel,
    grado,
    paralelo,
    turno: 'MAÑANA',
    gestion: String(new Date().getFullYear())
  };
}

function findHeaderRowIndex(rows) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const rowText = rows[i].map((c) => normalize(c)).join(' | ');
    if (
      rowText.includes('RUDE') ||
      rowText.includes('ESTUDIANTE') ||
      rowText.includes('APELLIDOS') ||
      rowText.includes('NOMBRES')
    ) {
      return i;
    }
  }
  return 0;
}

function toNumOrText(val) {
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  if (str === '') return '';
  const n = Number(str.replace(',', '.'));
  return Number.isNaN(n) ? str.toUpperCase() : Math.round(n);
}

function isSubheaderRow(row) {
  if (!Array.isArray(row)) return false;
  const tokens = row.map((c) => normalize(c)).filter(Boolean);
  return tokens.some(
    (t) =>
      t === 'T1' ||
      t === 'T2' ||
      t === 'T3' ||
      t === 'NOTA FINAL' ||
      t === '1T' ||
      t === '2T' ||
      t === '3T' ||
      t.includes('TRIMESTRE')
  );
}

function extractSheetAreasAndType(rows) {
  const headerIdx = findHeaderRowIndex(rows);
  const headers = (rows[headerIdx] || []).map((h) => String(h || '').trim());
  const normHeaders = headers.map((h) => normalize(h));

  const idxNum = normHeaders.findIndex((h) => h === 'N' || h === 'NO' || h === 'N°' || h === 'NRO');
  const idxRude = normHeaders.findIndex((h) => h.includes('RUDE') || h === 'CODIGO' || h === 'COD');
  const idxNombre = normHeaders.findIndex(
    (h) => h.includes('ESTUDIANTE') || h.includes('APELLIDOS') || h === 'NOMBRE' || h === 'NOMBRES'
  );
  const idxCurso = normHeaders.findIndex((h) => h === 'CURSO' || h.includes('CURSO'));
  const idxCi = normHeaders.findIndex(
    (h) => h === 'CI' || h.startsWith('CI ') || h.includes('CARNET') || h.includes('CEDULA')
  );
  const idxEstado = normHeaders.findIndex((h) => h.includes('ESTADO') || h.includes('MATRICULA'));

  if (idxNombre === -1) {
    return { valid: false, reason: 'Falta la columna "ESTUDIANTE".' };
  }

  const ignored = new Set([idxNum, idxRude, idxNombre, idxCurso, idxCi, idxEstado].filter((x) => x >= 0));
  normHeaders.forEach((h, i) => {
    if (h === 'CARACTERES' || h.startsWith('CAR.')) ignored.add(i);
  });

  const nextRow = rows[headerIdx + 1];
  const hasTwoRowHeaders = isSubheaderRow(nextRow);
  const dataStartIdx = hasTwoRowHeaders ? headerIdx + 2 : headerIdx + 1;

  if (rows.length <= dataStartIdx) {
    return { valid: false, reason: 'La hoja no contiene filas de estudiantes.' };
  }

  let planillaTipo = 'TRIMESTRAL';
  const areaNames = [];

  if (hasTwoRowHeaders) {
    planillaTipo = 'FINAL';
    let currentArea = '';
    const subHeaders = nextRow.map((s) => normalize(s));
    const maxCols = Math.max(headers.length, subHeaders.length);
    for (let col = 0; col < maxCols; col++) {
      if (ignored.has(col)) continue;
      if (headers[col]) currentArea = headers[col];
      const sub = subHeaders[col];
      if (!currentArea || !sub || sub.startsWith('CAR')) continue;
      if (!areaNames.includes(currentArea)) areaNames.push(currentArea);
    }
  } else {
    headers.forEach((h, i) => {
      if (ignored.has(i) || !h) return;
      const m = h.match(/^(.+?)\s*[\(\[-]\s*(T1|T2|T3|1T|2T|3T|PROM|PROMEDIO|FINAL)\s*[\)\]]?$/i);
      if (m) {
        planillaTipo = 'FINAL';
        const name = m[1].trim();
        if (!areaNames.includes(name)) areaNames.push(name);
      } else if (!areaNames.includes(h)) {
        areaNames.push(h);
      }
    });
  }

  const normAreas = areaNames.map((a) => normalize(a));
  const isOfficialInicial =
    normAreas.length === 1 && normAreas[0].includes('VALORACION CUALITATIVA');

  const officialSets = [
    PLANTILLAS_OFICIALES.PRIMARIA.materias,
    PLANTILLAS_OFICIALES.SECUNDARIA_1_2.materias,
    PLANTILLAS_OFICIALES.SECUNDARIA_3_6.materias
  ];

  const matchesOfficialSet = officialSets.some(
    (set) =>
      set.length === normAreas.length &&
      set.every((m, idx) => normalize(m) === normAreas[idx])
  );

  if (!isOfficialInicial && !matchesOfficialSet) {
    return {
      valid: false,
      reason: 'Las materias/columnas no coinciden con las plantillas oficiales de SynapSys_MinEdu (Inicial, Primaria, Secundaria 1ro-2do o Secundaria 3ro-6to).'
    };
  }

  return { valid: true, type: planillaTipo };
}

/**
 * Valida que el archivo Excel corresponda a una plantilla oficial de SynapSys_MinEdu
 * y detecta si es 'FINAL' o 'TRIMESTRAL'.
 */
export async function detectExcelPlanillaType(file) {
  if (!window.XLSX) {
    return { ok: false, error: 'La librería de Excel aún no se cargó.' };
  }
  const buffer = await file.arrayBuffer();
  const workbook = window.XLSX.read(buffer, { type: 'array' });

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    return { ok: false, error: 'El archivo Excel no contiene hojas válidas.' };
  }

  let detectedType = null;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = window.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!rows || rows.length < 2) continue;

    const check = extractSheetAreasAndType(rows);
    if (!check.valid) {
      return {
        ok: false,
        error: `Planilla no válida en la pestaña "${sheetName}": ${check.reason}\n\nPor favor utiliza una de las plantillas oficiales descargables.`
      };
    }

    if (!detectedType) detectedType = check.type;
  }

  if (!detectedType) {
    return {
      ok: false,
      error: 'El archivo Excel no contiene pestañas con el formato oficial de SynapSys_MinEdu.'
    };
  }

  return { ok: true, type: detectedType };
}

/**
 * Lee un archivo Excel y aplica el tipo de planilla seleccionado ('TRIMESTRAL' o 'FINAL'),
 * o lo detecta automáticamente si no se especifica.
 */
export async function parseExcelWorkbook(file, forcedType = null, options = {}) {
  if (!window.XLSX) {
    throw new Error('La librería SheetJS (XLSX) no se cargó correctamente.');
  }

  const buffer = await file.arrayBuffer();
  const workbook = window.XLSX.read(buffer, { type: 'array' });

  const courses = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = window.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (!rows || rows.length < 2) continue;

    const headerIdx = findHeaderRowIndex(rows);
    const headers = rows[headerIdx].map((h) => String(h || '').trim());
    const normHeaders = headers.map((h) => normalize(h));

    const nextRow = rows[headerIdx + 1];
    const hasTwoRowHeaders = isSubheaderRow(nextRow);
    const dataStartIdx = hasTwoRowHeaders ? headerIdx + 2 : headerIdx + 1;

    // Identificar columnas clave
    const idxNum = normHeaders.findIndex((h) => h === 'N' || h === 'NO' || h === 'N°' || h === 'NRO');
    const idxRude = normHeaders.findIndex((h) => h.includes('RUDE') || h === 'CODIGO' || h === 'COD');
    const idxNombre = normHeaders.findIndex(
      (h) =>
        h.includes('ESTUDIANTE') ||
        h.includes('APELLIDOS') ||
        h === 'NOMBRE' ||
        h === 'NOMBRES'
    );
    const idxCurso = normHeaders.findIndex((h) => h === 'CURSO' || h.includes('CURSO'));
    const idxCi = normHeaders.findIndex(
      (h) => h === 'CI' || h.startsWith('CI ') || h.includes('CARNET') || h.includes('CEDULA')
    );
    const idxEstado = normHeaders.findIndex((h) => h.includes('ESTADO') || h.includes('MATRICULA'));

    if (idxNombre === -1 && idxRude === -1) continue;

    const ignored = new Set([idxNum, idxRude, idxNombre, idxCurso, idxCi, idxEstado].filter((x) => x >= 0));
    normHeaders.forEach((h, i) => {
      if (h === 'CARACTERES' || h.startsWith('CAR.')) ignored.add(i);
    });
    const areasMap = new Map();
    let planillaTipo = 'TRIMESTRAL';

    if (hasTwoRowHeaders) {
      planillaTipo = 'FINAL';
      // Propagar encabezados de materias combinadas (ej. D1:G1) sobre las subcolumnas T1, T2, T3, NOTA FINAL
      let currentArea = '';
      const subHeaders = nextRow.map((s) => normalize(s));
      const maxCols = Math.max(headers.length, subHeaders.length);

      for (let col = 0; col < maxCols; col++) {
        if (ignored.has(col)) continue;
        if (headers[col]) currentArea = headers[col];
        const sub = subHeaders[col];
        if (!currentArea || !sub) continue;

        if (!areasMap.has(currentArea)) areasMap.set(currentArea, { area: currentArea });
        const entry = areasMap.get(currentArea);
        if (sub.startsWith('CAR')) continue;
        if (sub === 'T1' || sub === '1T' || sub.includes('1ER')) entry.t1Idx = col;
        else if (sub === 'T2' || sub === '2T' || sub.includes('2DO')) entry.t2Idx = col;
        else if (sub === 'T3' || sub === '3T' || sub.includes('3ER')) entry.t3Idx = col;
        else if (sub.includes('FINAL') || sub.includes('PROM')) entry.promIdx = col;
      }
    } else {
      const gradeCols = [];
      headers.forEach((h, i) => {
        if (!ignored.has(i) && h !== '') {
          gradeCols.push({ index: i, label: h });
        }
      });

      gradeCols.forEach((col) => {
        const m = col.label.match(/^(.+?)\s*[\(\[-]\s*(T1|T2|T3|1T|2T|3T|PROM|PROMEDIO|FINAL)\s*[\)\]]?$/i);
        if (m) {
          planillaTipo = 'FINAL';
          const areaName = m[1].trim();
          const tag = m[2].toUpperCase();
          if (!areasMap.has(areaName)) areasMap.set(areaName, { area: areaName });
          const entry = areasMap.get(areaName);
          if (tag === 'T1' || tag === '1T') entry.t1Idx = col.index;
          else if (tag === 'T2' || tag === '2T') entry.t2Idx = col.index;
          else if (tag === 'T3' || tag === '3T') entry.t3Idx = col.index;
          else entry.promIdx = col.index;
        } else {
          areasMap.set(col.label, { area: col.label, singleIdx: col.index });
        }
      });
    }

    const areas = Array.from(areasMap.values());
    const estudiantes = [];

    for (let r = dataStartIdx; r < rows.length; r++) {
      const row = rows[r];
      const nombre = idxNombre >= 0 ? String(row[idxNombre] || '').trim() : '';
      const rude = idxRude >= 0 ? String(row[idxRude] || '').trim() : '';
      if (!nombre && !rude) continue;

      const ci = idxCi >= 0 ? String(row[idxCi] || '').trim().toUpperCase() : '';
      const estado = idxEstado >= 0 ? String(row[idxEstado] || 'EFECTIVO').trim() : 'EFECTIVO';

      const notas = areas.map((a) => {
        if (a.singleIdx !== undefined) {
          const val = toNumOrText(row[a.singleIdx]);
          const singleTrim = options.trimester || 't3';
          return {
            area: a.area,
            t1: singleTrim === 't1' ? val : '',
            t2: singleTrim === 't2' ? val : '',
            t3: singleTrim === 't3' ? val : '',
            promedio: typeof val === 'number' ? val : ''
          };
        }
        const t1 = a.t1Idx !== undefined ? toNumOrText(row[a.t1Idx]) : '';
        const t2 = a.t2Idx !== undefined ? toNumOrText(row[a.t2Idx]) : '';
        const t3 = a.t3Idx !== undefined ? toNumOrText(row[a.t3Idx]) : '';
        let prom = a.promIdx !== undefined ? toNumOrText(row[a.promIdx]) : '';
        if (prom === '') {
          const nums = [t1, t2, t3].filter((x) => typeof x === 'number');
          if (nums.length > 0) {
            prom = Math.round(nums.reduce((acc, v) => acc + v, 0) / nums.length);
          }
        }
        return { area: a.area, t1, t2, t3, promedio: prom };
      });

      estudiantes.push({
        codigoRude: rude || `SIN-RUDE-${r}`,
        ci,
        nombreCompleto: nombre || 'Sin Nombre',
        estadoMatricula: estado || 'EFECTIVO',
        notas,
        sigedStatus: null
      });
    }

    const meta = inferCourseMetaFromSheetName(sheetName);
    const esCualitativa =
      meta.nivel === 'INICIAL' ||
      areas.some((a) => normalize(a.area).includes('CUALITATIVA'));

    courses.push({
      id: `curso-${Date.now()}-${courses.length}`,
      sheetName,
      planillaTipo: forcedType || planillaTipo,
      esCualitativa,
      ...meta,
      areas: areas.map((a) => a.area),
      estudiantes
    });
  }

  return courses;
}

/**
 * Plantilla 1: TRIMESTRAL según el nivel oficial seleccionado
 */
export async function downloadTrimesterTemplate(levelKey = 'SECUNDARIA_3_6') {
  if (!window.XLSX) return;
  const cfg = PLANTILLAS_OFICIALES[levelKey] || PLANTILLAS_OFICIALES.SECUNDARIA_3_6;
  const materias = cfg.materias;
  const wb = window.XLSX.utils.book_new();
  const headers = cfg.esCualitativa
    ? ['N°', 'ESTUDIANTE', 'CI (OPCIONAL)', 'CURSO', 'VALORACIÓN CUALITATIVA (200-300 CARACTERES)', 'CARACTERES']
    : ['N°', 'ESTUDIANTE', 'CI (OPCIONAL)', 'CURSO', ...materias];
  const tabColors = [];
  const qualRanges = [];

  cfg.cursos.forEach((c, cIdx) => {
    const rows = [headers];
    c.estudiantes.forEach((nombre, sIdx) => {
      if (cfg.esCualitativa) {
        const texto = INICIAL_TEXTOS_DEMO.t3[(cIdx + sIdx) % INICIAL_TEXTOS_DEMO.t3.length];
        rows.push([sIdx + 1, nombre, '', c.cursoLabel, texto, texto.length]);
      } else {
        const base = 75 + ((cIdx * 3 + sIdx * 4) % 20);
        const notas = materias.map((_, mIdx) => Math.min(100, base + ((mIdx * 3) % 15)));
        rows.push([sIdx + 1, nombre, '', c.cursoLabel, ...notas]);
      }
    });

    const ws = window.XLSX.utils.aoa_to_sheet(rows);
    for (let r = 0; r < rows.length; r++) {
      for (let col = 0; col < headers.length; col++) {
        const ref = window.XLSX.utils.encode_cell({ r, c: col });
        if (!ws[ref]) continue;
        if (r === 0) {
          ws[ref].s = {
            fill: { patternType: 'solid', fgColor: { rgb: HEADER_COLORS[col] || 'E2E8F0' } },
            font: { bold: true, sz: 10, color: { rgb: '0F172A' } },
            alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
            border: THIN_BORDER
          };
        } else {
          if (cfg.esCualitativa && col === 5) {
            ws[ref].f = `LEN(E${r + 1})`;
          }
          ws[ref].s = {
            font: {
              sz: cfg.esCualitativa && col === 4 ? 9 : 10,
              bold: Boolean(cfg.esCualitativa && col === 5),
              color: { rgb: '000000' }
            },
            alignment: {
              horizontal: col === 1 || (cfg.esCualitativa && col === 4) ? 'left' : 'center',
              vertical: 'center',
              wrapText: Boolean(cfg.esCualitativa && col === 4)
            },
            border: THIN_BORDER
          };
        }
      }
    }

    ws['!cols'] = cfg.esCualitativa
      ? [{ wch: 5 }, { wch: 36 }, { wch: 14 }, { wch: 24 }, { wch: 68 }, { wch: 13 }]
      : [{ wch: 5 }, { wch: 36 }, { wch: 14 }, { wch: 24 }, ...materias.map(() => ({ wch: 18 }))];
    ws['!rows'] = [
      { hpt: 36 },
      ...c.estudiantes.map(() => ({ hpt: cfg.esCualitativa ? 62 : 22 }))
    ];
    tabColors.push(getGradeTabColor(c.tab));
    qualRanges.push(cfg.esCualitativa ? { sqref: 'E2:E100', firstCell: 'E2' } : null);
    window.XLSX.utils.book_append_sheet(wb, ws, c.tab);
  });

  await exportWorkbookWithTabColors(wb, `Plantilla_Trimestral_${cfg.filePrefix}.xlsx`, tabColors, qualRanges);
}

/**
 * Plantilla 2: FINAL (T1, T2, T3 y NOTA FINAL por cada materia oficial)
 */
export async function downloadFinalTemplate(levelKey = 'SECUNDARIA_3_6') {
  if (!window.XLSX) return;
  const cfg = PLANTILLAS_OFICIALES[levelKey] || PLANTILLAS_OFICIALES.SECUNDARIA_3_6;
  const materias = cfg.materias;
  const wb = window.XLSX.utils.book_new();
  const tabColors = [];
  const qualRanges = [];

  cfg.cursos.forEach((c, cIdx) => {
    const row1 = ['N°', 'ESTUDIANTE', 'CI (OPCIONAL)', 'CURSO'];
    const row2 = ['', '', '', ''];
    const merges = [
      { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } },
      { s: { r: 0, c: 1 }, e: { r: 1, c: 1 } },
      { s: { r: 0, c: 2 }, e: { r: 1, c: 2 } },
      { s: { r: 0, c: 3 }, e: { r: 1, c: 3 } }
    ];

    if (cfg.esCualitativa) {
      row1.push('VALORACIÓN CUALITATIVA (200-300 CARACTERES POR TRIMESTRE)', '', '', '', '', '');
      row2.push('1ER. TRIMESTRE', 'CAR. T1', '2DO. TRIMESTRE', 'CAR. T2', '3ER. TRIMESTRE', 'CAR. T3');
      merges.push({ s: { r: 0, c: 4 }, e: { r: 0, c: 9 } });
    } else {
      materias.forEach((materia, mIdx) => {
        const startCol = 4 + mIdx * 4;
        row1.push(materia, '', '', '');
        row2.push('T1', 'T2', 'T3', 'NOTA FINAL');
        merges.push({ s: { r: 0, c: startCol }, e: { r: 0, c: startCol + 3 } });
      });
    }

    const rows = [row1, row2];
    c.estudiantes.forEach((nombre, sIdx) => {
      const studentRow = [sIdx + 1, nombre, '', c.cursoLabel];
      if (cfg.esCualitativa) {
        const idx = (cIdx + sIdx) % INICIAL_TEXTOS_DEMO.t1.length;
        const t1 = INICIAL_TEXTOS_DEMO.t1[idx];
        const t2 = INICIAL_TEXTOS_DEMO.t2[idx];
        const t3 = INICIAL_TEXTOS_DEMO.t3[idx];
        studentRow.push(t1, t1.length, t2, t2.length, t3, t3.length);
      } else {
        materias.forEach((_, mIdx) => {
          const t1 = 72 + ((cIdx * 5 + sIdx * 7 + mIdx * 3) % 24);
          const t2 = 70 + ((cIdx * 3 + sIdx * 5 + mIdx * 4) % 26);
          const t3 = 52 + ((cIdx * 7 + sIdx * 9 + mIdx * 6) % 45);
          const notaFinal = Math.round((t1 + t2 + t3) / 3);
          studentRow.push(t1, t2, t3, notaFinal);
        });
      }
      rows.push(studentRow);
    });

    const ws = window.XLSX.utils.aoa_to_sheet(rows);
    ws['!merges'] = merges;

    const totalCols = row1.length;
    for (let r = 0; r < rows.length; r++) {
      for (let col = 0; col < totalCols; col++) {
        const ref = window.XLSX.utils.encode_cell({ r, c: col });
        if (!ws[ref]) ws[ref] = { t: 's', v: '' };

        if (r === 0 || r === 1) {
          const colorIdx = col < 4 ? col : cfg.esCualitativa ? 4 : 4 + Math.floor((col - 4) / 4);
          ws[ref].s = {
            fill: { patternType: 'solid', fgColor: { rgb: HEADER_COLORS[colorIdx] || 'E2E8F0' } },
            font: { bold: true, sz: r === 0 ? 10 : 9, color: { rgb: '0F172A' } },
            alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
            border: THIN_BORDER
          };
        } else {
          const isQualCounter = cfg.esCualitativa && (col === 5 || col === 7 || col === 9);
          if (isQualCounter) {
            const textColLetter = col === 5 ? 'E' : col === 7 ? 'G' : 'I';
            ws[ref].f = `LEN(${textColLetter}${r + 1})`;
          }
          const val = ws[ref].v;
          const isGrade = !cfg.esCualitativa && col >= 4 && typeof val === 'number';
          const isFinalCol = !cfg.esCualitativa && col >= 4 && (col - 4) % 4 === 3;
          ws[ref].s = {
            font: {
              sz: cfg.esCualitativa && !isQualCounter && col >= 4 ? 9 : 10,
              bold: isQualCounter || (isGrade && isFinalCol),
              color: { rgb: '000000' }
            },
            alignment: {
              horizontal: col === 1 || (cfg.esCualitativa && !isQualCounter && col >= 4) ? 'left' : 'center',
              vertical: 'center',
              wrapText: Boolean(cfg.esCualitativa && !isQualCounter && col >= 4)
            },
            border: THIN_BORDER
          };
        }
      }
    }

    const gradeCols = [];
    if (cfg.esCualitativa) {
      gradeCols.push({ wch: 48 }, { wch: 9 }, { wch: 48 }, { wch: 9 }, { wch: 48 }, { wch: 9 });
    } else {
      for (let i = 0; i < materias.length; i++) {
        gradeCols.push({ wch: 6 }, { wch: 6 }, { wch: 6 }, { wch: 11 });
      }
    }
    ws['!cols'] = [{ wch: 5 }, { wch: 36 }, { wch: 14 }, { wch: 24 }, ...gradeCols];
    ws['!rows'] = [
      { hpt: 32 },
      { hpt: 22 },
      ...c.estudiantes.map(() => ({ hpt: cfg.esCualitativa ? 74 : 22 }))
    ];

    tabColors.push(getGradeTabColor(c.tab));
    qualRanges.push(cfg.esCualitativa ? { sqref: 'E3:E100 G3:G100 I3:I100', firstCell: 'E3' } : null);
    window.XLSX.utils.book_append_sheet(wb, ws, c.tab);
  });

  await exportWorkbookWithTabColors(wb, `Plantilla_Final_${cfg.filePrefix}.xlsx`, tabColors, qualRanges);
}
