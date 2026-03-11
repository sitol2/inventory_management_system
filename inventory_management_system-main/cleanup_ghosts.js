import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = path.join(__dirname, 'server', 'inventory.db');
const db = new Database(dbPath);

// Check stats
const items = db.prepare('SELECT * FROM items').all();
const subItems = db.prepare('SELECT * FROM sub_items').all();

console.log(`Total Items (Types): ${items.length}`);
console.log(`Total Sub Items (Units): ${subItems.length}`);

console.log('\n--- Items with 0 Quantity (implied) ---');
// We need to check which items have no sub_items
const itemsWithStock = new Set(subItems.map(s => s.item_id));
const emptyItems = items.filter(i => !itemsWithStock.has(i.id));

console.log(`Found ${emptyItems.length} empty items:`);
emptyItems.forEach(i => console.log(`- [${i.id}] ${i.name} (Category: ${i.category})`));

if (emptyItems.length > 0) {
    console.log('\n--- Deleting Empty Items ---');
    const deleteStmt = db.prepare('DELETE FROM items WHERE id = ?');
    const deleteTransaction = db.transaction((items) => {
        for (const item of items) deleteStmt.run(item.id);
    });
    deleteTransaction(emptyItems);
    console.log(`Deleted ${emptyItems.length} items.`);
}
