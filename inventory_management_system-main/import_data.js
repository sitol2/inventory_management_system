import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.resolve('server/inventory.db');
const db = new Database(dbPath);

const filePath = path.resolve('SCFS-ES-w-Ass-Pers-Oct-22-2025 (1).xlsx');

console.log('Opening database at:', dbPath);
console.log('Reading spreadsheet:', filePath);

function formatDate(dateVal) {
    if (!dateVal) return '';
    if (dateVal instanceof Date) {
        return dateVal.toISOString().split('T')[0];
    }
    // Handle Excel serial date (approx)
    if (typeof dateVal === 'number' && dateVal > 20000) {
        const date = new Date(Math.round((dateVal - 25569) * 86400 * 1000));
        return date.toISOString().split('T')[0];
    }
    return String(dateVal).trim();
}

function cleanName(rawName) {
    if (!rawName) return 'Unknown Item';
    let name = String(rawName).trim();
    // Remove leading numbers (e.g., "1 Fire Code" -> "Fire Code")
    name = name.replace(/^\d+[\.\s]*/, '');
    return name.trim() || 'Unknown Item';
}

try {
    const workbook = XLSX.readFile(filePath, { cellDates: true });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    // Row 19 is header, Data starts at row 20
    const rawData = XLSX.utils.sheet_to_json(sheet, { header: 1, range: 19 });

    console.log(`Found ${rawData.length} rows of data.`);

    // 0. WIPE DATABASE
    console.log('Wiping existing database...');
    db.prepare('DELETE FROM sub_items').run();
    db.prepare('DELETE FROM items').run();
    db.prepare('DELETE FROM sqlite_sequence').run(); // Reset IDs
    console.log('Database wiped.');

    const insertItemStmt = db.prepare('INSERT INTO items (name, category) VALUES (?, ?)');
    const insertSubStmt = db.prepare(`
        INSERT INTO sub_items (
            item_id, date_acquired, property_number, 
            amount, status, assigned_to, 
            archived, size, borrower
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // Memoize created items to avoid duplicates
    const itemMap = new Map(); // normalized_name -> id

    let newItemsCount = 0;
    let newSubsCount = 0;

    const runImport = db.transaction(() => {
        rawData.forEach((row) => {
            if (!row || row.length === 0) return;

            // 1: DATE ACQUIRED
            // 2: PROPERTY NUMBER
            // 3: DESCRIPTION (Item Name)
            // 4: AMOUNT
            // 5: REMARKS (Status)
            // 6: ASSIGNED PERSONNEL

            const dateAcquired = formatDate(row[1]);
            const propertyNumber = row[2] ? String(row[2]).trim() : '';
            const rawDescription = row[3];
            const amount = row[4] ? parseFloat(row[4]) : 0;
            const remarks = row[5] ? String(row[5]).toUpperCase().trim() : '';
            const assignedPeople = row[6] ? String(row[6]).trim() : '';

            if (!rawDescription) return;

            const itemName = cleanName(rawDescription);

            // Determine Status
            let status = 'Available';
            let archived = 0;

            if (remarks.includes('MISSING') || assignedPeople.toUpperCase().includes('MISSING')) {
                status = 'Missing';
            } else if (remarks.includes('UNSERVICEABLE') || assignedPeople.toUpperCase().includes('UNSERVICEABLE')) {
                // Map Unserviceable to Maintenance for now so it's visible but distinct
                status = 'Maintenance';
            } else if (remarks.includes('BORROWED')) { // Just in case
                status = 'Borrowed';
            }

            // Resolve Item ID
            let itemId;
            const normName = itemName.toLowerCase();
            if (itemMap.has(normName)) {
                itemId = itemMap.get(normName);
            } else {
                const info = insertItemStmt.run(itemName, 'General');
                itemId = info.lastInsertRowid;
                itemMap.set(normName, itemId);
                newItemsCount++;
            }

            insertSubStmt.run(
                itemId,
                dateAcquired,
                propertyNumber,
                amount,
                status,
                assignedPeople, // Assigned To
                archived,
                '', // Size
                ''  // Borrower (separate field, mostly for "Borrowed" status person)
            );
            newSubsCount++;
        });
    });

    runImport();
    console.log(`Import completed successfully.`);
    console.log(`Created ${newItemsCount} Item types.`);
    console.log(`Inserted ${newSubsCount} Units.`);

} catch (error) {
    console.error('Import failed:', error);
}
