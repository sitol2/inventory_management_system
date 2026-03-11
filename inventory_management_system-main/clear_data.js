import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.resolve('server/inventory.db');
const db = new Database(dbPath);

console.log('Opening database at:', dbPath);

try {
    console.log('Clearing all data...');
    db.prepare('DELETE FROM sub_items').run();
    db.prepare('DELETE FROM items').run();
    db.prepare('DELETE FROM sqlite_sequence').run(); // Reset auto-increment IDs
    console.log('Database successfully cleared.');
} catch (err) {
    console.error('Error clearing database:', err);
}
