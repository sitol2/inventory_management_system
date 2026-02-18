import { useState, useMemo, useEffect, useCallback } from 'react'
import type { InventoryItem, SubItem } from './types'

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

  // Delete confirm
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  // Archive filter
  const [showArchived, setShowArchived] = useState(false);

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

  // Filter & paginate
  const filtered = useMemo(() => {
    return items.filter(item =>
      item.name.toLowerCase().includes(search.toLowerCase())
    );
  }, [items, search]);

  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
  const paginatedItems = filtered.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  // Stats
  const stats = useMemo(() => {
    const totalItems = items.length;
    const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
    const withStock = items.filter(i => i.quantity > 0).length;
    const zeroStock = items.filter(i => i.quantity === 0).length;
    return { totalItems, totalUnits, withStock, zeroStock };
  }, [items]);

  const selectedItem = selectedItemId ? items.find(i => i.id === selectedItemId) : null;

  // --- Item CRUD ---
  const openAddItem = () => {
    setItemModalMode('add');
    setFormItemName('');
    setEditingItemId(null);
    setShowItemModal(true);
  };

  const openEditItem = (item: InventoryItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setItemModalMode('edit');
    setFormItemName(item.name);
    setEditingItemId(item.id);
    setShowItemModal(true);
  };

  const saveItem = async () => {
    if (!formItemName.trim()) return;
    try {
      if (itemModalMode === 'add') {
        await fetch(`${API}/items`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: formItemName.trim() }),
        });
      } else if (editingItemId) {
        await fetch(`${API}/items/${editingItemId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: formItemName.trim() }),
        });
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
    setEditingSubId(null);
    setShowSubModal(true);
  };

  const openEditSub = (sub: SubItem) => {
    setSubModalMode('edit');
    setFormSize(sub.size);
    setFormAssigned(sub.assigned_to);
    setFormProperty(sub.property_number);
    setEditingSubId(sub.id);
    setShowSubModal(true);
  };

  const saveSub = async () => {
    if (!selectedItemId) return;
    try {
      if (subModalMode === 'add') {
        await fetch(`${API}/items/${selectedItemId}/sub-items`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            size: formSize.trim(),
            assigned_to: formAssigned.trim(),
            property_number: formProperty.trim(),
          }),
        });
      } else if (editingSubId) {
        await fetch(`${API}/sub-items/${editingSubId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            size: formSize.trim(),
            assigned_to: formAssigned.trim(),
            property_number: formProperty.trim(),
          }),
        });
      }
      setShowSubModal(false);
      await fetchSubItems(selectedItemId);
      await fetchItems(); // refresh counts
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
          <span className="header-badge">📋 {stats.totalItems} Items</span>
          <span className="header-badge">📦 {stats.totalUnits} Total Units</span>
        </div>
      </header>

      <main className="main-content">
        {/* Stats */}
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-label">Total Items</div>
            <div className="stat-value">{stats.totalItems}</div>
            <div className="stat-detail">Registered equipment types</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Total Units</div>
            <div className="stat-value">{stats.totalUnits}</div>
            <div className="stat-detail">Individual units tracked</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">With Stock</div>
            <div className="stat-value" style={{ color: '#2ecc71' }}>{stats.withStock}</div>
            <div className="stat-detail">Items with entries</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Zero Stock</div>
            <div className="stat-value" style={{ color: '#e74c3c' }}>{stats.zeroStock}</div>
            <div className="stat-detail">No entries yet</div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="toolbar">
          <div className="search-box">
            <span className="search-icon">🔍</span>
            <input
              type="text"
              placeholder="Search equipment..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
            />
          </div>
          <button className="add-btn" onClick={openAddItem}>+ Add Item</button>
        </div>

        {/* Table */}
        <div className="table-container">
          <div className="table-header-row">
            <div className="table-cell col-id">#</div>
            <div className="table-cell col-name">Item Name</div>
            <div className="table-cell col-quantity">Quantity</div>
            <div className="table-cell col-actions">Actions</div>
          </div>

          <div className="inventory-table">
            {paginatedItems.length > 0 ? (
              paginatedItems.map(item => (
                <div
                  className={`table-row clickable ${selectedItemId === item.id ? 'row-selected' : ''}`}
                  key={item.id}
                  onClick={() => setSelectedItemId(item.id)}
                >
                  <div className="table-cell col-id">{item.id}</div>
                  <div className="table-cell col-name">{item.name}</div>
                  <div className="table-cell col-quantity">
                    <span className={`qty-badge ${item.quantity === 0 ? 'qty-zero' : 'qty-has'}`}>
                      {item.quantity}
                    </span>
                  </div>
                  <div className="table-cell col-actions">
                    <button className="action-btn edit-btn" onClick={(e) => openEditItem(item, e)} title="Edit name">✏️</button>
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
            )}
          </div>

          {filtered.length > ITEMS_PER_PAGE && (
            <div className="pagination">
              <div className="pagination-info">
                Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, filtered.length)} of {filtered.length}
              </div>
              <div className="pagination-controls">
                <button className="page-btn" disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)}>← Prev</button>
                {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => i + 1).map(page => (
                  <button key={page} className={`page-btn ${currentPage === page ? 'active' : ''}`} onClick={() => setCurrentPage(page)}>{page}</button>
                ))}
                {totalPages > 7 && <span style={{ color: '#5a5a72', padding: '0 6px' }}>...</span>}
                <button className="page-btn" disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => p + 1)}>Next →</button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ===== DETAIL PANEL ===== */}
      {selectedItem && (
        <div className="detail-overlay" onClick={() => setSelectedItemId(null)}>
          <div className="detail-panel" onClick={e => e.stopPropagation()}>
            <div className="detail-header">
              <div>
                <h2 className="detail-title">{selectedItem.name}</h2>
                <p className="detail-subtitle">
                  {selectedItem.quantity} unit{selectedItem.quantity !== 1 ? 's' : ''} registered
                </p>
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
                    <div className="sub-cell sub-col-assigned">Assigned To</div>
                    <div className="sub-cell sub-col-property">Property No.</div>
                    <div className="sub-cell sub-col-actions">Actions</div>
                  </div>
                  {visibleSubItems.map(sub => (
                    <div className={`sub-row ${sub.archived ? 'sub-row-archived' : ''}`} key={sub.id}>
                      <div className="sub-cell sub-col-size">
                        <span className="size-badge">{sub.size || '—'}</span>
                        {sub.archived ? <span className="archived-badge">ARCHIVED</span> : null}
                      </div>
                      <div className="sub-cell sub-col-assigned">{sub.assigned_to || '—'}</div>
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
              <h2>{itemModalMode === 'add' ? 'Add New Item' : 'Edit Item Name'}</h2>
              <button className="modal-close" onClick={() => setShowItemModal(false)}>✕</button>
            </div>
            <div className="modal-body">
              <label className="form-label">
                Item Name
                <input className="form-input" value={formItemName} onChange={e => setFormItemName(e.target.value)} placeholder="Enter item name..." autoFocus />
              </label>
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
              <label className="form-label">
                Assigned To
                <input className="form-input" value={formAssigned} onChange={e => setFormAssigned(e.target.value)} placeholder="e.g. FO1 Juan Dela Cruz" />
              </label>
              <label className="form-label">
                Property Number
                <input className="form-input" value={formProperty} onChange={e => setFormProperty(e.target.value)} placeholder="e.g. ICS-17-L-5548" />
              </label>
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
