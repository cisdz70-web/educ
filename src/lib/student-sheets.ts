import * as XLSX from 'xlsx';
import type { StudentItem } from '../types.ts';

export interface ParsedStudentImportRow {
  fullName: string;
  studentCode: string;
  guardianName: string;
  guardianPhone: string;
}

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function sanitizeSafeFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '_');
  return cleaned || 'students';
}

function sanitizeSpreadsheetFormulaCell(value: string): string {
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export async function parseStudentSpreadsheet(file: File): Promise<{
  rows: ParsedStudentImportRow[];
  detectedFormat: string;
}> {
  const lowerName = file.name.toLowerCase();
  const isCsv = lowerName.endsWith('.csv') || file.type.includes('csv');

  let workbook: XLSX.WorkBook;
  if (isCsv) {
    const rawText = (await file.text()).replace(/^\uFEFF/, '');
    workbook = XLSX.read(rawText, { type: 'string', raw: true });
  } else {
    const buffer = await file.arrayBuffer();
    workbook = XLSX.read(buffer, { type: 'array' });
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('الملف لا يحتوي على أي ورقة بيانات صالحة.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (matrix.length === 0) {
    throw new Error('الملف فارغ ولا يحتوي على بيانات تلاميذ.');
  }

  // Search top 5 rows for recognizable header row
  let headerRowIndex = -1;
  let fullNameCol = -1;
  let lastNameCol = -1;
  let firstNameCol = -1;
  let codeCol = -1;
  let guardianCol = -1;
  let phoneCol = -1;

  const scanLimit = Math.min(5, matrix.length);
  for (let r = 0; r < scanLimit; r++) {
    const row = Array.isArray(matrix[r]) ? matrix[r] : [];
    let matchedCols = 0;
    let rFull = -1;
    let rLast = -1;
    let rFirst = -1;
    let rCode = -1;
    let rGuardian = -1;
    let rPhone = -1;

    row.forEach((cell, idx) => {
      const h = normalizeHeader(cell);
      if (!h) return;

      if (
        rFull === -1 &&
        (h.includes('الاسم الكامل') ||
          h.includes('الاسم واللقب') ||
          h.includes('اللقب والاسم') ||
          h.includes('اسم التلميذ') ||
          h === 'التلميذ' ||
          h === 'fullname' ||
          h === 'full name' ||
          h === 'student name' ||
          h === 'nom et prenom' ||
          h === 'nom & prenom' ||
          h === 'name')
      ) {
        rFull = idx;
        matchedCols += 1;
      } else if (
        rLast === -1 &&
        (h === 'اللقب' || h === 'لقب' || h === 'nom' || h === 'last name')
      ) {
        rLast = idx;
        matchedCols += 1;
      } else if (
        rFirst === -1 &&
        (h === 'الاسم' ||
          h === 'اسم' ||
          h === 'prenom' ||
          h === 'prénom' ||
          h === 'first name')
      ) {
        rFirst = idx;
        matchedCols += 1;
      } else if (
        rCode === -1 &&
        (h.includes('الرمز') ||
          h.includes('رمز') ||
          h.includes('رقم التعريف') ||
          h.includes('التعريف') ||
          h === 'matricule' ||
          h === 'code' ||
          h === 'id')
      ) {
        rCode = idx;
        matchedCols += 1;
      } else if (
        rGuardian === -1 &&
        (h.includes('الولي') ||
          h.includes('ولي الامر') ||
          h.includes('tuteur') ||
          h.includes('parent') ||
          h.includes('guardian'))
      ) {
        rGuardian = idx;
        matchedCols += 1;
      } else if (
        rPhone === -1 &&
        (h.includes('الهاتف') ||
          h.includes('هاتف') ||
          h.includes('الجوال') ||
          h.includes('tel') ||
          h.includes('phone') ||
          h.includes('mobile'))
      ) {
        rPhone = idx;
        matchedCols += 1;
      }
    });

    if (rFull !== -1 || rFirst !== -1 || rLast !== -1 || matchedCols >= 2) {
      headerRowIndex = r;
      fullNameCol = rFull;
      lastNameCol = rLast;
      firstNameCol = rFirst;
      codeCol = rCode;
      guardianCol = rGuardian;
      phoneCol = rPhone;
      break;
    }
  }

  const startIndex = headerRowIndex >= 0 ? headerRowIndex + 1 : 0;
  const parsed: ParsedStudentImportRow[] = [];

  for (let i = startIndex; i < matrix.length; i++) {
    const row = Array.isArray(matrix[i]) ? matrix[i] : [];
    const nonEmpty = row.some((c) => cellToString(c).length > 0);
    if (!nonEmpty) continue;

    let fullName = '';
    let studentCode = '';
    let guardianName = '';
    let guardianPhone = '';

    if (headerRowIndex >= 0) {
      if (fullNameCol >= 0) {
        fullName = cellToString(row[fullNameCol]);
      } else if (lastNameCol >= 0 || firstNameCol >= 0) {
        const last = lastNameCol >= 0 ? cellToString(row[lastNameCol]) : '';
        const first = firstNameCol >= 0 ? cellToString(row[firstNameCol]) : '';
        fullName = [last, first].filter(Boolean).join(' ').trim();
      }
      studentCode = codeCol >= 0 ? cellToString(row[codeCol]) : '';
      guardianName = guardianCol >= 0 ? cellToString(row[guardianCol]) : '';
      guardianPhone = phoneCol >= 0 ? cellToString(row[phoneCol]) : '';
    } else {
      // Headerless sheet: detect whether col 0 is numeric/code + col 1 is name
      const c0 = cellToString(row[0]);
      const c1 = cellToString(row[1]);
      const c2 = cellToString(row[2]);
      const c3 = cellToString(row[3]);
      const c0LooksLikeCode =
        c0.length > 0 &&
        c1.length > 1 &&
        (/^[A-Za-z0-9_-]{2,20}$/.test(c0) || /^\d+$/.test(c0));

      if (c0LooksLikeCode) {
        studentCode = c0;
        fullName = c1;
        guardianName = c2;
        guardianPhone = c3;
      } else {
        fullName = c0;
        studentCode = c1;
        guardianName = c2;
        guardianPhone = c3;
      }
    }

    if (fullName.length < 2) continue;

    parsed.push({
      fullName: fullName.slice(0, 120),
      studentCode: studentCode.slice(0, 40),
      guardianName: guardianName.slice(0, 120),
      guardianPhone: guardianPhone.slice(0, 40),
    });

    if (parsed.length >= 500) break;
  }

  if (parsed.length === 0) {
    throw new Error(
      'لم يتم العثور على أسماء تلاميذ صالحة داخل الملف. تأكد من وجود عمود «الاسم الكامل» أو وضع الأسماء في العمود الأول.'
    );
  }

  return {
    rows: parsed,
    detectedFormat: isCsv ? 'CSV' : 'Excel',
  };
}

export function exportStudentsToCsv(students: StudentItem[], className: string) {
  const headers = [
    'الرمز',
    'الاسم الكامل',
    'اسم ولي الأمر',
    'هاتف الولي',
    'الغيابات',
    'التأخرات',
    'المبررة',
  ];

  const escapeCell = (val: unknown) => {
    const safe = sanitizeSpreadsheetFormulaCell(String(val ?? ''));
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const rows = students.map((st) =>
    [
      st.studentCode,
      st.fullName,
      st.guardianName,
      st.guardianPhone,
      st.stats.absent,
      st.stats.late,
      st.stats.excused,
    ]
      .map(escapeCell)
      .join(',')
  );

  const csvContent =
    '\uFEFF' + [headers.map(escapeCell).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeSafeFileName(className)}-students.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportStudentsToExcel(
  students: StudentItem[],
  className: string
) {
  const aoa: Array<Array<string | number>> = [
    [
      'الرمز',
      'الاسم الكامل',
      'اسم ولي الأمر',
      'هاتف الولي',
      'الغيابات',
      'التأخرات',
      'المبررة',
    ],
    ...students.map((st) => [
      sanitizeSpreadsheetFormulaCell(st.studentCode),
      sanitizeSpreadsheetFormulaCell(st.fullName),
      sanitizeSpreadsheetFormulaCell(st.guardianName),
      sanitizeSpreadsheetFormulaCell(st.guardianPhone),
      st.stats.absent,
      st.stats.late,
      st.stats.excused,
    ]),
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  worksheet['!cols'] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 24 },
    { wch: 18 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'التلاميذ');
  XLSX.writeFile(workbook, `${sanitizeSafeFileName(className)}-students.xlsx`);
}

export function downloadStudentTemplateExcel() {
  const aoa = [
    ['الرمز', 'الاسم الكامل', 'اسم ولي الأمر', 'هاتف الولي'],
    ['1AM-01', 'ياسين بن علي', 'سمير بن علي', '0551248810'],
    ['1AM-02', 'مريم بوزيد', 'عبد الكريم بوزيد', '0662411932'],
  ];
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  worksheet['!cols'] = [
    { wch: 14 },
    { wch: 26 },
    { wch: 24 },
    { wch: 18 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'نموذج_التلاميذ');
  XLSX.writeFile(workbook, 'نموذج-قائمة-التلاميذ.xlsx');
}
