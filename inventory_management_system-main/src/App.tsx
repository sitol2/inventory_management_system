import { useState, useMemo, useEffect, useCallback } from 'react'
import type { InventoryItem, SubItem, ActivityRecord } from './types'

const ITEMS_PER_PAGE = 20;

const API = '/api';

function App() {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);

  // Add/Edit base item modal
  const [showItemModal, setShowItemModal] = useState(false);
  const [itemModalMode, setItemModalMode] = useState<'add' | 'edit'>('add');
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [formItemName, setFormItemName] = useState('');
  const [formCategory, setFormCategory] = useState('');

  // Detail panel (sub-items)
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [subItems, setSubItems] = useState<SubItem[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);

  // Add/Edit sub-item modal
  const [showSubModal, setShowSubModal] = useState(false);
  const [subModalMode, setSubModalMode] = useState<'add' | 'edit'>('add');
  const [editingSubId, setEditingSubId] = useState<number | null>(null);
  const [formSize, setFormSize] = useState('');
  const [formAssigned, setFormAssigned] = useState('');
  const [formProperty, setFormProperty] = useState('');
  // New sub-item fields
  const [formBorrower, setFormBorrower] = useState('');
  const [formDateBorrowed, setFormDateBorrowed] = useState('');
  const [formDateReturned, setFormDateReturned] = useState('');
  const [formStatus, setFormStatus] = useState('Available');
  const [formDateAcquired, setFormDateAcquired] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formQuantity, setFormQuantity] = useState(1);
  const [formRemarks, setFormRemarks] = useState('');

  // Delete confirm
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  // Tab state
  const [activeTab, setActiveTab] = useState<'all' | 'available' | 'borrowed' | 'missing'>('all');
  const [globalSubs, setGlobalSubs] = useState<SubItem[]>([]);
  const [loadingGlobal, setLoadingGlobal] = useState(false);

  // Archive filter
  const [showArchived, setShowArchived] = useState(false);

  // Activity records
  const [activityLogs, setActivityLogs] = useState<ActivityRecord[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [showRecordsPage, setShowRecordsPage] = useState(false);

  // --- Fetch items ---
  const fetchItems = useCallback(async () => {
    try {
      const res = await fetch(`${API}/items`);
      const data = await res.json();
      setItems(data);
    } catch (err) {
      console.error('Failed to fetch items:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  // --- Fetch global sub-items (for All/Borrowed/Missing tabs) ---
  const fetchGlobalSubItems = useCallback(async () => {
    if (activeTab === 'available') return;

    setLoadingGlobal(true);
    try {
      let status = '';
      if (activeTab === 'borrowed') status = 'Borrowed';
      if (activeTab === 'missing') status = 'Missing';
      // if activeTab === 'all', status is empty strings, returns all.

      const res = await fetch(`${API}/sub-items/all?status=${status}`);
      const data = await res.json();
      setGlobalSubs(data);
    } catch (err) {
      console.error('Failed to fetch global sub-items:', err);
    } finally {
      setLoadingGlobal(false);
    }
  }, [activeTab]);

  useEffect(() => {
    fetchGlobalSubItems();
  }, [fetchGlobalSubItems]);

  // --- Fetch activity logs ---
  const fetchActivityLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const params = logSearch.trim() ? `?search=${encodeURIComponent(logSearch.trim())}` : '';
      const res = await fetch(`${API}/activity-log${params}`);
      const data = await res.json();
      setActivityLogs(data);
    } catch (err) {
      console.error('Failed to fetch activity logs:', err);
    } finally {
      setLoadingLogs(false);
    }
  }, [logSearch]);

  useEffect(() => {
    fetchActivityLogs();
  }, [fetchActivityLogs]);

  // --- Fetch sub-items when detail panel opens ---
  const fetchSubItems = useCallback(async (itemId: number) => {
    setLoadingSubs(true);
    try {
      const res = await fetch(`${API}/items/${itemId}/sub-items`);
      const data = await res.json();
      setSubItems(data);
    } catch (err) {
      console.error('Failed to fetch sub-items:', err);
    } finally {
      setLoadingSubs(false);
    }
  }, []);

  useEffect(() => {
    if (selectedItemId) fetchSubItems(selectedItemId);
    else setSubItems([]);
  }, [selectedItemId, fetchSubItems]);

  // Filter & paginate (ITEMS)
  const filtered = useMemo(() => {
    const lower = search.toLowerCase();
    let result = items.filter(item =>
      item.name.toLowerCase().includes(lower) ||
      (item.category && item.category.toLowerCase().includes(lower))
    );

    if (activeTab === 'available') {
      result = result.filter(i => i.qty_available > 0);
    }

    return result;
  }, [items, search, activeTab]);

  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
  const paginatedItems = filtered.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  // Filter & paginate (GLOBAL SUB-ITEMS)
  const filteredGlobalSubs = useMemo(() => {
    const lower = search.toLowerCase();
    return globalSubs.filter(s => {
      // 1. Filter by search
      const matchesSearch = (s.item_name && s.item_name.toLowerCase().includes(lower)) ||
        (s.borrower && s.borrower.toLowerCase().includes(lower)) ||
        (s.property_number && s.property_number.toLowerCase().includes(lower));

      if (!matchesSearch) return false;

      // 2. Hide "Empty/Placeholder" Available items from the All Items list
      // Show if: Status is NOT Available OR has Property Number OR has Borrower
      // This declutters the table from bulk-added units that are just counting stock
      if (activeTab === 'all' && s.status === 'Available' && !s.property_number && !s.borrower) {
        return false;
      }

      return true;
    });
  }, [globalSubs, search, activeTab]);

  const paginatedGlobalSubs = filteredGlobalSubs.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  // Stats
  const stats = useMemo(() => {
    const totalItems = items.length;
    const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
    const totalAvailable = items.reduce((sum, item) => sum + (item.qty_available || 0), 0);
    const totalBorrowed = items.reduce((sum, item) => sum + (item.qty_borrowed || 0), 0);
    const totalMissing = items.reduce((sum, item) => sum + (item.qty_missing || 0), 0);

    return { totalItems, totalUnits, totalAvailable, totalBorrowed, totalMissing };
  }, [items]);

  const selectedItem = selectedItemId ? items.find(i => i.id === selectedItemId) : null;

  // --- Item CRUD ---
  const openAddItem = () => {
    setItemModalMode('add');
    setFormItemName('');
    setFormCategory('General');
    // Also reset sub-item fields for new item creation workflow
    setFormDateAcquired('');
    setFormProperty('');
    setFormAmount('');
    setFormStatus('Available');
    setFormAmount('');
    setFormStatus('Available');
    setFormAssigned('');
    setFormQuantity(1); // Default to 1
    setEditingItemId(null);
    setShowItemModal(true);
  };

  const openEditItem = (item: InventoryItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setItemModalMode('edit');
    setFormItemName(item.name);
    setFormCategory(item.category || '');
    setFormQuantity(item.quantity); // Prefill quantity
    setEditingItemId(item.id);
    setShowItemModal(true);
  };

  const saveItem = async () => {
    if (!formItemName.trim()) return;
    try {
      const body: any = { name: formItemName.trim(), category: formCategory.trim() };

      if (itemModalMode === 'add') {
        // Include initial unit details if adding new item
        body.date_acquired = formDateAcquired;
        body.property_number = formProperty.trim();
        body.amount = parseFloat(formAmount) || 0;
        body.status = formStatus;
        body.amount = parseFloat(formAmount) || 0;
        body.status = formStatus;
        body.assigned_to = formAssigned.trim();
        body.quantity = Math.max(1, parseInt(String(formQuantity)) || 1); // Ensure at least 1

        await fetch(`${API}/items`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });

        // Switch to appropriate tab
        if (formStatus === 'Borrowed') setActiveTab('borrowed');
        else if (formStatus === 'Missing') setActiveTab('missing');
        else setActiveTab('available');

        // Refresh global data
        fetchGlobalSubItems();
        // Include quantity in update
        body.quantity = Math.max(1, parseInt(String(formQuantity)) || 1);

        await fetch(`${API}/items/${editingItemId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      } else if (itemModalMode === 'edit' && editingItemId) {
        // Handle Edit
        // Always include quantity target
        // Always include quantity target, clamped 0-30
        const qtyRaw = parseInt(String(formQuantity)) || 0;
        body.quantity = Math.max(0, Math.min(30, qtyRaw));

        const res = await fetch(`${API}/items/${editingItemId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          const errData = await res.json();
          alert(`Failed to update item: ${errData.error || 'Unknown error'}`);
          return;
        }
      }
      setShowItemModal(false);
      await fetchItems();
    } catch (err) {
      console.error('Save item error:', err);
    }
  };

  const deleteItem = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const key = `item-${id}`;
    if (deleteConfirm === key) {
      try {
        await fetch(`${API}/items/${id}`, { method: 'DELETE' });
        if (selectedItemId === id) setSelectedItemId(null);
        await fetchItems();
      } catch (err) {
        console.error('Delete item error:', err);
      }
      setDeleteConfirm(null);
    } else {
      setDeleteConfirm(key);
      setTimeout(() => setDeleteConfirm(null), 3000);
    }
  };

  // --- Sub-item CRUD ---
  const openAddSub = () => {
    setSubModalMode('add');
    setFormSize('');
    setFormAssigned('');
    setFormProperty('');
    setFormBorrower('');
    setFormDateBorrowed('');
    setFormDateReturned('');
    setFormStatus('Available');
    setFormDateAcquired('');
    setFormAmount('');
    setFormRemarks('');
    setEditingSubId(null);
    setShowSubModal(true);
  };

  const openEditSub = (sub: SubItem) => {
    setSubModalMode('edit');
    setFormSize(sub.size);
    setFormAssigned(sub.assigned_to);
    setFormProperty(sub.property_number);
    setFormBorrower(sub.borrower || '');
    setFormDateBorrowed(sub.date_borrowed || '');
    setFormDateReturned(sub.date_returned || '');
    setFormStatus(sub.status || 'Available');
    setFormDateAcquired(sub.date_acquired || '');
    setFormAmount(sub.amount ? sub.amount.toString() : '');
    setFormRemarks('');
    setEditingSubId(sub.id);
    setShowSubModal(true);
  };

  const saveSub = async () => {
    if (!selectedItemId && !editingSubId) return;
    try {
      // Logic:
      // - Available (returning): Keep borrower/date_borrowed temporarily so server can log them in activity_log,
      //   then server clears them on the sub_item. Auto-fill date_returned with today.
      // - Borrowed: Keep borrower, date_borrowed. Clear date_returned (active loan).
      // - Other: Keep all info.

      const isBorrowed = formStatus === 'Borrowed';

      // Auto-fill date_returned with today if switching to Available and it's empty
      const effectiveDateReturned = (formStatus === 'Available' && !formDateReturned)
        ? new Date().toISOString().split('T')[0]
        : formDateReturned;

      const body: Record<string, unknown> = {
        size: formSize.trim(),
        assigned_to: formAssigned.trim(),
        property_number: formProperty.trim(),
        // Always send borrower/date_borrowed so the server can log them in activity_log
        borrower: formBorrower.trim(),
        date_borrowed: formDateBorrowed,
        // If Borrowed, clear return date. Otherwise keep it.
        date_returned: isBorrowed ? '' : effectiveDateReturned,
        status: formStatus,
        date_acquired: formDateAcquired,
        amount: parseFloat(formAmount) || 0,
        remarks: formRemarks.trim()
      };

      if (subModalMode === 'add') {
        await fetch(`${API}/items/${selectedItemId}/sub-items`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      } else if (editingSubId) {
        await fetch(`${API}/sub-items/${editingSubId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
      }
      setShowSubModal(false);
      if (selectedItemId) await fetchSubItems(selectedItemId);
      await fetchItems(); // refresh counts
      await fetchActivityLogs(); // refresh activity log

      // Auto-switch tab based on status change (User Request)
      if (formStatus === 'Borrowed' && activeTab !== 'borrowed') {
        setActiveTab('borrowed');
      } else if (formStatus === 'Missing' && activeTab !== 'missing') {
        setActiveTab('missing');
      } else if (activeTab === 'all' || activeTab === 'borrowed' || activeTab === 'missing') {
        fetchGlobalSubItems(); // refresh main list if viewing subitems
      }
    } catch (err) {
      console.error('Save sub-item error:', err);
    }
  };

  const deleteSub = async (subId: number) => {
    if (!selectedItemId) return;
    const key = `sub-${subId}`;
    if (deleteConfirm === key) {
      try {
        await fetch(`${API}/sub-items/${subId}`, { method: 'DELETE' });
        await fetchSubItems(selectedItemId);
        await fetchItems();
      } catch (err) {
        console.error('Delete sub-item error:', err);
      }
      setDeleteConfirm(null);
    } else {
      setDeleteConfirm(key);
      setTimeout(() => setDeleteConfirm(null), 3000);
    }
  };

  // --- Archive sub-item ---
  const archiveSub = async (subId: number, archive: boolean) => {
    if (!selectedItemId) return;
    try {
      await fetch(`${API}/sub-items/${subId}/archive`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ archived: archive }),
      });
      await fetchSubItems(selectedItemId);
      await fetchItems();
    } catch (err) {
      console.error('Archive sub-item error:', err);
    }
  };

  // Filtered sub-items (active vs all)
  const visibleSubItems = useMemo(() => {
    return showArchived ? subItems : subItems.filter(s => !s.archived);
  }, [subItems, showArchived]);

  const archivedCount = useMemo(() => subItems.filter(s => s.archived).length, [subItems]);

  // Size summary (only active items)
  const sizeSummary = useMemo(() => {
    const counts: Record<string, number> = {};
    subItems.filter(s => !s.archived).forEach(s => {
      const key = s.size || 'No Size';
      counts[key] = (counts[key] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [subItems]);

  if (loading) {
    return (
      <div className="app-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', color: '#8888a0' }}>
          <div style={{ fontSize: '32px', marginBottom: '12px' }}>🔥</div>
          <div>Loading inventory...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      {/* Header */}
      <header className="header">
        <div className="header-left">
          <div className="header-logo">🔥</div>
          <div>
            <div className="header-title">BFP Inventory System</div>
            <div className="header-subtitle">Santa Cruz Fire Station — Equipment Tracker</div>
          </div>
        </div>
        <div className="header-right">
          <button
            className="records-header-btn"
            onClick={() => { setShowRecordsPage(true); fetchActivityLogs(); }}
            title="Activity Records"
          >
            📋 RECORD
          </button>
        </div>
      </header>

      <main className="main-content">
        {/* Stats */}
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-label">Total Items</div>
            <div className="stat-value">{stats.totalUnits}</div>
            <div className="stat-detail">Total units in inventory</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Total Available</div>
            <div className="stat-value">{stats.totalAvailable}</div>
            <div className="stat-detail">Units ready for use</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Total Borrowed</div>
            <div className="stat-value" style={{ color: '#f1c40f' }}>{stats.totalBorrowed}</div>
            <div className="stat-detail">Currently loaned out</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Total Missing</div>
            <div className="stat-value" style={{ color: '#e74c3c' }}>{stats.totalMissing}</div>
            <div className="stat-detail">Reported missing</div>
          </div>
        </div>

        {/* Tabs */}
        <div className="tabs">
          <button className={`tab-btn ${activeTab === 'all' ? 'active' : ''}`} onClick={() => setActiveTab('all')}>All Items</button>
          <button className={`tab-btn ${activeTab === 'available' ? 'active' : ''}`} onClick={() => setActiveTab('available')}>Available</button>
          <button className={`tab-btn ${activeTab === 'borrowed' ? 'active' : ''}`} onClick={() => setActiveTab('borrowed')}>Borrowed</button>
          <button className={`tab-btn ${activeTab === 'missing' ? 'active' : ''}`} onClick={() => setActiveTab('missing')}>Missing</button>
        </div>

        {/* Toolbar */}
        <div className="toolbar">
          <div className="search-box">
            <span className="search-icon">🔍</span>
            <input
              type="text"
              placeholder={activeTab === 'all' || activeTab === 'available' ? "Search equipment..." : "Search units..."}
              value={search}
              onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
            />
          </div>
          <button className="add-btn" onClick={openAddItem}>+ Add Item</button>
        </div>

        <div className="table-container">
          {/* HEADER ROW */}
          <div className="table-header-row">
            {(activeTab === 'available') ? (
              <>
                <div className="table-cell col-id">#</div>
                <div className="table-cell col-name">Item Name</div>
                <div className="table-cell col-category">Category</div>
                <div className="table-cell col-quantity">Total</div>
                <div className="table-cell col-actions">Actions</div>
              </>
            ) : activeTab === 'all' ? (
              <>
                <div className="table-cell col-id">Item No.</div>
                <div className="table-cell col-name-item">Name of Item</div>
                <div className="table-cell col-dates">Date Acquired</div>
                <div className="table-cell col-property">Property Number</div>
                <div className="table-cell col-description">Description</div>
                <div className="table-cell col-remarks">Remarks</div>
                <div className="table-cell col-assigned">Assigned Personnel</div>
                <div className="table-cell col-actions">Actions</div>
              </>
            ) : (activeTab === 'borrowed' || activeTab === 'missing') ? (
              <>
                <div className="table-cell col-id">Item No.</div>
                <div className="table-cell col-dates">Date Acquired</div>
                <div className="table-cell col-property">Property Number</div>
                <div className="table-cell col-name">Description</div>
                <div className="table-cell col-quantity">Amount</div>
                <div className="table-cell col-status">Remarks</div>
                <div className="table-cell col-assigned">Assigned Personnel</div>
                <div className="table-cell col-borrower">Name</div>
              </>
            ) : (
              <>
                <div className="table-cell col-id">ID</div>
                <div className="table-cell col-name">Item Name / Category</div>
                <div className="table-cell col-borrower">Borrower / Status</div>
                <div className="table-cell col-dates">Dates</div>
                <div className="table-cell col-property">Property No.</div>
              </>
            )}
          </div>

          {/* TABLE BODY */}
          <div className="inventory-table">
            {loadingGlobal && activeTab !== 'all' && activeTab !== 'available' ? (
              <div className="empty-state">
                <div style={{ color: '#8888a0' }}>Loading data...</div>
              </div>
            ) : (activeTab === 'available') ? (
              paginatedItems.length > 0 ? (
                paginatedItems.map(item => (
                  <div
                    className={`table-row clickable ${selectedItemId === item.id ? 'row-selected' : ''}`}
                    key={item.id}
                    onClick={() => setSelectedItemId(item.id)}
                  >
                    <div className="table-cell col-id">{item.id}</div>
                    <div className="table-cell col-name">{item.name}</div>
                    <div className="table-cell col-category">
                      <span className="category-tag">{item.category || 'General'}</span>
                    </div>
                    <div className="table-cell col-quantity">
                      <span className={`qty-badge ${item.qty_available === 0 ? 'qty-zero' : 'qty-has'}`}>
                        {item.qty_available}
                      </span>
                    </div>
                    <div className="table-cell col-actions">
                      <button className="action-btn edit-btn" onClick={(e) => openEditItem(item, e)} title="Edit">✏️</button>
                      <button
                        className={`action-btn delete-btn ${deleteConfirm === `item-${item.id}` ? 'confirm' : ''}`}
                        onClick={(e) => deleteItem(item.id, e)}
                        title={deleteConfirm === `item-${item.id}` ? 'Click again to confirm' : 'Delete'}
                      >
                        {deleteConfirm === `item-${item.id}` ? '⚠️' : '🗑️'}
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty-state">
                  <div className="empty-state-icon">📭</div>
                  <div className="empty-state-text">No items match your search</div>
                </div>
              )
            ) : activeTab === 'all' ? (
              // === ALL ITEMS (UNIT LIST) VIEW ===
              paginatedGlobalSubs.length > 0 ? (
                paginatedGlobalSubs.map(sub => (
                  <div className="table-row" key={sub.id} style={{ cursor: 'default' }}>
                    <div className="table-cell col-id">{sub.id}</div>
                    <div className="table-cell col-name-item">{sub.item_name}</div>
                    <div className="table-cell col-dates">{sub.date_acquired || '—'}</div>
                    <div className="table-cell col-property">{sub.property_number || '—'}</div>
                    <div className="table-cell col-description">
                      {sub.category || 'General'}{sub.size ? ` — Size: ${sub.size}` : ''}
                    </div>
                    <div className="table-cell col-remarks">{sub.status}</div>
                    <div className="table-cell col-assigned">{sub.assigned_to || '—'}</div>
                    <div className="table-cell col-actions">
                      <button className="action-btn edit-btn" onClick={() => openEditSub(sub)} title="Edit">✏️</button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty-state">
                  <div className="empty-state-icon">📭</div>
                  <div className="empty-state-text">No items match your search</div>
                </div>
              )
            ) : activeTab === 'borrowed' || activeTab === 'missing' ? (
              // === ALL ITEMS (DASHBOARD) VIEW ===
              paginatedGlobalSubs.length > 0 ? (
                paginatedGlobalSubs.map(sub => (
                  <div className="table-row" key={sub.id} style={{ cursor: 'default' }}>
                    <div className="table-cell col-id">{sub.id}</div>
                    <div className="table-cell col-dates">{sub.date_acquired || '—'}</div>
                    <div className="table-cell col-property">
                      <code className="prop-code">{sub.property_number || '—'}</code>
                    </div>
                    <div className="table-cell col-name">
                      {/* Description: Name + Size/Category */}
                      <div style={{ fontWeight: 500 }}>{sub.item_name}</div>
                      <div style={{ fontSize: '11px', color: '#8888a0' }}>{sub.size ? `Size: ${sub.size}` : sub.category}</div>
                    </div>
                    <div className="table-cell col-quantity">{sub.amount ? `₱${sub.amount.toLocaleString()}` : '—'}</div>
                    <div className="table-cell col-status">
                      <span style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        fontWeight: 600,
                        background: sub.status === 'Available' ? 'rgba(46, 204, 113, 0.1)' : sub.status === 'Borrowed' ? 'rgba(241, 196, 15, 0.1)' : sub.status === 'Missing' ? 'rgba(231, 76, 60, 0.1)' : 'rgba(189, 195, 199, 0.1)',
                        color: sub.status === 'Available' ? '#2ecc71' : sub.status === 'Borrowed' ? '#f1c40f' : sub.status === 'Missing' ? '#e74c3c' : '#bdc3c7'
                      }}>
                        {sub.status}
                      </span>
                    </div>
                    <div className="table-cell col-assigned">
                      {sub.assigned_to || '—'}
                    </div>
                    <div className="table-cell col-borrower" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span>{sub.borrower || '—'}</span>
                      <button className="action-btn edit-btn" onClick={() => openEditSub(sub)} title="Edit">✏️</button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty-state">
                  <div style={{ color: '#8888a0' }}>No units found. Add items to see them here.</div>
                </div>
              )
            ) : (activeTab === 'borrowed' || activeTab === 'missing') ? (
              // === BORROWED / MISSING VIEW ===
              paginatedGlobalSubs.length > 0 ? (
                paginatedGlobalSubs.map(sub => (
                  <div className="table-row" key={sub.id} style={{ cursor: 'default' }}>
                    <div className="table-cell col-id">{sub.id}</div>
                    <div className="table-cell col-name">
                      <div style={{ fontWeight: 500 }}>{sub.item_name}</div>
                    </div>
                    <div className="table-cell col-property">
                      <code className="prop-code">{sub.property_number || '—'}</code>
                    </div>
                    <div className="table-cell col-name">
                      {/* Description map to Name + Size/Details */}
                      <div style={{ fontSize: '12px', color: '#555' }}>{sub.item_name} {sub.size ? `(${sub.size})` : ''}</div>
                    </div>
                    <div className="table-cell col-status">
                      <span style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        fontWeight: 600,
                        background: sub.status === 'Available' ? 'rgba(46, 204, 113, 0.1)' : sub.status === 'Borrowed' ? 'rgba(241, 196, 15, 0.1)' : sub.status === 'Missing' ? 'rgba(231, 76, 60, 0.1)' : 'rgba(189, 195, 199, 0.1)',
                        color: sub.status === 'Available' ? '#2ecc71' : sub.status === 'Borrowed' ? '#f1c40f' : sub.status === 'Missing' ? '#e74c3c' : '#bdc3c7'
                      }}>
                        {sub.status}
                      </span>
                    </div>
                    <div className="table-cell col-assigned">
                      {sub.assigned_to || '—'}
                    </div>
                    <div className="table-cell col-borrower" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span>{sub.borrower || '—'}</span>
                      <button className="action-btn edit-btn" onClick={() => openEditSub(sub)} title="Edit">✏️</button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty-state">
                  <div className="empty-state-icon">
                    {activeTab === 'borrowed' ? '🤝' : '✅'}
                  </div>
                  <div className="empty-state-text">
                    {activeTab === 'borrowed' ? 'No items are currently borrowed' : 'No items reported as missing'}
                  </div>
                </div>
              )
            ) : (
              // === OTHER VIEWS (e.g. Returned default fallback if any) ===
              paginatedGlobalSubs.length > 0 ? (
                paginatedGlobalSubs.map(sub => (
                  <div className="table-row" key={sub.id} style={{ cursor: 'default' }}>
                    <div className="table-cell col-id">{sub.id}</div>
                    <div className="table-cell col-name">
                      <div style={{ fontWeight: 500 }}>{sub.item_name}</div>
                      <div style={{ fontSize: '11px', color: '#8888a0' }}>{sub.category || 'General'} • {sub.size || 'No Size'}</div>
                    </div>
                    <div className="table-cell col-borrower">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <div style={{ fontWeight: 500 }}>{sub.borrower || '—'}</div>
                        <div style={{
                          fontSize: '11px', color:
                            sub.status === 'Available' ? '#2ecc71' :
                              sub.status === 'Borrowed' ? '#f1c40f' :
                                sub.status === 'Missing' ? '#e74c3c' : '#bdc3c7'
                        }}>
                          {sub.status}
                        </div>
                      </div>
                    </div>
                    <div className="table-cell col-dates">
                      <div style={{ fontSize: '11px', color: '#8888a0' }}>
                        {sub.status === 'Borrowed' && sub.date_borrowed && <div>Out: {sub.date_borrowed}</div>}
                        {sub.status === 'Returned' && sub.date_returned && <div>Ret: {sub.date_returned}</div>}
                        {sub.status === 'Available' && sub.date_returned && <div>Last Ret: {sub.date_returned}</div>}
                      </div>
                    </div>
                    <div className="table-cell col-property">
                      <code className="prop-code">{sub.property_number || '—'}</code>
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty-state">
                  <div className="empty-state-icon">
                    📦
                  </div>
                  <div className="empty-state-text">
                    No items found
                  </div>
                </div>
              )
            )}
          </div>

          {/* Pagination based on active view */}
          {(activeTab === 'available' ? filtered.length > ITEMS_PER_PAGE : filteredGlobalSubs.length > ITEMS_PER_PAGE) && (
            <div className="pagination">
              <div className="pagination-info">
                Showing page {currentPage} of {totalPages}
              </div>
              <div className="pagination-controls">
                <button className="page-btn" disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)}>← Prev</button>
                <button className="page-btn" disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => p + 1)}>Next →</button>
              </div>
            </div>
          )}
        </div>
      </main>



      {/* ===== RECORDS PAGE OVERLAY ===== */}
      {showRecordsPage && (
        <div className="records-overlay" onClick={() => setShowRecordsPage(false)}>
          <div className="records-page" onClick={e => e.stopPropagation()}>
            <div className="records-page-header">
              <div className="records-header-left">
                <span className="records-icon">📋</span>
                <h2 className="records-title">Activity Records</h2>
                <span className="records-count">{activityLogs.length} records</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div className="records-search">
                  <span className="search-icon">🔍</span>
                  <input
                    type="text"
                    placeholder="Search records..."
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                  />
                </div>
                <button className="modal-close" onClick={() => setShowRecordsPage(false)}>✕</button>
              </div>
            </div>

            <div className="records-table-container">
              <div className="records-table-header">
                <div className="records-cell rec-col-item">Name of Item</div>
                <div className="records-cell rec-col-date">Date Borrowed</div>
                <div className="records-cell rec-col-date">Date Returned</div>
                <div className="records-cell rec-col-amount">Amount</div>
                <div className="records-cell rec-col-qty">Qty</div>
                <div className="records-cell rec-col-remarks">Remarks</div>
                <div className="records-cell rec-col-assigned">Assigned Personnel</div>
                <div className="records-cell rec-col-borrower">Borrower Name</div>
              </div>

              <div className="records-table-body">
                {loadingLogs ? (
                  <div className="records-empty">Loading records...</div>
                ) : activityLogs.length > 0 ? (
                  activityLogs.map(log => (
                    <div className="records-row" key={log.id}>
                      <div className="records-cell rec-col-item">
                        <span className="rec-item-name">{log.item_name}</span>
                      </div>
                      <div className="records-cell rec-col-date">{log.date_borrowed || '—'}</div>
                      <div className="records-cell rec-col-date">{log.date_returned || '—'}</div>
                      <div className="records-cell rec-col-amount">{log.amount ? `₱${log.amount.toLocaleString()}` : '—'}</div>
                      <div className="records-cell rec-col-qty">{log.quantity}</div>
                      <div className="records-cell rec-col-remarks">
                        <span className={`action-badge action-${(log.remarks || log.action).toLowerCase().replace(/\s+/g, '-')}`}>
                          {log.remarks || log.action}
                        </span>
                      </div>
                      <div className="records-cell rec-col-assigned">{log.assigned_to || '—'}</div>
                      <div className="records-cell rec-col-borrower">{log.borrower || '—'}</div>
                    </div>
                  ))
                ) : (
                  <div className="records-empty">
                    <span className="records-empty-icon">📝</span>
                    <span>No activity records yet. Records will appear here when items are borrowed, returned, or changed.</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== DETAIL PANEL ===== */}
      {selectedItem && (
        <div className="detail-overlay" onClick={() => setSelectedItemId(null)}>
          <div className="detail-panel" onClick={e => e.stopPropagation()}>
            <div className="detail-header">
              <div>
                <h2 className="detail-title">{selectedItem.name}</h2>
                <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                  <span className="category-tag">{selectedItem.category || 'General'}</span>
                  <span className="detail-subtitle">
                    {selectedItem.quantity} unit{selectedItem.quantity !== 1 ? 's' : ''} registered
                  </span>
                </div>
              </div>
              <button className="modal-close" onClick={() => setSelectedItemId(null)}>✕</button>
            </div>

            {sizeSummary.length > 0 && (
              <div className="size-summary">
                <div className="size-summary-label">Size Breakdown</div>
                <div className="size-tags">
                  {sizeSummary.map(([size, count]) => (
                    <span className="size-tag" key={size}>{size} <strong>×{count}</strong></span>
                  ))}
                </div>
              </div>
            )}

            <div className="detail-toolbar">
              <span className="detail-count">
                Assigned Units
                {archivedCount > 0 && (
                  <button
                    className={`archive-toggle ${showArchived ? 'active' : ''}`}
                    onClick={() => setShowArchived(!showArchived)}
                  >
                    📁 {showArchived ? 'Hide' : 'Show'} Archived ({archivedCount})
                  </button>
                )}
              </span>
              <button className="add-btn add-btn-sm" onClick={openAddSub}>+ Add Unit</button>
            </div>

            <div className="sub-list">
              {loadingSubs ? (
                <div className="empty-state" style={{ padding: '40px 20px' }}>
                  <div style={{ color: '#8888a0' }}>Loading...</div>
                </div>
              ) : visibleSubItems.length > 0 ? (
                <>
                  <div className="sub-header-row">
                    <div className="sub-cell sub-col-size">Size</div>
                    <div className="sub-cell sub-col-borrower">Borrower / Status</div>
                    <div className="sub-cell sub-col-dates">Dates</div>
                    <div className="sub-cell sub-col-property">Property No.</div>
                    <div className="sub-cell sub-col-actions">Actions</div>
                  </div>
                  {visibleSubItems.map(sub => (
                    <div className={`sub-row ${sub.archived ? 'sub-row-archived' : ''}`} key={sub.id}>
                      <div className="sub-cell sub-col-size">
                        <span className="size-badge">{sub.size || '—'}</span>
                        {sub.archived ? <span className="archived-badge">ARCHIVED</span> : null}
                      </div>
                      <div className="sub-cell sub-col-borrower">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <div style={{ fontWeight: 500 }}>{sub.borrower || '—'}</div>
                          <div style={{
                            fontSize: '11px', color:
                              sub.status === 'Available' ? '#2ecc71' :
                                sub.status === 'Borrowed' ? '#f1c40f' :
                                  sub.status === 'Missing' ? '#e74c3c' : '#bdc3c7'
                          }}>
                            {sub.status}
                          </div>
                        </div>
                      </div>
                      <div className="sub-cell sub-col-dates">
                        <div style={{ fontSize: '11px', color: '#8888a0' }}>
                          {sub.status === 'Borrowed' && sub.date_borrowed && <div>Out: {sub.date_borrowed}</div>}
                          {sub.status === 'Returned' && sub.date_returned && <div>Ret: {sub.date_returned}</div>}
                          {sub.status === 'Available' && sub.date_returned && <div>Last Ret: {sub.date_returned}</div>}
                        </div>
                      </div>
                      <div className="sub-cell sub-col-property">
                        <code className="prop-code">{sub.property_number || '—'}</code>
                      </div>
                      <div className="sub-cell sub-col-actions">
                        {sub.archived ? (
                          <button className="action-btn restore-btn" onClick={() => archiveSub(sub.id, false)} title="Restore">
                            ♻️
                          </button>
                        ) : (
                          <>
                            <button className="action-btn edit-btn" onClick={() => openEditSub(sub)} title="Edit">✏️</button>
                            <button className="action-btn archive-btn" onClick={() => archiveSub(sub.id, true)} title="Archive">
                              📁
                            </button>
                          </>
                        )}
                        <button
                          className={`action-btn delete-btn ${deleteConfirm === `sub-${sub.id}` ? 'confirm' : ''}`}
                          onClick={() => deleteSub(sub.id)}
                          title={deleteConfirm === `sub-${sub.id}` ? 'Click again' : 'Delete permanently'}
                        >
                          {deleteConfirm === `sub-${sub.id}` ? '⚠️' : '🗑️'}
                        </button>
                      </div>
                    </div>
                  ))}
                </>
              ) : (
                <div className="empty-state" style={{ padding: '40px 20px' }}>
                  <div className="empty-state-icon">📦</div>
                  <div className="empty-state-text">No units added yet</div>
                  <div style={{ fontSize: '12px', color: '#5a5a72', marginTop: '6px' }}>
                    Click "Add Unit" to register sizes, assignments & property numbers
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===== ITEM MODAL ===== */}
      {showItemModal && (
        <div className="modal-overlay" onClick={() => setShowItemModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{itemModalMode === 'add' ? 'Add New Item' : 'Edit Item'}</h2>
              <button className="modal-close" onClick={() => setShowItemModal(false)}>✕</button>
            </div>
            <div className="modal-body">
              <label className="form-label">
                Item Name / Description
                <input className="form-input" value={formItemName} onChange={e => setFormItemName(e.target.value)} placeholder="Enter item name..." autoFocus />
              </label>

              <div className="form-row">
                <label className="form-label" style={{ flex: 1 }}>
                  Category
                  <input className="form-input" value={formCategory} onChange={e => setFormCategory(e.target.value)} placeholder="e.g. PPE..." />
                </label>
                {itemModalMode === 'add' && (
                  <label className="form-label" style={{ flex: 1 }}>
                    Amount
                    <input className="form-input" type="number" value={formAmount} onChange={e => setFormAmount(e.target.value)} placeholder="0.00" />
                  </label>
                )}
              </div>

              <div className="form-row">
                <div className="form-group" style={{ flex: 1 }}>
                  <label className="form-label">Quantity</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setFormQuantity(curr => Math.max(0, (curr || 0) - 1))}
                      className="action-btn"
                      style={{ padding: '8px 12px', background: '#eee', borderRadius: '4px' }}
                    >
                      -
                    </button>
                    <input
                      type="number"
                      className="form-input"
                      min="0"
                      style={{ textAlign: 'center' }}
                      value={formQuantity}
                      onChange={e => {
                        const val = parseInt(e.target.value) || 0;
                        if (val >= 0 && val <= 30) setFormQuantity(val);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setFormQuantity(curr => Math.min(30, (curr || 0) + 1))}
                      className="action-btn"
                      style={{ padding: '8px 12px', background: '#eee', borderRadius: '4px' }}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {itemModalMode === 'add' && (
                <>
                  <div className="form-row">
                    <label className="form-label" style={{ flex: 1 }}>
                      Property Number
                      <input className="form-input" value={formProperty} onChange={e => setFormProperty(e.target.value)} placeholder="Prop No." />
                    </label>
                  </div>

                  <div className="form-row">
                    <label className="form-label" style={{ flex: 1 }}>
                      Status
                      <select className="form-input" value={formStatus} onChange={e => setFormStatus(e.target.value)}>
                        <option value="Available">Available</option>
                        <option value="Borrowed">Borrowed</option>
                        <option value="Returned">Returned</option>
                        <option value="Missing">Missing</option>
                        <option value="Maintenance">Maintenance</option>
                      </select>
                    </label>
                    <label className="form-label" style={{ flex: 1 }}>
                      Assigned Personnel
                      <input className="form-input" value={formAssigned} onChange={e => setFormAssigned(e.target.value)} placeholder="Name..." />
                    </label>
                  </div>
                </>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn-cancel" onClick={() => setShowItemModal(false)}>Cancel</button>
              <button className="btn-save" onClick={saveItem} disabled={!formItemName.trim()}>
                {itemModalMode === 'add' ? 'Add Item' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== SUB-ITEM MODAL ===== */}
      {showSubModal && (
        <div className="modal-overlay" onClick={() => setShowSubModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{subModalMode === 'add' ? 'Add Unit' : 'Edit Unit'}</h2>
              <button className="modal-close" onClick={() => setShowSubModal(false)}>✕</button>
            </div>
            <div className="modal-body">
              <label className="form-label">
                Size / Specification
                <input className="form-input" value={formSize} onChange={e => setFormSize(e.target.value)} placeholder="e.g. Size 10, Male-Large, N/A" autoFocus />
              </label>

              <div className="form-row">
                <label className="form-label" style={{ flex: 1 }}>
                  Status
                  <select className="form-select" value={formStatus} onChange={e => {
                    const newStatus = e.target.value;
                    setFormStatus(newStatus);
                    // Auto-fill date_returned when returning an item
                    if (newStatus === 'Available' && !formDateReturned) {
                      setFormDateReturned(new Date().toISOString().split('T')[0]);
                    }
                  }}>
                    <option value="Available">Available</option>
                    <option value="Borrowed">Borrowed</option>
                    <option value="Missing">Missing</option>
                    <option value="Returned">Returned</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                </label>
                <label className="form-label" style={{ flex: 1 }}>
                  Property Number
                  <input className="form-input" value={formProperty} onChange={e => setFormProperty(e.target.value)} placeholder="e.g. ICS-17-L-5548" />
                </label>
              </div>

              {/* Borrower Info Section */}
              <div className="form-section-title">Borrower Details</div>

              <div className="form-row">
                <label className="form-label" style={{ flex: 1 }}>
                  Assigned Personnel
                  <input className="form-input" value={formAssigned} onChange={e => setFormAssigned(e.target.value)} placeholder="Personnel..." />
                </label>
                <label className="form-label" style={{ flex: 1 }}>
                  Name of Borrower
                  <input className="form-input" value={formBorrower} onChange={e => setFormBorrower(e.target.value)} placeholder="Borrower name..." />
                </label>
              </div>

              <div className="form-row">
                <label className="form-label" style={{ flex: 1 }}>
                  Date Borrowed
                  <input type="date" className="form-input" value={formDateBorrowed} onChange={e => setFormDateBorrowed(e.target.value)} />
                </label>
                <label className="form-label" style={{ flex: 1 }}>
                  Date Returned
                  <input type="date" className="form-input" value={formDateReturned} onChange={e => setFormDateReturned(e.target.value)} />
                </label>
              </div>

              {/* Remarks field — shown when returning */}
              <label className="form-label">
                Remarks
                <input className="form-input" value={formRemarks} onChange={e => setFormRemarks(e.target.value)} placeholder="e.g. Returned in good condition" />
              </label>

              <div className="form-section-title">Acquisition Details</div>
              <div className="form-row">
                <label className="form-label" style={{ flex: 1 }}>
                  Date Acquired
                  <input type="date" className="form-input" value={formDateAcquired} onChange={e => setFormDateAcquired(e.target.value)} />
                </label>
                <label className="form-label" style={{ flex: 1 }}>
                  Amount (PHP)
                  <input type="number" className="form-input" value={formAmount} onChange={e => setFormAmount(e.target.value)} placeholder="0.00" />
                </label>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn-cancel" onClick={() => setShowSubModal(false)}>Cancel</button>
              <button className="btn-save" onClick={saveSub}>
                {subModalMode === 'add' ? 'Add Unit' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
