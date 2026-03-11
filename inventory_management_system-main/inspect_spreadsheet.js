import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
import path from 'path';

const filePath = path.resolve('SCFS-ES-w-Ass-Pers-Oct-22-2025 (1).xlsx');

try {
    const workbook = XLSX.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = XLSX.utils.sheet_to_json(sheet, { header: 1 }); // Read as array of arrays

    console.log('Sheet Name:', sheetName);
    console.log('Rows 18-40:');
    console.log(JSON.stringify(data.slice(18, 40), null, 2));
} catch (error) {
    console.error('Error reading file:', error);
}
