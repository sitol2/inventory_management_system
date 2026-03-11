import express from 'express';
import cors from 'cors';
import Database from 'better-sqlite3';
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
// Serve static files from the React frontend app
app.use(express.static(path.join(__dirname, '../dist')));

// Initialize database
const db = new Database(DB_PATH, { verbose: console.log });
// Enable foreign keys
db.pragma('foreign_keys = ON');

async function start() {
    // Create tables
    db.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      category TEXT DEFAULT "General"
    );
    CREATE TABLE IF NOT EXISTS sub_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      size TEXT DEFAULT '',
      assigned_to TEXT DEFAULT '',
      property_number TEXT DEFAULT '',
      archived INTEGER DEFAULT 0,
      borrower TEXT DEFAULT '',
      date_borrowed TEXT DEFAULT '',
      date_returned TEXT DEFAULT '',
      status TEXT DEFAULT 'Available',
      date_acquired TEXT DEFAULT '',
      amount REAL DEFAULT 0,
      FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS activity_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sub_item_id INTEGER,
      item_name TEXT DEFAULT '',
      action TEXT DEFAULT '',
      borrower TEXT DEFAULT '',
      assigned_to TEXT DEFAULT '',
      date_borrowed TEXT DEFAULT '',
      date_returned TEXT DEFAULT '',
      amount REAL DEFAULT 0,
      quantity INTEGER DEFAULT 1,
      remarks TEXT DEFAULT '',
      details TEXT DEFAULT '',
      timestamp TEXT DEFAULT (datetime('now', 'localtime'))
    );
  `);

    // Migration: add archived column if missing (for existing DBs)
    try {
        db.prepare('ALTER TABLE sub_items ADD COLUMN archived INTEGER DEFAULT 0').run();
        console.log('Migrated: added archived column.');
    } catch (e) {
        if (!e.message.includes('duplicate column')) console.error('Migration error (archived):', e.message);
    }

    // Migration: add category to items
    try {
        db.prepare('ALTER TABLE items ADD COLUMN category TEXT DEFAULT "General"').run();
        console.log('Migrated: added category column to items.');
    } catch (e) {
        if (!e.message.includes('duplicate column')) console.error('Migration error (category):', e.message);
    }

    // Migration: add tracking fields to sub_items
    const subItemCols = [
        'borrower TEXT DEFAULT ""',
        'date_borrowed TEXT DEFAULT ""',
        'date_returned TEXT DEFAULT ""',
        'status TEXT DEFAULT "Available"',
        'date_acquired TEXT DEFAULT ""',
        'amount REAL DEFAULT 0'
    ];

    for (const colDef of subItemCols) {
        try {
            const colName = colDef.split(' ')[0];
            db.prepare(`ALTER TABLE sub_items ADD COLUMN ${colDef}`).run();
            console.log(`Migrated: added ${colName} column to sub_items.`);
        } catch (e) {
            if (!e.message.includes('duplicate column')) console.error(`Migration error (${colDef.split(' ')[0]}):`, e.message);
        }
    }

    // Migration: add new columns to activity_log for detailed records
    const activityLogCols = [
        'date_borrowed TEXT DEFAULT ""',
        'date_returned TEXT DEFAULT ""',
        'amount REAL DEFAULT 0',
        'quantity INTEGER DEFAULT 1',
        'remarks TEXT DEFAULT ""'
    ];

    for (const colDef of activityLogCols) {
        try {
            const colName = colDef.split(' ')[0];
            db.prepare(`ALTER TABLE activity_log ADD COLUMN ${colDef}`).run();
            console.log(`Migrated: added ${colName} column to activity_log.`);
        } catch (e) {
            if (!e.message.includes('duplicate column')) console.error(`Migration error (activity_log.${colDef.split(' ')[0]}):`, e.message);
        }
    }

    // Seed if empty
    // Seed if empty - DISABLED
    /*
    const count = db.prepare('SELECT COUNT(*) as count FROM items').get().count;
    if (count === 0) {
        console.log(`Seeding ${itemNames.length} items...`);
        const insert = db.prepare('INSERT INTO items (name) VALUES (?)');
        const insertMany = db.transaction((names) => {
            for (const name of names) insert.run(name);
        });
        insertMany(itemNames);
        console.log('Seeding complete.');
    }
    */

    // ========================
    //  ITEMS API
    // ========================

    app.get('/api/items', (req, res) => {
        try {
            const items = db.prepare(`
                SELECT 
                    i.id, 
                    i.name, 
                    i.category, 
                    COUNT(s.id) as quantity,
                    SUM(CASE WHEN s.status = 'Available' THEN 1 ELSE 0 END) as qty_available,
                    SUM(CASE WHEN s.status = 'Borrowed' THEN 1 ELSE 0 END) as qty_borrowed,
                    SUM(CASE WHEN s.status = 'Missing' THEN 1 ELSE 0 END) as qty_missing,
                    SUM(CASE WHEN s.status = 'Maintenance' THEN 1 ELSE 0 END) as qty_maintenance
                FROM items i
                LEFT JOIN sub_items s ON s.item_id = i.id AND s.archived = 0
                GROUP BY i.id
                ORDER BY i.id
            `).all();

            // SQLite SUM returns null if no rows, map to 0
            const sanitized = items.map(item => ({
                ...item,
                qty_available: item.qty_available || 0,
                qty_borrowed: item.qty_borrowed || 0,
                qty_missing: item.qty_missing || 0,
                qty_maintenance: item.qty_maintenance || 0,
            }));

            res.json(sanitized);
        } catch (err) {
            console.error(err);
            res.status(500).json({ error: err.message });
        }
    });

    app.post('/api/items', (req, res) => {
        const {
            name,
            category,
            date_acquired,
            property_number,
            amount,
            status,
            assigned_to,
            size
        } = req.body;

        if (!name || !name.trim()) return res.status(400).json({ error: 'Name is required' });

        const cleanName = name.trim();
        const cleanCategory = category || 'General';

        try {
            const result = db.transaction(() => {
                // 1. Check or create Item
                let itemId;
                const existing = db.prepare('SELECT id FROM items WHERE name = ?').get(cleanName);

                if (existing) {
                    itemId = existing.id;
                } else {
                    const info = db.prepare('INSERT INTO items (name, category) VALUES (?, ?)').run(cleanName, cleanCategory);
                    itemId = info.lastInsertRowid;
                }

                // 2. Create Sub-Items/Units (Batch)
                const quantity = Math.max(1, parseInt(req.body.quantity) || 1);

                const insertSub = db.prepare(`
                    INSERT INTO sub_items (
                        item_id, date_acquired, property_number, 
                        amount, status, assigned_to, 
                        size, archived, borrower, date_borrowed, date_returned
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, '', '', '')
                `);

                for (let i = 0; i < quantity; i++) {
                    insertSub.run(
                        itemId,
                        date_acquired || '',
                        property_number || '', // Ideally should be unique but creating identical batch as requested
                        amount || 0,
                        status || 'Available',
                        assigned_to || '',
                        size || ''
                    );
                }

                return { id: itemId, name: cleanName, category: cleanCategory, quantity_added: quantity };
            })();

            res.json({
                name: cleanName,
                category: cleanCategory,
                success: true
            });
        } catch (err) {
            console.error(err);
            res.status(500).json({ error: err.message });
        }
    });

    app.put('/api/items/:id', (req, res) => {
        const { name, category, quantity } = req.body; // quantity is target quantity
        const itemId = Number(req.params.id);

        if (!name || !name.trim()) return res.status(400).json({ error: 'Name is required' });

        try {
            const result = db.transaction(() => {
                // 1. Update Base Item Name/Category
                const info = db.prepare('UPDATE items SET name = ?, category = ? WHERE id = ?').run(name.trim(), category || 'General', itemId);
                if (info.changes === 0) throw new Error('Item not found');

                // 2. Handle Quantity Adjustment
                if (quantity !== undefined) {
                    const targetQty = Math.max(0, parseInt(quantity));

                    // Get current count
                    const currentCount = db.prepare('SELECT COUNT(*) as count FROM sub_items WHERE item_id = ? AND archived = 0').get(itemId).count;

                    if (targetQty > currentCount) {
                        // INCREASE: Add new items
                        const toAdd = targetQty - currentCount;
                        const insertSub = db.prepare(`
                            INSERT INTO sub_items (
                                item_id, date_acquired, property_number, 
                                amount, status, assigned_to, 
                                size, archived, borrower, date_borrowed, date_returned
                            ) VALUES (?, '', '', 0, 'Available', '', '', 0, '', '', '')
                        `);

                        for (let i = 0; i < toAdd; i++) {
                            insertSub.run(itemId);
                        }
                    } else if (targetQty < currentCount) {
                        // DECREASE: Remove AVAILABLE items only
                        const toRemove = currentCount - targetQty;

                        // Check if we have enough available items to remove
                        const availableSubs = db.prepare('SELECT id FROM sub_items WHERE item_id = ? AND status = \'Available\' AND archived = 0 ORDER BY id DESC LIMIT ?').all(itemId, toRemove);

                        if (availableSubs.length < toRemove) {
                            throw new Error(`Cannot reduce quantity to ${targetQty}. Only ${availableSubs.length} available items can be removed. Others are in use.`);
                        }

                        const deleteSub = db.prepare('DELETE FROM sub_items WHERE id = ?');
                        for (const sub of availableSubs) {
                            deleteSub.run(sub.id);
                        }
                    }
                }

                return { id: itemId, name: name.trim(), category: category || 'General', quantity_target: quantity };
            })();

            res.json(result);
        } catch (err) {
            if (err.message === 'Item not found') return res.status(404).json({ error: 'Item not found' });
            res.status(500).json({ error: err.message });
        }
    });

    app.delete('/api/items/:id', (req, res) => {
        try {
            // Cascade delete handles sub_items, but explicit delete is safe too if FK enforced
            // But better-sqlite3 with foreign keys ON handles cascade automatically if defined in schema.
            // Schema has ON DELETE CASCADE.
            const info = db.prepare('DELETE FROM items WHERE id = ?').run(Number(req.params.id));
            if (info.changes === 0) return res.status(404).json({ error: 'Item not found' });
            res.json({ success: true });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // ========================
    //  SUB-ITEMS API
    // ========================

    // Get ALL sub-items (flattened list), optionally filtered by status
    app.get('/api/sub-items/all', (req, res) => {
        const { status } = req.query;
        try {
            let query = `
                SELECT s.*, i.name as item_name, i.category
                FROM sub_items s
                JOIN items i ON s.item_id = i.id
                WHERE s.archived = 0
            `;

            const params = [];
            if (status) {
                query += ` AND s.status = ?`;
                params.push(status);
            }

            query += ` ORDER BY s.id DESC`; // Newest first

            const subs = db.prepare(query).all(...params);
            res.json(subs);
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.get('/api/items/:id/sub-items', (req, res) => {
        try {
            const subs = db.prepare('SELECT id, item_id, size, assigned_to, property_number, archived, borrower, date_borrowed, date_returned, status, date_acquired, amount FROM sub_items WHERE item_id = ? ORDER BY archived ASC, id ASC')
                .all(Number(req.params.id));
            res.json(subs);
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.post('/api/items/:id/sub-items', (req, res) => {
        const { size, assigned_to, property_number, borrower, date_borrowed, date_returned, status, date_acquired, amount } = req.body;
        const itemId = Number(req.params.id);
        try {
            const item = db.prepare('SELECT id FROM items WHERE id = ?').get(itemId);
            if (!item) return res.status(404).json({ error: 'Item not found' });

            const info = db.prepare(
                'INSERT INTO sub_items (item_id, size, assigned_to, property_number, archived, borrower, date_borrowed, date_returned, status, date_acquired, amount) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)'
            ).run(
                itemId,
                size || '',
                assigned_to || '',
                property_number || '',
                borrower || '',
                date_borrowed || '',
                date_returned || '',
                status || 'Available',
                date_acquired || '',
                amount || 0
            );

            res.json({
                id: info.lastInsertRowid,
                item_id: itemId,
                size: size || '',
                assigned_to: assigned_to || '',
                property_number: property_number || '',
                archived: 0,
                borrower: borrower || '',
                date_borrowed: date_borrowed || '',
                date_returned: date_returned || '',
                status: status || 'Available',
                date_acquired: date_acquired || '',
                amount: amount || 0
            });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.put('/api/sub-items/:id', (req, res) => {
        const { size, assigned_to, property_number, borrower, date_borrowed, date_returned, status, date_acquired, amount, remarks } = req.body;
        try {
            // Read old record before updating for activity logging
            const oldSub = db.prepare('SELECT s.*, i.name as item_name FROM sub_items s JOIN items i ON s.item_id = i.id WHERE s.id = ?').get(Number(req.params.id));

            const info = db.prepare(
                'UPDATE sub_items SET size = ?, assigned_to = ?, property_number = ?, borrower = ?, date_borrowed = ?, date_returned = ?, status = ?, date_acquired = ?, amount = ? WHERE id = ?'
            ).run(
                size || '',
                assigned_to || '',
                property_number || '',
                borrower || '',
                date_borrowed || '',
                date_returned || '',
                status || 'Available',
                date_acquired || '',
                amount || 0,
                Number(req.params.id)
            );

            if (info.changes === 0) return res.status(404).json({ error: 'Sub-item not found' });

            // Auto-log activity if status changed
            if (oldSub && oldSub.status !== (status || 'Available')) {
                const newStatus = status || 'Available';
                let action = '';
                let details = '';
                const logBorrower = borrower || oldSub.borrower || '';
                const logAssigned = assigned_to || oldSub.assigned_to || '';
                const logDateBorrowed = date_borrowed || oldSub.date_borrowed || '';
                const logDateReturned = date_returned || oldSub.date_returned || '';
                const logAmount = amount || oldSub.amount || 0;
                // Use descriptive remarks instead of raw status
                let logRemarks = newStatus;
                if (newStatus === 'Available' && oldSub.status === 'Borrowed') {
                    logRemarks = 'returned';
                } else if (newStatus === 'Borrowed') {
                    logRemarks = 'borrowed';
                } else if (newStatus === 'Missing') {
                    logRemarks = 'missing';
                }

                // Each sub-item is 1 unit
                const logQuantity = 1;

                if (newStatus === 'Borrowed') {
                    action = 'Borrowed';
                    details = `${oldSub.item_name} borrowed by ${logBorrower || 'N/A'}${logDateBorrowed ? ` on ${logDateBorrowed}` : ''}`;
                } else if (newStatus === 'Available' && oldSub.status === 'Borrowed') {
                    action = 'Returned';
                    details = `${oldSub.item_name} returned by ${oldSub.borrower || logBorrower || 'N/A'}${logDateReturned ? ` on ${logDateReturned}` : ''}`;
                } else if (newStatus === 'Missing') {
                    action = 'Missing';
                    details = `${oldSub.item_name} reported as missing`;
                } else {
                    action = 'Status Changed';
                    details = `${oldSub.item_name} status changed from ${oldSub.status} to ${newStatus}`;
                }

                db.prepare(
                    'INSERT INTO activity_log (sub_item_id, item_name, action, borrower, assigned_to, date_borrowed, date_returned, amount, quantity, remarks, details) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                ).run(
                    Number(req.params.id),
                    oldSub.item_name || '',
                    action,
                    logBorrower,
                    logAssigned,
                    logDateBorrowed,
                    logDateReturned,
                    logAmount,
                    logQuantity,
                    logRemarks,
                    details
                );

                // After logging a Returned action, clear borrower/date_borrowed on the sub_item
                if (action === 'Returned') {
                    db.prepare('UPDATE sub_items SET borrower = \'\', date_borrowed = \'\' WHERE id = ?').run(Number(req.params.id));
                }
            }

            res.json({
                id: Number(req.params.id),
                size,
                assigned_to,
                property_number,
                borrower,
                date_borrowed,
                date_returned,
                status,
                date_acquired,
                amount
            });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.delete('/api/sub-items/:id', (req, res) => {
        try {
            const info = db.prepare('DELETE FROM sub_items WHERE id = ?').run(Number(req.params.id));
            if (info.changes === 0) return res.status(404).json({ error: 'Sub-item not found' });
            res.json({ success: true });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // PATCH /api/sub-items/:id/archive — toggle archive
    app.patch('/api/sub-items/:id/archive', (req, res) => {
        const { archived } = req.body; // 1 = archive, 0 = unarchive
        try {
            const info = db.prepare('UPDATE sub_items SET archived = ? WHERE id = ?').run(archived ? 1 : 0, Number(req.params.id));
            if (info.changes === 0) return res.status(404).json({ error: 'Sub-item not found' });
            res.json({ id: Number(req.params.id), archived: archived ? 1 : 0 });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // ========================
    //  ACTIVITY LOG API
    // ========================

    // GET /api/activity-log — retrieve all activity records
    app.get('/api/activity-log', (req, res) => {
        const { search } = req.query;
        try {
            let query = 'SELECT * FROM activity_log';
            const params = [];
            if (search && search.trim()) {
                query += ` WHERE item_name LIKE ? OR action LIKE ? OR borrower LIKE ? OR assigned_to LIKE ? OR details LIKE ?`;
                const term = `%${search.trim()}%`;
                params.push(term, term, term, term, term);
            }
            query += ' ORDER BY id DESC LIMIT 200';
            const logs = db.prepare(query).all(...params);
            res.json(logs);
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // POST /api/activity-log — manually add a log entry
    app.post('/api/activity-log', (req, res) => {
        const { sub_item_id, item_name, action, borrower, assigned_to, date_borrowed, date_returned, amount, quantity, remarks, details } = req.body;
        try {
            const info = db.prepare(
                'INSERT INTO activity_log (sub_item_id, item_name, action, borrower, assigned_to, date_borrowed, date_returned, amount, quantity, remarks, details) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).run(
                sub_item_id || null,
                item_name || '',
                action || '',
                borrower || '',
                assigned_to || '',
                date_borrowed || '',
                date_returned || '',
                amount || 0,
                quantity || 1,
                remarks || '',
                details || ''
            );
            res.json({ id: info.lastInsertRowid, success: true });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Debugging logs
    console.log('Serving static files from:', path.join(__dirname, '../dist'));

    // Explicit route for root to verify
    app.get('/', (req, res) => {
        console.log('GET / request received');
        const indexPath = path.join(__dirname, '../dist/index.html');
        if (fs.existsSync(indexPath)) {
            res.sendFile(indexPath);
        } else {
            console.error('index.html not found at:', indexPath);
            res.status(404).send('Application build not found. Please run npm run build.');
        }
    });

    // All other requests not handled before will return our React app
    app.use((req, res, next) => {
        // Skip API routes that fell through (should have been handled or 404'd by API logic if strictly defined, 
        // but here our API routes are defined above. If none matched, it's a 404 for API or a frontend route).
        if (req.method === 'GET' && !req.path.startsWith('/api')) {
            console.log('Serving SPA for:', req.path);
            res.sendFile(path.join(__dirname, '../dist/index.html'));
        } else {
            next();
        }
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
