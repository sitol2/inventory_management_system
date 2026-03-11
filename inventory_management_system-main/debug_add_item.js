// import fetch from 'node-fetch'; // Built-in in Node 24

const API_URL = 'http://localhost:3001/api';

async function testAddItem() {
    console.log('--- Testing Add Item ---');
    try {
        // 1. Add Item
        const newItem = {
            name: `Debug Item ${Date.now()}`,
            category: 'Debug',
            date_acquired: '2024-01-01',
            property_number: 'DBG-001',
            amount: 100,
            status: 'Available',
            assigned_to: 'Tester',
            size: 'Large'
        };

        console.log('Sending payload:', newItem);
        const addRes = await fetch(`${API_URL}/items`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newItem)
        });
        const addData = await addRes.json();
        console.log('Add Response:', addData);

        if (!addData.success) {
            console.error('Failed to add item');
            return;
        }

        // 2. Fetch Items (to check quantities)
        console.log('\n--- Fetching Items ---');
        const listRes = await fetch(`${API_URL}/items`);
        const listData = await listRes.json();

        const addedItem = listData.find(i => i.id === addData.id);
        console.log('Fetched Item Record:', addedItem);

        if (addedItem) {
            console.log(`Quantity: ${addedItem.quantity}`);
            console.log(`Qty Available: ${addedItem.qty_available}`);
            if (addedItem.qty_available > 0) {
                console.log('✅ PASS: Item should be visible in Available tab.');
            } else {
                console.log('❌ FAIL: Item has 0 available quantity.');
            }
        } else {
            console.log('❌ FAIL: Added item not found in list.');
        }

        // 3. Fetch Sub Items (Available view) -- "All Items" tab uses /api/sub-items/all
        console.log('\n--- Fetching Sub Items (status=Available) ---');
        // Note: The frontend code for 'Available' tab uses /api/items (checked above)
        // The 'All Items' tab uses /api/sub-items/all

        const subRes = await fetch(`${API_URL}/sub-items/all?status=Available`);
        const subData = await subRes.json();
        const addedSub = subData.find(s => s.id === addData.subId);
        console.log('Fetched Sub-Item Record:', addedSub);

    } catch (err) {
        console.error('Error:', err);
    }
}

testAddItem();
