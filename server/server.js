import express from 'express';
import cors from 'cors';
import initSqlJs from 'sql.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { itemNames } from './seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3001;
const DB_PATH = path.join(__dirname, 'inventory.db');

app.use(cors());
app.use(express.json());

let db;

// Save database to disk
function saveDb() {
    const data = db.export();
    fs.writeFileSync(DB_PATH, Buffer.from(data));
}

async function start() {
    const SQL = await initSqlJs();

    // Load existing DB or create new
    if (fs.existsSync(DB_PATH)) {
        const fileBuffer = fs.readFileSync(DB_PATH);
        db = new SQL.Database(fileBuffer);
        console.log('Loaded existing database.');
    } else {
        db = new SQL.Database();
        console.log('Created new database.');
    }

    // Create tables
    db.run(`
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    )
  `);
    db.run(`
    CREATE TABLE IF NOT EXISTS sub_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      size TEXT DEFAULT '',
      assigned_to TEXT DEFAULT '',
      property_number TEXT DEFAULT '',
      archived INTEGER DEFAULT 0,
      FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
    )
  `);

    // Migration: add archived column if missing (for existing DBs)
    try {
        db.run('ALTER TABLE sub_items ADD COLUMN archived INTEGER DEFAULT 0');
        saveDb();
        console.log('Migrated: added archived column.');
    } catch (e) {
        // Column already exists, ignore
    }

    // Seed if empty
    const result = db.exec('SELECT COUNT(*) as count FROM items');
    const count = result[0].values[0][0];
    if (count === 0) {
        console.log(`Seeding ${itemNames.length} items...`);
        const stmt = db.prepare('INSERT INTO items (name) VALUES (?)');
        for (const name of itemNames) {
            stmt.run([name]);
        }
        stmt.free();
        saveDb();
        console.log('Seeding complete.');
    }

    // ========================
    //  ITEMS API
    // ========================

    app.get('/api/items', (req, res) => {
        const rows = db.exec(`
      SELECT i.id, i.name, COUNT(s.id) as quantity
      FROM items i
      LEFT JOIN sub_items s ON s.item_id = i.id AND s.archived = 0
      GROUP BY i.id
      ORDER BY i.id
    `);
        if (rows.length === 0) return res.json([]);
        const items = rows[0].values.map(r => ({ id: r[0], name: r[1], quantity: r[2] }));
        res.json(items);
    });

    app.post('/api/items', (req, res) => {
        const { name } = req.body;
        if (!name || !name.trim()) return res.status(400).json({ error: 'Name is required' });
        try {
            db.run('INSERT INTO items (name) VALUES (?)', [name.trim()]);
            const result = db.exec('SELECT last_insert_rowid()');
            const id = result[0].values[0][0];
            saveDb();
            res.json({ id, name: name.trim(), quantity: 0 });
        } catch (err) {
            if (err.message.includes('UNIQUE')) {
                return res.status(409).json({ error: 'Item already exists' });
            }
            res.status(500).json({ error: err.message });
        }
    });

    app.put('/api/items/:id', (req, res) => {
        const { name } = req.body;
        if (!name || !name.trim()) return res.status(400).json({ error: 'Name is required' });
        db.run('UPDATE items SET name = ? WHERE id = ?', [name.trim(), Number(req.params.id)]);
        const changes = db.getRowsModified();
        if (changes === 0) return res.status(404).json({ error: 'Item not found' });
        saveDb();
        res.json({ id: Number(req.params.id), name: name.trim() });
    });

    app.delete('/api/items/:id', (req, res) => {
        db.run('DELETE FROM sub_items WHERE item_id = ?', [Number(req.params.id)]);
        db.run('DELETE FROM items WHERE id = ?', [Number(req.params.id)]);
        const changes = db.getRowsModified();
        if (changes === 0) return res.status(404).json({ error: 'Item not found' });
        saveDb();
        res.json({ success: true });
    });

    // ========================
    //  SUB-ITEMS API
    // ========================

    app.get('/api/items/:id/sub-items', (req, res) => {
        const rows = db.exec('SELECT id, item_id, size, assigned_to, property_number, archived FROM sub_items WHERE item_id = ? ORDER BY archived ASC, id ASC', [Number(req.params.id)]);
        if (rows.length === 0) return res.json([]);
        const subs = rows[0].values.map(r => ({
            id: r[0], item_id: r[1], size: r[2], assigned_to: r[3], property_number: r[4], archived: r[5],
        }));
        res.json(subs);
    });

    app.post('/api/items/:id/sub-items', (req, res) => {
        const { size, assigned_to, property_number } = req.body;
        const itemId = Number(req.params.id);
        const check = db.exec('SELECT id FROM items WHERE id = ?', [itemId]);
        if (check.length === 0 || check[0].values.length === 0) {
            return res.status(404).json({ error: 'Item not found' });
        }
        db.run(
            'INSERT INTO sub_items (item_id, size, assigned_to, property_number, archived) VALUES (?, ?, ?, ?, 0)',
            [itemId, size || '', assigned_to || '', property_number || '']
        );
        const result = db.exec('SELECT last_insert_rowid()');
        const id = result[0].values[0][0];
        saveDb();
        res.json({ id, item_id: itemId, size: size || '', assigned_to: assigned_to || '', property_number: property_number || '', archived: 0 });
    });

    app.put('/api/sub-items/:id', (req, res) => {
        const { size, assigned_to, property_number } = req.body;
        db.run(
            'UPDATE sub_items SET size = ?, assigned_to = ?, property_number = ? WHERE id = ?',
            [size || '', assigned_to || '', property_number || '', Number(req.params.id)]
        );
        const changes = db.getRowsModified();
        if (changes === 0) return res.status(404).json({ error: 'Sub-item not found' });
        saveDb();
        res.json({ id: Number(req.params.id), size, assigned_to, property_number });
    });

    app.delete('/api/sub-items/:id', (req, res) => {
        db.run('DELETE FROM sub_items WHERE id = ?', [Number(req.params.id)]);
        const changes = db.getRowsModified();
        if (changes === 0) return res.status(404).json({ error: 'Sub-item not found' });
        saveDb();
        res.json({ success: true });
    });

    // PATCH /api/sub-items/:id/archive — toggle archive
    app.patch('/api/sub-items/:id/archive', (req, res) => {
        const { archived } = req.body; // 1 = archive, 0 = unarchive
        db.run('UPDATE sub_items SET archived = ? WHERE id = ?', [archived ? 1 : 0, Number(req.params.id)]);
        const changes = db.getRowsModified();
        if (changes === 0) return res.status(404).json({ error: 'Sub-item not found' });
        saveDb();
        res.json({ id: Number(req.params.id), archived: archived ? 1 : 0 });
    });

    // Start
    app.listen(PORT, () => {
        console.log(`🔥 BFP Inventory API running on http://localhost:${PORT}`);
    });
}

start().catch(err => {
    console.error('Failed to start server:', err);
    process.exit(1);
});
