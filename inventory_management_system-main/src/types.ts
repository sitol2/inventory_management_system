export interface SubItem {
    id: number;
    item_id: number;
    size: string;
    assigned_to: string;
    property_number: string;
    archived: number; // 0 = active, 1 = archived
    borrower?: string;
    date_borrowed?: string;
    date_returned?: string;
    status?: string; // Available, Borrowed, Missing, Returned
    item_name?: string; // For flattened lists
    category?: string; // For flattened lists
    date_acquired?: string;
    amount?: number;
}

export interface InventoryItem {
    id: number;
    name: string;
    category?: string;
    quantity: number; // derived from sub-item count via API
    qty_available: number;
    qty_borrowed: number;
    qty_missing: number;
    qty_maintenance: number;
}

export interface ActivityRecord {
    id: number;
    sub_item_id: number;
    item_name: string;
    action: string;
    borrower: string;
    assigned_to: string;
    date_borrowed: string;
    date_returned: string;
    amount: number;
    quantity: number;
    remarks: string;
    details: string;
    timestamp: string;
}
