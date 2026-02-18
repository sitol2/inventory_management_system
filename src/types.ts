export interface SubItem {
    id: number;
    item_id: number;
    size: string;
    assigned_to: string;
    property_number: string;
    archived: number; // 0 = active, 1 = archived (SQLite boolean)
}

export interface InventoryItem {
    id: number;
    name: string;
    quantity: number; // derived from sub-item count via API
}
