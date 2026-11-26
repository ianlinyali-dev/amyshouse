// ==============================================================================
// MSCP AMY'S HOUSE INVENTORY SYSTEM - ISOLATED DEPARTMENT STORES CONTROLLER
// ==============================================================================

const SUPABASE_URL = 'https://sfrgoujuwmctssszndrs.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_zm8UZ9x6LlQwr-UdCziZ0g_7DbJvBbq';

document.addEventListener('DOMContentLoaded', async () => {

    // Register Service Worker & Auto-Refresh on New Updates
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').then((reg) => {
            reg.onupdatefound = () => {
                const installing = reg.installing;
                if (!installing) return;
                installing.onstatechange = () => {
                    if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                        window.location.reload();
                    }
                };
            };
        }).catch(err => console.log('SW Registration:', err));
    }

    if (!window.supabase) {
        alert('Critical error: Supabase CDN failed to load. Check your internet connection.');
        return;
    }

    const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

    function toValidUUID(val) {
        if (!val || typeof val !== 'string') return null;
        const trimmed = val.trim();
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        return uuidRegex.test(trimmed) ? trimmed : null;
    }

    // Global in-memory cache
    let cachedItems = [];
    let cachedDepts = [];
    let cachedDonors = [];
    let cachedBalances = [];
    let cachedMovements = [];
    let cachedDonations = [];
    let cachedAssets = [];
    let cachedStaff = [];
    let cachedAlerts = [];
    let cachedRequests = [];

    let currentUserName = '';
    let currentUserDeptCode = '';
    let currentUserEmail = '';

    // DOM Elements
    const authSection = document.getElementById('auth-section');
    const dashSection = document.getElementById('dashboard-section');
    const appNavTabs = document.getElementById('app-nav-tabs');
    const logoutBtn = document.getElementById('logout-btn');
    const myProfileBtn = document.getElementById('btn-edit-my-profile');
    const installBtn = document.getElementById('btn-install-pwa');
    const loginForm = document.getElementById('login-form');
    const errorBox = document.getElementById('login-error-box');

    // PWA Install Prompt
    let deferredPrompt = null;
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        if (installBtn) installBtn.style.display = 'inline-block';
    });
    if (installBtn) {
        installBtn.addEventListener('click', async () => {
            if (!deferredPrompt) return;
            deferredPrompt.prompt();
            const { outcome } = await deferredPrompt.userChoice;
            if (outcome === 'accepted') installBtn.style.display = 'none';
            deferredPrompt = null;
        });
    }

    // --------------------------------------------------------------------------
    // 1. AUTHENTICATION & ACCESS CONTROL
    // --------------------------------------------------------------------------
    const { data: { session } } = await supabase.auth.getSession();
    const savedStaffName = sessionStorage.getItem('staff_name');
    const savedDeptCode = sessionStorage.getItem('dept_code');
    const savedEmail = sessionStorage.getItem('staff_email');

    if (session && savedStaffName && savedDeptCode) {
        currentUserName = savedStaffName;
        currentUserDeptCode = savedDeptCode;
        currentUserEmail = savedEmail || `${savedDeptCode.toLowerCase()}@amyshouse.org`;
        initDashboard();
    }

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorBox.style.display = 'none';

        const deptCode = document.getElementById('auth-dept-code').value.toUpperCase().trim();
        const staffName = document.getElementById('auth-staff-name').value.trim();
        const password = document.getElementById('auth-password').value;

        if (!deptCode || !staffName) {
            errorBox.textContent = 'Please choose a department and enter your staff name.';
            errorBox.style.display = 'block';
            return;
        }

        const email = `${deptCode.toLowerCase()}@amyshouse.org`;
        const submitBtn = document.getElementById('login-submit-btn');
        submitBtn.textContent = 'Verifying...';
        submitBtn.disabled = true;

        try {
            const { error } = await supabase.auth.signInWithPassword({ email, password });
            if (error) throw new Error('Invalid Department PIN or Password: ' + error.message);

            sessionStorage.setItem('staff_name', staffName);
            sessionStorage.setItem('dept_code', deptCode);
            sessionStorage.setItem('staff_email', email);

            currentUserName = staffName;
            currentUserDeptCode = deptCode;
            currentUserEmail = email;

            initDashboard();
        } catch (err) {
            errorBox.textContent = err.message;
            errorBox.style.display = 'block';
            submitBtn.textContent = 'Unlock Department Store';
            submitBtn.disabled = false;
        }
    });

    logoutBtn.addEventListener('click', async () => {
        await supabase.auth.signOut();
        sessionStorage.clear();
        window.location.reload();
    });

    function updateHeaderDisplay() {
        const isAdmin = currentUserDeptCode === 'AD001';
        const roleTitle = isAdmin
            ? 'Executive Admin (Dorothy · All Departments & Oversight)'
            : currentUserDeptCode === 'AH001'
            ? "Amy's House Residential Store [AH001]"
            : `Isolated Department Store [${currentUserDeptCode}]`;

        document.getElementById('user-display-role').textContent = `${currentUserName} · ${roleTitle}`;
    }

    async function initDashboard() {
        authSection.style.display = 'none';
        dashSection.style.display = 'block';
        appNavTabs.style.display = 'block';
        logoutBtn.style.display = 'inline-block';
        myProfileBtn.style.display = 'inline-block';

        const isAdmin = currentUserDeptCode === 'AD001';
        updateHeaderDisplay();

        document.getElementById('nav-btn-donations').style.display = 'flex';
        document.getElementById('nav-btn-donors').style.display = 'flex';

        if (isAdmin) {
            document.getElementById('nav-btn-accounts').style.display = 'flex';
            document.getElementById('admin-org-summary-bar').style.display = 'grid';
        } else {
            document.getElementById('nav-btn-accounts').style.display = 'none';
            document.getElementById('admin-org-summary-bar').style.display = 'none';
        }

        setupTabNavigation();
        wireAllModalButtons();
        setupFilters();
        await loadMasterMetadata();
        refreshAllViews();
    }

    // --------------------------------------------------------------------------
    // 2. MODAL & MULTI-ITEM BATCH WIRING
    // --------------------------------------------------------------------------
    function wireAllModalButtons() {
        safeClick('btn-open-new-item-modal', () => showModal('modal-new-item'));
        safeClick('btn-open-new-donor-modal', () => openDonorEditor());
        safeClick('btn-open-add-donor', () => openDonorEditor());
        safeClick('btn-open-asset-modal', () => {
            if (currentUserDeptCode !== 'AD001') {
                const myDept = cachedDepts.find(d => d.dept_code === currentUserDeptCode);
                if (myDept) document.getElementById('asset_dept_id').value = myDept.id;
            }
            showModal('modal-new-asset');
        });
        safeClick('btn-open-new-staff-modal', () => showModal('modal-new-staff'));
        safeClick('btn-open-request-modal', () => showModal('modal-raise-request'));
        safeClick('btn-edit-my-profile', () => {
            document.getElementById('my_profile_name').value = currentUserName;
            document.getElementById('my_profile_dept').value = currentUserDeptCode;
            showModal('modal-my-profile');
        });

        safeClick('btn-cancel-donor-modal', () => hideModal('modal-donor-editor'));
        safeClick('btn-cancel-profile-modal', () => hideModal('modal-my-profile'));
        safeClick('btn-cancel-item-modal', () => hideModal('modal-new-item'));
        safeClick('btn-cancel-asset-modal', () => hideModal('modal-new-asset'));
        safeClick('btn-cancel-staff-modal', () => hideModal('modal-new-staff'));
        safeClick('btn-cancel-edit-staff-modal', () => hideModal('modal-edit-staff'));
        safeClick('btn-cancel-receive-modal', () => hideModal('modal-receive-request'));

        safeClick('btn-toggle-multi-item', () => {
            const singleForm = document.getElementById('movement-form');
            const batchSection = document.getElementById('multi-item-batch-section');
            const btn = document.getElementById('btn-toggle-multi-item');

            const isBatch = !batchSection.classList.contains('hidden');
            if (isBatch) {
                batchSection.classList.add('hidden');
                singleForm.classList.remove('hidden');
                btn.textContent = '📦 Switch to Multi-Item Batch';
            } else {
                singleForm.classList.add('hidden');
                batchSection.classList.remove('hidden');
                btn.textContent = '✏️ Switch to Single Movement';
                if (!document.getElementById('batch-items-table-body').children.length) {
                    addBatchRow();
                    addBatchRow();
                }
            }
        });

        safeClick('btn-add-batch-row', addBatchRow);
        safeClick('btn-submit-batch-distribution', submitBatchDistribution);

        safeClick('btn-add-req-row', () => {
            const container = document.getElementById('req-items-container');
            const row = document.createElement('div');
            row.className = 'grid grid-cols-3 gap-2 req-item-row';
            row.innerHTML = `
                <div class="col-span-2">
                    <input list="items-datalist" placeholder="Select Item..." class="w-full p-1.5 border rounded text-xs req-item-input">
                </div>
                <div>
                    <input type="number" step="0.1" min="0.1" placeholder="Quantity" class="w-full p-1.5 border rounded text-xs req-item-qty">
                </div>
            `;
            container.appendChild(row);
        });

        safeClick('btn-toggle-action-centre', () => {
            const drawer = document.getElementById('action-centre-drawer');
            const isHidden = drawer.classList.contains('hidden');
            drawer.classList.toggle('hidden', !isHidden);
            document.getElementById('btn-toggle-action-centre').innerHTML = isHidden
                ? '<span>▲ Collapse</span>'
                : '<span>▼ Review Items</span>';
        });

        safeClick('btn-redirect-purchase', () => {
            hideModal('modal-stock-blocked');
            document.querySelector('[data-tab="tab-move"]').click();
            document.getElementById('movement_type').value = 'Purchase';
            document.getElementById('movement_type').dispatchEvent(new Event('change'));
        });
    }

    function safeClick(id, fn) {
        const el = document.getElementById(id);
        if (el) el.addEventListener('click', fn);
    }

    function showModal(id) {
        const el = document.getElementById(id);
        if (el) el.classList.remove('hidden');
    }

    function hideModal(id) {
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
    }

    document.getElementById('form-my-profile').addEventListener('submit', (e) => {
        e.preventDefault();
        const newName = document.getElementById('my_profile_name').value.trim();
        if (!newName) return;
        currentUserName = newName;
        sessionStorage.setItem('staff_name', newName);
        updateHeaderDisplay();
        hideModal('modal-my-profile');
        alert(`Operator name updated to ${newName}.`);
    });

    // --------------------------------------------------------------------------
    // 3. ACTION CENTRE ALERTS
    // --------------------------------------------------------------------------
    async function loadActionCentre() {
        const panel = document.getElementById('action-centre-panel');
        const pillsContainer = document.getElementById('action-centre-summary-pills');

        let query = supabase.from('action_centre_alerts').select('*');
        if (currentUserDeptCode !== 'AD001') {
            query = query.eq('dept_code', currentUserDeptCode);
        }

        const { data: alerts, error } = await query;
        if (error || !alerts || !alerts.length) {
            panel.style.display = 'none';
            return;
        }

        cachedAlerts = alerts;
        panel.style.display = 'block';

        const pendingReqCount = alerts.filter(a => a.alert_type === 'REQUEST_PENDING').length;
        const approvedReqCount = alerts.filter(a => a.alert_type === 'REQUEST_APPROVED').length;
        const expiredCount = alerts.filter(a => a.alert_type === 'EXPIRED').length;
        const soonCount = alerts.filter(a => a.alert_type === 'EXPIRING_SOON').length;
        const lowCount = alerts.filter(a => a.alert_type === 'LOW_STOCK').length;

        pillsContainer.innerHTML = `
            ${pendingReqCount > 0 ? `<span class="bg-blue-600 text-white font-bold px-2 py-0.5 rounded-full">🔔 ${pendingReqCount} Pending Request${pendingReqCount > 1 ? 's' : ''}</span>` : ''}
            ${approvedReqCount > 0 ? `<span class="bg-emerald-600 text-white font-bold px-2 py-0.5 rounded-full">📦 ${approvedReqCount} Approved (Receive)</span>` : ''}
            ${expiredCount > 0 ? `<span class="bg-red-600 text-white font-bold px-2 py-0.5 rounded-full">🔴 ${expiredCount} Expired</span>` : ''}
            ${soonCount > 0 ? `<span class="bg-amber-100 text-amber-900 border border-amber-300 font-semibold px-2 py-0.5 rounded-full">🟡 ${soonCount} Expiring Soon</span>` : ''}
            ${lowCount > 0 ? `<span class="bg-orange-100 text-orange-900 border border-orange-300 font-semibold px-2 py-0.5 rounded-full">🟠 ${lowCount} Low / Out</span>` : ''}
        `;

        renderActionCentreDrawer('ALL');
    }

    window.filterActionCentre = (type) => {
        renderActionCentreDrawer(type);
    };

    function renderActionCentreDrawer(filterType) {
        const container = document.getElementById('action-centre-items');
        const list = filterType === 'ALL' ? cachedAlerts : cachedAlerts.filter(a => a.alert_type === filterType);

        if (!list.length) {
            container.innerHTML = '<div class="py-4 text-center text-gray-400">No active alerts in this category.</div>';
            return;
        }

        container.innerHTML = list.map(a => {
            const isReqPending = a.alert_type === 'REQUEST_PENDING';
            const isReqApproved = a.alert_type === 'REQUEST_APPROVED';
            const isExpired = a.alert_type === 'EXPIRED';
            const isLow = a.alert_type === 'LOW_STOCK';

            return `
                <div class="py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="px-2 py-0.5 rounded text-[10px] font-bold ${
                            isReqPending ? 'bg-blue-600 text-white' :
                            isReqApproved ? 'bg-emerald-600 text-white' :
                            isExpired ? 'bg-red-600 text-white' :
                            isLow ? 'bg-orange-100 text-orange-900' :
                            'bg-amber-100 text-amber-900'
                        }">
                            ${a.alert_type}
                        </span>
                        <span class="font-bold text-gray-900">${a.item_name}</span>
                        <span class="text-gray-500">(${a.department_name})</span>
                        <span class="text-xs text-gray-600">${a.alert_message}</span>
                    </div>
                    <div>
                        ${isReqPending ?
                            `<button onclick="window.viewRequisitionsTab('Pending')" class="text-xs font-semibold px-2.5 py-1 rounded bg-blue-700 hover:bg-blue-800 text-white">Review Request</button>` :
                            isReqApproved ?
                            `<button onclick="window.viewRequisitionsTab('Approved')" class="text-xs font-semibold px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white">Receive Delivery</button>` :
                            `<button onclick="window.handleActionCentreAlert('${a.item_id}', '${a.dept_code}', '${isExpired ? 'Spoilage or Loss' : isLow ? 'Purchase' : 'Department Consumption'}')" class="text-xs font-semibold px-2.5 py-1 rounded transition ${isExpired ? 'bg-red-700 hover:bg-red-800 text-white' : 'bg-[#0b3b2c] hover:bg-[#07281c] text-white'}">
                                ${isExpired ? 'Write off Spoilage' : isLow ? 'Restock / Purchase' : 'Use First (FIFO)'}
                            </button>`
                        }
                    </div>
                </div>
            `;
        }).join('');
    }

    window.viewRequisitionsTab = (statusFilter = 'ALL') => {
        const sel = document.getElementById('filter-requests-status');
        if (sel) sel.value = statusFilter;
        document.querySelector('[data-tab="tab-requests"]').click();
    };

    window.handleActionCentreAlert = (itemId, deptCode, recommendedMovement) => {
        document.querySelector('[data-tab="tab-move"]').click();
        document.getElementById('movement_type').value = recommendedMovement;
        document.getElementById('movement_type').dispatchEvent(new Event('change'));

        const dept = cachedDepts.find(d => d.dept_code === deptCode);
        if (dept && currentUserDeptCode === 'AD001') {
            document.getElementById('department_id').value = dept.id;
        }

        const item = cachedItems.find(i => i.id === itemId);
        if (item) {
            document.getElementById('item_search_input').value = `${item.name} (${item.unit})`;
            applySelectedItemDetails(item);
        }
    };

    // --------------------------------------------------------------------------
    // 4. TAB NAVIGATION
    // --------------------------------------------------------------------------
    function setupTabNavigation() {
        const tabs = document.querySelectorAll('.tab-btn');
        tabs.forEach(btn => {
            btn.addEventListener('click', () => {
                tabs.forEach(t => t.classList.remove('bg-emerald-900', 'text-white'));
                document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hidden'));

                btn.classList.add('bg-emerald-900', 'text-white');
                const targetId = btn.getAttribute('data-tab');
                document.getElementById(targetId).classList.remove('hidden');

                if (targetId === 'tab-stock') loadStockBalances();
                if (targetId === 'tab-move') checkAndGenerateDonationRef();
                if (targetId === 'tab-requests') loadRequisitions();
                if (targetId === 'tab-ledger') loadLedgerRecords();
                if (targetId === 'tab-donations') loadDonationRegister();
                if (targetId === 'tab-donors') loadDonorsDirectory();
                if (targetId === 'tab-assets') loadAssets();
                if (targetId === 'tab-replenishment') loadReplenishmentList();
                if (targetId === 'tab-accounts') loadStaffAccounts();
            });
        });
    }

    // --------------------------------------------------------------------------
    // 5. MASTER DATA LOADER & DYNAMIC ITEM NATURE + PRICE AUTO-FILL
    // --------------------------------------------------------------------------
    async function loadMasterMetadata() {
        try {
            const [{ data: items }, { data: depts }, { data: donors }] = await Promise.all([
                supabase.from('items').select('*').order('name'),
                supabase.from('departments').select('*').eq('is_active', true).order('dept_code'),
                supabase.from('donors').select('*').order('name')
            ]);

            cachedItems = items || [];
            cachedDepts = depts || [];
            cachedDonors = donors || [];

            populateDropdowns();
            populateSearchableComboboxes();
        } catch (err) {
            console.error('Metadata load error:', err);
        }
    }

    function populateDropdowns() {
        const deptSelect = document.getElementById('department_id');
        const batchDeptSelect = document.getElementById('batch_dept_id');
        const assetDeptSelect = document.getElementById('asset_dept_id');
        const donorDeptSelect = document.getElementById('donor_dept_id');
        const newStaffDeptSelect = document.getElementById('new_staff_dept');
        const editStaffDeptSelect = document.getElementById('edit_staff_dept');

        const filterSelectIds = [
            'filter-stock-dept',
            'filter-ledger-dept',
            'filter-assets-dept',
            'filter-donations-dept',
            'filter-donors-dept',
            'filter-replenish-dept',
            'filter-requests-dept'
        ];

        const isAdmin = currentUserDeptCode === 'AD001';
        const storeDepts = cachedDepts.filter(d => d.dept_code !== 'ST001');

        if (isAdmin) {
            const deptFormOptions = storeDepts.map(d => `<option value="${d.id}">${d.name} (${d.dept_code})</option>`).join('');
            [deptSelect, batchDeptSelect, assetDeptSelect, donorDeptSelect].forEach(sel => {
                if (!sel) return;
                const prev = sel.value;
                sel.innerHTML = deptFormOptions;
                sel.disabled = false;
                if (prev && storeDepts.some(d => d.id === prev)) {
                    sel.value = prev;
                } else {
                    const ah = storeDepts.find(d => d.dept_code === 'AH001');
                    if (ah) sel.value = ah.id;
                }
            });

            const filterOptions = '<option value="ALL">All Departments (Whole Organization)</option>' +
                storeDepts.map(d => `<option value="${d.dept_code}">${d.name} (${d.dept_code})</option>`).join('');

            filterSelectIds.forEach(id => {
                const el = document.getElementById(id);
                if (!el) return;
                const prev = el.value || 'ALL';
                el.innerHTML = filterOptions;
                el.value = prev;
                el.disabled = false;
            });
        } else {
            const myDept = storeDepts.find(d => d.dept_code === currentUserDeptCode);
            if (myDept) {
                const lockedOpt = `<option value="${myDept.id}">${myDept.name} (${myDept.dept_code})</option>`;
                [deptSelect, batchDeptSelect, assetDeptSelect, donorDeptSelect].forEach(sel => {
                    if (!sel) return;
                    sel.innerHTML = lockedOpt;
                    sel.value = myDept.id;
                    sel.disabled = true;
                });

                const lockedFilterOpt = `<option value="${myDept.dept_code}">${myDept.name} (${myDept.dept_code})</option>`;
                filterSelectIds.forEach(id => {
                    const el = document.getElementById(id);
                    if (!el) return;
                    el.innerHTML = lockedFilterOpt;
                    el.value = myDept.dept_code;
                    el.disabled = true;
                });
            }
        }

        if (newStaffDeptSelect) newStaffDeptSelect.innerHTML = storeDepts.map(d => `<option value="${d.dept_code}">${d.name} (${d.dept_code})</option>`).join('');
        if (editStaffDeptSelect) editStaffDeptSelect.innerHTML = storeDepts.map(d => `<option value="${d.dept_code}">${d.name} (${d.dept_code})</option>`).join('');
    }

    function populateSearchableComboboxes() {
        const itemsDatalist = document.getElementById('items-datalist');
        itemsDatalist.innerHTML = cachedItems.map(i => `<option data-id="${i.id}" value="${i.name} (${i.unit})"></option>`).join('');

        const activeDeptId = document.getElementById('department_id').value;
        const visibleDonors = (currentUserDeptCode === 'AD001')
            ? cachedDonors.filter(dn => !dn.department_id || dn.department_id === activeDeptId)
            : cachedDonors;

        const donorsDatalist = document.getElementById('donors-datalist');
        donorsDatalist.innerHTML = visibleDonors.map(dn => `<option data-id="${dn.id || dn.donor_id}" value="[${dn.donor_code || 'DNR'}] ${dn.name || dn.donor_name}"></option>`).join('');
    }

    function applySelectedItemDetails(matched) {
        const itemIdInput = document.getElementById('item_id');
        const hint = document.getElementById('item-current-price-hint');
        const priceInput = document.getElementById('unit_price');
        const natureTag = document.getElementById('item-nature-tag');
        const availHint = document.getElementById('item-avail-hint');
        const expiryField = document.getElementById('item-expiry-field');
        const bookFields = document.getElementById('item-book-fields');

        if (!matched) {
            itemIdInput.value = '';
            hint.textContent = '';
            natureTag.textContent = '';
            availHint.textContent = '';
            priceInput.value = '';
            expiryField.style.display = 'block';
            bookFields.style.display = 'none';
            return;
        }

        itemIdInput.value = matched.id;

        const price = Number(matched.last_purchase_price || matched.standard_cost || 0);
        hint.textContent = `Standard: KES ${price}`;
        priceInput.value = price;

        const nature = matched.item_nature || (matched.is_perishable ? 'perishable' : 'non_perishable');
        const natureLabels = {
            perishable: '🍅 Perishable / Food',
            non_perishable: '🧴 Non-Perishable',
            book: '📚 Book / Publication'
        };
        natureTag.textContent = natureLabels[nature] || nature;

        expiryField.style.display = (nature === 'perishable') ? 'block' : 'none';
        if (nature !== 'perishable') document.getElementById('expiry_date').value = '';
        bookFields.style.display = (nature === 'book') ? 'grid' : 'none';

        const selectedDeptId = document.getElementById('department_id').value;
        const bal = cachedBalances.find(b => b.item_id === matched.id && b.department_id === selectedDeptId);
        const avail = bal ? Number(bal.balance) : 0;
        availHint.textContent = `Available in store: ${avail} ${matched.unit}`;
    }

    document.getElementById('item_search_input').addEventListener('input', (e) => {
        const val = e.target.value.trim().toLowerCase();
        const matched = cachedItems.find(i => `${i.name} (${i.unit})`.toLowerCase() === val || i.name.toLowerCase() === val);
        applySelectedItemDetails(matched);
    });

    document.getElementById('donor_search_input').addEventListener('input', (e) => {
        const val = e.target.value.trim().toLowerCase();
        const matched = cachedDonors.find(dn => {
            const name = (dn.name || dn.donor_name || '').toLowerCase();
            const code = (dn.donor_code || '').toLowerCase();
            return `[${code}] ${name}` === val || name === val || code === val;
        });
        const infoDiv = document.getElementById('donor-quick-info');

        if (matched) {
            document.getElementById('donor_id').value = matched.id || matched.donor_id;
            infoDiv.textContent = `Code: ${matched.donor_code || 'DNR'} | Phone: ${matched.phone_number || 'N/A'}`;
        } else {
            document.getElementById('donor_id').value = '';
            infoDiv.textContent = '';
        }
    });

    // --------------------------------------------------------------------------
    // 6. AUTO DONATION REF GENERATION
    // --------------------------------------------------------------------------
    async function checkAndGenerateDonationRef() {
        const moveType = document.getElementById('movement_type').value;
        if (!moveType.startsWith('Donation')) return;

        let prefix = 'AH';
        const deptId = toValidUUID(document.getElementById('department_id').value);
        const dept = cachedDepts.find(d => d.id === deptId);

        if (dept) {
            if (dept.dept_code === 'FC001') prefix = 'FC';
            else if (dept.dept_code === 'ES001') prefix = 'ES';
            else if (dept.dept_code === 'EE001') prefix = 'EE';
            else if (dept.dept_code === 'FN001') prefix = 'FN';
            else prefix = 'AH';
        }

        const { data: refNum, error } = await supabase.rpc('get_next_donation_ref', { dept_prefix: prefix });
        if (!error && refNum) {
            document.getElementById('donation_ref').value = refNum;
        }
    }

    document.getElementById('department_id').addEventListener('change', () => {
        checkAndGenerateDonationRef();
        populateSearchableComboboxes();
        const itemId = document.getElementById('item_id').value;
        if (itemId) {
            const matched = cachedItems.find(i => i.id === itemId);
            if (matched) applySelectedItemDetails(matched);
        }
    });

    document.getElementById('movement_type').addEventListener('change', async (e) => {
        const val = e.target.value;
        const donationFields = document.getElementById('donation-fields');
        const directionSelect = document.getElementById('direction');

        donationFields.style.display = val.startsWith('Donation') ? 'block' : 'none';

        if (val.startsWith('Donation')) {
            directionSelect.value = 'In';
            await checkAndGenerateDonationRef();
        } else if (['Purchase', 'Farm Produce', 'Opening Balance'].includes(val)) {
            directionSelect.value = 'In';
        } else if (val) {
            directionSelect.value = 'Out';
        }
    });

    // --------------------------------------------------------------------------
    // 7. RECORD SINGLE STOCK MOVEMENT
    // --------------------------------------------------------------------------
    document.getElementById('movement-form').addEventListener('submit', async (e) => {
        e.preventDefault();

        const moveType = document.getElementById('movement_type').value;
        const isDonation = moveType.startsWith('Donation');

        const itemId = toValidUUID(document.getElementById('item_id').value);
        const deptId = toValidUUID(document.getElementById('department_id').value);
        const donorId = toValidUUID(document.getElementById('donor_id').value);

        if (!itemId) {
            alert('Please type and select a valid item from the catalogue list.');
            document.getElementById('item_search_input').focus();
            return;
        }

        if (!deptId) {
            alert('Please select a valid department storeroom.');
            document.getElementById('department_id').focus();
            return;
        }

        const direction = document.getElementById('direction').value;
        const quantity = parseFloat(document.getElementById('quantity').value);
        const unitPrice = parseFloat(document.getElementById('unit_price').value) || 0;
        const totalCost = unitPrice * quantity;
        const reasonText = document.getElementById('reason').value.trim();

        if (direction === 'Out') {
            const { data: balanceCheck } = await supabase
                .from('current_stock_balances')
                .select('balance, item_name, unit, department_name')
                .eq('item_id', itemId)
                .eq('department_id', deptId)
                .maybeSingle();

            const currentAvailable = balanceCheck ? Number(balanceCheck.balance) : 0;
            const matchedItem = cachedItems.find(i => i.id === itemId);
            const itemUnit = balanceCheck ? balanceCheck.unit : (matchedItem?.unit || '');
            const itemName = balanceCheck ? balanceCheck.item_name : (matchedItem?.name || 'Item');
            const deptName = balanceCheck ? balanceCheck.department_name : (cachedDepts.find(d => d.id === deptId)?.name || 'Department');

            if (quantity > currentAvailable) {
                const deficit = (quantity - currentAvailable).toFixed(2);
                document.getElementById('blocked-stock-details').innerHTML = `
                    <div><strong>Commodity:</strong> ${itemName}</div>
                    <div><strong>Requested Outflow:</strong> ${quantity} ${itemUnit}</div>
                    <div><strong>Available in ${deptName}:</strong> ${currentAvailable} ${itemUnit}</div>
                    <div class="text-red-700 font-bold">Deficit: -${deficit} ${itemUnit}</div>
                `;
                showModal('modal-stock-blocked');
                return;
            }
        }

        const saveBtn = document.getElementById('btn-save-movement');
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving Movement...';

        try {
            const matchedItem = cachedItems.find(i => i.id === itemId);
            const nature = matchedItem?.item_nature || 'non_perishable';

            const payload = {
                item_id: itemId,
                department_id: deptId,
                movement_type: moveType,
                direction: direction,
                quantity: quantity,
                unit_price: unitPrice,
                total_cost: totalCost,
                reason_category: document.getElementById('reason_category').value || null,
                people_count: parseInt(document.getElementById('people_count').value) || null,
                reason: reasonText || null,
                notes: reasonText || null,
                expiry_date: (nature === 'perishable' && document.getElementById('expiry_date').value) ? document.getElementById('expiry_date').value : null,
                book_genre: (nature === 'book') ? (document.getElementById('book_genre').value || null) : null,
                book_code: (nature === 'book') ? (document.getElementById('book_code').value.trim() || null) : null,
                performed_by_name: currentUserName,
                performed_by_email: currentUserEmail,
                performed_by_dept: currentUserDeptCode,
                donor_id: isDonation ? donorId : null,
                donation_ref: isDonation ? document.getElementById('donation_ref').value || null : null,
                donor_intent: isDonation ? (moveType.includes('Amy') ? 'Unrestricted' : 'Department Specific') : null,
                item_condition: isDonation ? document.getElementById('item_condition').value || 'Good' : null
            };

            const { error } = await supabase.from('stock_movements').insert([payload]);
            if (error) throw error;

            alert('Movement saved successfully!');
            document.getElementById('movement-form').reset();
            applySelectedItemDetails(null);
            document.getElementById('donation-fields').style.display = 'none';
            populateDropdowns();

            await loadMasterMetadata();
            refreshAllViews();
        } catch (err) {
            alert('Error saving movement: ' + err.message);
        } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Confirm & Save Movement';
        }
    });

    // --------------------------------------------------------------------------
    // 8. MULTI-ITEM BATCH ENTRY
    // --------------------------------------------------------------------------
    function addBatchRow() {
        const tbody = document.getElementById('batch-items-table-body');
        const tr = document.createElement('tr');
        tr.className = 'batch-row border-b';
        tr.innerHTML = `
            <td class="p-2">
                <input list="items-datalist" placeholder="Type or select commodity..." class="w-full p-1.5 border rounded text-xs batch-item-input">
            </td>
            <td class="p-2 font-mono text-gray-500 batch-item-avail">—</td>
            <td class="p-2">
                <input type="number" step="0.01" min="0" placeholder="KES" class="w-24 p-1.5 border rounded text-xs font-mono batch-item-price">
            </td>
            <td class="p-2">
                <input type="number" step="0.1" min="0.1" placeholder="Qty" class="w-24 p-1.5 border rounded text-xs font-bold text-[#0b3b2c] batch-item-qty">
            </td>
            <td class="p-2 text-right">
                <button type="button" onclick="this.closest('tr').remove(); window.updateBatchCount();" class="text-red-600 font-bold hover:text-red-800 text-sm">✕</button>
            </td>
        `;
        tbody.appendChild(tr);

        const input = tr.querySelector('.batch-item-input');
        input.addEventListener('input', () => refreshSingleBatchRow(tr));
        window.updateBatchCount();
    }

    function refreshSingleBatchRow(tr) {
        const val = tr.querySelector('.batch-item-input').value.trim().toLowerCase();
        const matched = cachedItems.find(i => `${i.name} (${i.unit})`.toLowerCase() === val || i.name.toLowerCase() === val);
        const availCell = tr.querySelector('.batch-item-avail');
        const priceInput = tr.querySelector('.batch-item-price');
        const targetDeptId = document.getElementById('batch_dept_id').value;

        if (matched) {
            tr.dataset.itemId = matched.id;
            const balanceRec = cachedBalances.find(b => b.item_id === matched.id && b.department_id === targetDeptId);
            const qty = balanceRec ? Number(balanceRec.balance) : 0;
            availCell.textContent = `${qty} ${matched.unit}`;
            availCell.dataset.avail = qty;
            availCell.classList.toggle('text-red-600', qty <= 0);
            priceInput.value = Number(matched.last_purchase_price || matched.standard_cost || 0);
        } else {
            tr.dataset.itemId = '';
            availCell.textContent = '—';
            availCell.dataset.avail = 0;
            priceInput.value = '';
        }
    }

    document.getElementById('batch_dept_id').addEventListener('change', () => {
        document.querySelectorAll('.batch-row').forEach(refreshSingleBatchRow);
    });

    window.updateBatchCount = () => {
        const count = document.querySelectorAll('.batch-row').length;
        document.getElementById('batch-row-count').textContent = `${count} commodity item${count !== 1 ? 's' : ''} in batch`;
    };

    async function submitBatchDistribution() {
        const targetDeptId = toValidUUID(document.getElementById('batch_dept_id').value);
        const moveType = document.getElementById('batch_movement_type').value;
        const staffNote = document.getElementById('batch_recipient_name').value.trim();
        const direction = (moveType === 'Purchase') ? 'In' : 'Out';

        if (!targetDeptId) return alert('Please select the department store for this batch.');

        const rows = document.querySelectorAll('.batch-row');
        if (!rows.length) return alert('Please add at least one item row to the batch.');

        const batchRef = `BATCH-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
        const deptObj = cachedDepts.find(d => d.id === targetDeptId);
        const movementsToInsert = [];

        for (const row of rows) {
            const itemId = toValidUUID(row.dataset.itemId);
            const qty = parseFloat(row.querySelector('.batch-item-qty').value);
            const unitPrice = parseFloat(row.querySelector('.batch-item-price').value) || 0;
            const avail = parseFloat(row.querySelector('.batch-item-avail').dataset.avail || 0);

            if (!itemId || isNaN(qty) || qty <= 0) {
                alert('Please ensure all rows have a valid item and quantity.');
                return;
            }

            if (direction === 'Out' && qty > avail) {
                alert(`Cannot consume/issue ${qty} units. Only ${avail} available in ${deptObj?.name || 'store'}.`);
                return;
            }

            movementsToInsert.push({
                item_id: itemId,
                department_id: targetDeptId,
                movement_type: moveType,
                direction: direction,
                quantity: qty,
                unit_price: unitPrice,
                total_cost: unitPrice * qty,
                recipient_name: staffNote || currentUserName,
                batch_ref: batchRef,
                reason: `Batch (${batchRef})${staffNote ? ' · ' + staffNote : ''}`,
                performed_by_name: currentUserName,
                performed_by_email: currentUserEmail,
                performed_by_dept: currentUserDeptCode
            });
        }

        const submitBtn = document.getElementById('btn-submit-batch-distribution');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving Batch...';

        try {
            const { error } = await supabase.from('stock_movements').insert(movementsToInsert);
            if (error) throw error;

            alert(`Batch ${batchRef} saved cleanly to ${deptObj?.name || 'department'}!`);
            document.getElementById('batch-items-table-body').innerHTML = '';
            document.getElementById('batch_recipient_name').value = '';
            window.updateBatchCount();

            document.getElementById('btn-toggle-multi-item').click();
            await loadMasterMetadata();
            refreshAllViews();
        } catch (err) {
            alert('Error saving batch: ' + err.message);
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Confirm & Save All Batch Movements';
        }
    }

    // --------------------------------------------------------------------------
    // 9. 3-STEP PROCUREMENT REQUESTS (PENDING -> APPROVED -> FULFILLED)
    // --------------------------------------------------------------------------
    document.getElementById('form-raise-request').addEventListener('submit', async (e) => {
        e.preventDefault();

        const reqDeptId = (currentUserDeptCode !== 'AD001')
            ? cachedDepts.find(d => d.dept_code === currentUserDeptCode)?.id
            : toValidUUID(document.getElementById('department_id').value) || cachedDepts.find(d => d.dept_code === 'AH001')?.id;

        if (!reqDeptId) return alert('Department could not be identified.');

        const rows = document.querySelectorAll('.req-item-row');
        const itemsToRequest = [];

        rows.forEach(r => {
            const val = r.querySelector('.req-item-input').value.trim().toLowerCase();
            const matched = cachedItems.find(i => `${i.name} (${i.unit})`.toLowerCase() === val || i.name.toLowerCase() === val);
            const qty = parseFloat(r.querySelector('.req-item-qty').value);
            if (matched && qty > 0) {
                itemsToRequest.push({ item_id: matched.id, quantity_requested: qty });
            }
        });

        if (!itemsToRequest.length) return alert('Please add at least one item and quantity to your request.');

        const requestPayload = {
            requesting_dept_id: reqDeptId,
            requested_by_name: currentUserName,
            pickup_date: document.getElementById('req_pickup_date').value,
            urgency: document.getElementById('req_urgency').value,
            purpose: document.getElementById('req_purpose').value.trim() || 'Department procurement request',
            status: 'Pending'
        };

        const { data: requestRec, error: reqError } = await supabase.from('stock_requests').insert([requestPayload]).select().single();
        if (reqError) return alert('Error creating request: ' + reqError.message);

        const itemPayloads = itemsToRequest.map(item => ({
            request_id: requestRec.id,
            item_id: item.item_id,
            quantity_requested: item.quantity_requested
        }));

        const { error: itemErr } = await supabase.from('stock_request_items').insert(itemPayloads);
        if (itemErr) return alert('Error saving requested items: ' + itemErr.message);

        alert(`Procurement Request ${requestRec.request_code || ''} sent to Admin (Dorothy) for approval!`);
        document.getElementById('form-raise-request').reset();
        document.getElementById('req-items-container').innerHTML = `
            <div class="grid grid-cols-3 gap-2 req-item-row">
                <div class="col-span-2">
                    <input list="items-datalist" placeholder="Select Item..." class="w-full p-1.5 border rounded text-xs req-item-input">
                </div>
                <div>
                    <input type="number" step="0.1" min="0.1" placeholder="Quantity" class="w-full p-1.5 border rounded text-xs req-item-qty">
                </div>
            </div>
        `;
        hideModal('modal-raise-request');
        loadRequisitions();
        loadActionCentre();
    });

    async function loadRequisitions() {
        const tbody = document.getElementById('requests-table-body');
        let query = supabase.from('stock_requests').select('*, departments(name, dept_code), stock_request_items(*, items(name, unit, standard_cost, last_purchase_price))').order('created_at', { ascending: false });

        if (currentUserDeptCode !== 'AD001') {
            const myDept = cachedDepts.find(d => d.dept_code === currentUserDeptCode);
            if (myDept) query = query.eq('requesting_dept_id', myDept.id);
        }

        const { data, error } = await query;
        if (error) {
            tbody.innerHTML = `<tr><td colspan="8" class="p-4 text-center text-red-500">Error: ${error.message}</td></tr>`;
            return;
        }

        cachedRequests = data || [];
        renderRequisitionsTable();
    }

    function renderRequisitionsTable() {
        const tbody = document.getElementById('requests-table-body');
        const deptFilter = document.getElementById('filter-requests-dept')?.value || 'ALL';
        const statusFilter = document.getElementById('filter-requests-status')?.value || 'ALL';

        const list = cachedRequests.filter(r => {
            const matchDept = deptFilter === 'ALL' || r.departments?.dept_code === deptFilter;
            const matchStatus = statusFilter === 'ALL' || r.status === statusFilter;
            return matchDept && matchStatus;
        });

        if (!list.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-gray-400">No procurement requests match filters.</td></tr>';
            return;
        }

        const isAdmin = currentUserDeptCode === 'AD001';

        tbody.innerHTML = list.map(r => {
            const isPending = r.status === 'Pending';
            const isApproved = r.status === 'Approved';
            const itemsList = (r.stock_request_items || []).map(it => `• ${it.items?.name || 'Item'}: <strong>${it.quantity_requested} ${it.items?.unit || ''}</strong>`).join('<br>');
            const purposeHtml = r.purpose ? `<span class="block text-[11px] text-gray-500 mt-0.5 italic">"${r.purpose}"</span>` : '';
            const approvedInfo = r.approved_by_name ? `<span class="block text-[10px] text-emerald-700 mt-0.5">Approved by ${r.approved_by_name}</span>` : '';

            return `
                <tr class="hover:bg-gray-50 border-b">
                    <td class="p-2.5 font-mono font-bold text-blue-900">${r.request_code || 'REQ'}</td>
                    <td class="p-2.5 text-xs text-gray-700 font-semibold">${r.departments?.name || ''}</td>
                    <td class="p-2.5 text-xs">${r.requested_by_name}</td>
                    <td class="p-2.5 text-xs font-mono">${r.pickup_date || 'Flexible'}</td>
                    <td class="p-2.5">
                        <span class="px-2 py-0.5 rounded text-[11px] font-bold ${r.urgency === 'Urgent' ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-800'}">
                            ${r.urgency}
                        </span>
                    </td>
                    <td class="p-2.5 text-xs">${itemsList}${purposeHtml}</td>
                    <td class="p-2.5">
                        <span class="px-2 py-0.5 rounded text-xs font-semibold ${
                            r.status === 'Fulfilled' ? 'bg-green-100 text-green-800' :
                            isApproved ? 'bg-blue-100 text-blue-800 font-bold' :
                            isPending ? 'bg-amber-100 text-amber-800 font-bold' : 'bg-gray-100 text-gray-600'
                        }">
                            ${isApproved ? 'Approved (Awaiting Delivery)' : r.status}
                        </span>
                        ${approvedInfo}
                    </td>
                    <td class="p-2.5 text-right space-x-1 whitespace-nowrap">
                        ${isAdmin && isPending ? `
                            <button onclick="window.approveRequisition('${r.id}')" class="text-xs bg-blue-700 hover:bg-blue-800 text-white font-bold px-2.5 py-1 rounded">✓ Approve</button>
                            <button onclick="window.openReceiveModal('${r.id}', true)" class="text-xs bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-2.5 py-1 rounded">Approve & Receive</button>
                            <button onclick="window.declineRequisition('${r.id}')" class="text-xs bg-gray-200 hover:bg-gray-300 text-gray-700 px-2 py-1 rounded">Decline</button>
                        ` : isApproved ? `
                            <button onclick="window.openReceiveModal('${r.id}', false)" class="text-xs bg-[#0b3b2c] hover:bg-[#07281c] text-white font-bold px-3 py-1 rounded shadow">📦 Receive Delivery</button>
                        ` : '<span class="text-gray-400 text-xs">—</span>'}
                    </td>
                </tr>
            `;
        }).join('');
    }

    // Step 2 (Admin Only): Approve permission/budget without adding phantom stock yet
    window.approveRequisition = async (reqId) => {
        if (currentUserDeptCode !== 'AD001') return;
        const req = cachedRequests.find(r => r.id === reqId);
        if (!req) return;

        if (!confirm(`Approve ${req.request_code || 'this request'} for ${req.departments?.name}? (Stock will be added once physical delivery is received).`)) {
            return;
        }

        const { error } = await supabase.from('stock_requests').update({
            status: 'Approved',
            approved_by_name: currentUserName,
            approved_at: new Date().toISOString()
        }).eq('id', reqId);

        if (error) {
            alert('Error approving request: ' + error.message);
            return;
        }

        alert(`${req.request_code || 'Request'} approved! ${req.departments?.name} can now click "Receive Delivery" when the items arrive.`);
        loadRequisitions();
        loadActionCentre();
    };

    window.declineRequisition = async (reqId) => {
        if (currentUserDeptCode !== 'AD001') return;
        if (!confirm('Decline this request?')) return;
        const { error } = await supabase.from('stock_requests').update({ status: 'Declined' }).eq('id', reqId);
        if (error) alert('Error declining request: ' + error.message);
        loadRequisitions();
        loadActionCentre();
    };

    // Step 3 (Department OR Admin): Open Receive Delivery Modal to confirm actual qty & receipt KES
    window.openReceiveModal = (reqId, isAdminAutoApprove) => {
        const req = cachedRequests.find(r => r.id === reqId);
        if (!req) return;

        const form = document.getElementById('form-receive-request');
        form.dataset.autoApprove = isAdminAutoApprove ? '1' : '0';
        document.getElementById('receive_req_id').value = req.id;
        document.getElementById('receive_req_header').textContent = `${req.request_code || ''} · ${req.departments?.name || ''} · Requested by ${req.requested_by_name}`;
        document.getElementById('receive_notes').value = '';

        const container = document.getElementById('receive-items-container');
        container.innerHTML = (req.stock_request_items || []).map(it => {
            const stdPrice = Number(it.items?.last_purchase_price || it.items?.standard_cost || 0);
            return `
                <tr class="receive-row" data-item-id="${it.item_id}">
                    <td class="p-2 font-semibold text-gray-900">${it.items?.name || 'Item'} <span class="text-gray-400 font-normal">(${it.items?.unit || ''})</span></td>
                    <td class="p-2">
                        <input type="number" step="0.01" min="0" value="${it.quantity_requested}" required class="w-full p-1.5 border rounded text-xs font-mono receive-qty">
                    </td>
                    <td class="p-2">
                        <input type="number" step="0.01" min="0" value="${stdPrice}" required class="w-full p-1.5 border rounded text-xs font-mono receive-price">
                    </td>
                </tr>
            `;
        }).join('');

        showModal('modal-receive-request');
    };

    document.getElementById('form-receive-request').addEventListener('submit', async (e) => {
        e.preventDefault();
        const reqId = document.getElementById('receive_req_id').value;
        const req = cachedRequests.find(r => r.id === reqId);
        if (!req) return;

        const notes = document.getElementById('receive_notes').value.trim();
        const isAdminAutoApprove = e.target.dataset.autoApprove === '1';
        const rows = document.querySelectorAll('.receive-row');
        const movementsToInsert = [];

        rows.forEach(row => {
            const itemId = toValidUUID(row.dataset.itemId);
            const qty = parseFloat(row.querySelector('.receive-qty').value);
            const unitPrice = parseFloat(row.querySelector('.receive-price').value) || 0;
            if (itemId && qty > 0) {
                movementsToInsert.push({
                    item_id: itemId,
                    department_id: req.requesting_dept_id,
                    movement_type: 'Purchase',
                    direction: 'In',
                    quantity: qty,
                    unit_price: unitPrice,
                    total_cost: unitPrice * qty,
                    recipient_name: currentUserName,
                    reason: `Procurement Delivery (${req.request_code || ''}) [${req.urgency}]${notes ? ' · ' + notes : ''}`,
                    performed_by_name: currentUserName,
                    performed_by_email: currentUserEmail,
                    performed_by_dept: currentUserDeptCode
                });
            }
        });

        if (!movementsToInsert.length) {
            alert('Please enter at least one received quantity greater than 0.');
            return;
        }

        const btn = document.getElementById('btn-confirm-receive');
        btn.disabled = true;
        btn.textContent = 'Recording Receipt...';

        try {
            const { error: moveErr } = await supabase.from('stock_movements').insert(movementsToInsert);
            if (moveErr) throw moveErr;

            const updatePayload = { status: 'Fulfilled' };
            if (isAdminAutoApprove) {
                updatePayload.approved_by_name = currentUserName;
                updatePayload.approved_at = new Date().toISOString();
            }

            const { error: updErr } = await supabase.from('stock_requests').update(updatePayload).eq('id', reqId);
            if (updErr) throw updErr;

            alert(`Delivery confirmed! Stock added to ${req.departments?.name} and request marked Fulfilled.`);
            hideModal('modal-receive-request');
            await loadMasterMetadata();
            refreshAllViews();
        } catch (err) {
            alert('Error confirming delivery: ' + err.message);
        } finally {
            btn.disabled = false;
            btn.textContent = 'Confirm Delivery & Add Stock';
        }
    });

    // --------------------------------------------------------------------------
    // 10. ASSET REGISTER (ISOLATED PER DEPARTMENT; ADMIN SEES ALL)
    // --------------------------------------------------------------------------
    async function loadAssets() {
        const tbody = document.getElementById('assets-table-body');
        let query = supabase.from('assets').select('*, departments(name, dept_code)').order('created_at', { ascending: false });

        if (currentUserDeptCode !== 'AD001') {
            const dept = cachedDepts.find(d => d.dept_code === currentUserDeptCode);
            if (dept) query = query.eq('department_id', dept.id);
        }

        const { data, error } = await query;
        if (error) {
            tbody.innerHTML = `<tr><td colspan="8" class="p-4 text-center text-red-500">Error loading assets: ${error.message}</td></tr>`;
            return;
        }

        cachedAssets = data || [];
        updateAssetCounters();
        renderAssetsTable();
    }

    function updateAssetCounters() {
        const deptFilter = document.getElementById('filter-assets-dept').value;
        const scoped = (deptFilter === 'ALL') ? cachedAssets : cachedAssets.filter(a => a.departments?.dept_code === deptFilter);

        document.getElementById('counter-asset-total').textContent = scoped.length;
        document.getElementById('counter-asset-present').textContent = scoped.filter(a => a.status === 'In Store').length;
        document.getElementById('counter-asset-absent').textContent = scoped.filter(a => a.status === 'Issued Out').length;
        document.getElementById('counter-asset-damaged').textContent = scoped.filter(a => a.status === 'Damaged' || a.penalty_status !== 'None').length;
    }

    function renderAssetsTable() {
        const tbody = document.getElementById('assets-table-body');
        const search = document.getElementById('filter-assets-search').value.toLowerCase();
        const status = document.getElementById('filter-assets-status').value;
        const dept = document.getElementById('filter-assets-dept').value;
        const condition = document.getElementById('filter-assets-condition').value;

        updateAssetCounters();

        const filtered = cachedAssets.filter(a => {
            const matchesSearch = !search ||
                (a.tag_or_serial && a.tag_or_serial.toLowerCase().includes(search)) ||
                (a.item_name && a.item_name.toLowerCase().includes(search)) ||
                (a.custodian && a.custodian.toLowerCase().includes(search)) ||
                (a.issued_to && a.issued_to.toLowerCase().includes(search));

            const matchesStatus = status === 'ALL' || a.status === status;
            const matchesDept = dept === 'ALL' || a.departments?.dept_code === dept;
            const matchesCond = condition === 'ALL' || a.condition === condition;

            return matchesSearch && matchesStatus && matchesDept && matchesCond;
        });

        if (!filtered.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-gray-400">No matching assets found.</td></tr>';
            return;
        }

        const isAdmin = currentUserDeptCode === 'AD001';

        tbody.innerHTML = filtered.map(a => {
            const isIssued = a.status === 'Issued Out';
            const hasPendingPenalty = a.penalty_status === 'Penalty Pending';

            return `
                <tr class="hover:bg-gray-50 border-b">
                    <td class="p-2.5 font-mono font-bold text-[#0b3b2c]">${a.tag_or_serial || '—'}</td>
                    <td class="p-2.5 font-bold text-gray-900">${a.item_name}</td>
                    <td class="p-2.5 text-xs text-gray-600">${a.departments?.name || '—'}</td>
                    <td class="p-2.5">
                        <span class="px-2 py-0.5 rounded text-xs font-semibold ${
                            a.status === 'In Store' ? 'bg-green-100 text-green-800' :
                            isIssued ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-800'
                        }">
                            ${a.status === 'In Store' ? '✓ In Store (Present)' : isIssued ? '⚠️ Issued Out' : a.status}
                        </span>
                    </td>
                    <td class="p-2.5 text-xs font-medium">
                        ${isIssued ? `<strong class="text-amber-900">${a.issued_to}</strong> <span class="text-gray-400 block text-[10px]">Since ${a.issued_date || ''}</span>` : a.custodian}
                    </td>
                    <td class="p-2.5"><span class="px-2 py-0.5 rounded text-xs bg-gray-100">${a.condition}</span></td>
                    <td class="p-2.5 text-xs">
                        ${a.penalty_status !== 'None' ? `
                            <span class="text-red-700 font-bold">${a.penalty_status}</span>: KES ${a.penalty_amount || 0}
                            ${a.waived_by_name ? `<span class="text-gray-500 block text-[10px]">Waived by ${a.waived_by_name}: ${a.waiver_notes || ''}</span>` : ''}
                        ` : '<span class="text-gray-400">—</span>'}
                    </td>
                    <td class="p-2.5 text-right space-x-1">
                        ${a.status === 'In Store' ?
                            `<button onclick="window.openIssueModal('${a.id}')" class="text-xs bg-[#0b3b2c] hover:bg-[#07281c] text-white px-2 py-1 rounded">Issue Out</button>` :
                            isIssued ? `<button onclick="window.openReturnModal('${a.id}')" class="text-xs bg-amber-600 hover:bg-amber-700 text-white px-2 py-1 rounded font-semibold">Process Return</button>` :
                            isAdmin && hasPendingPenalty ? `<button onclick="window.openWaiverModal('${a.id}')" class="text-xs bg-red-700 hover:bg-red-800 text-white font-bold px-2 py-1 rounded">Review / Waive</button>` :
                            '<span class="text-gray-400 text-xs">—</span>'
                        }
                    </td>
                </tr>
            `;
        }).join('');
    }

    window.openIssueModal = (assetId) => {
        const asset = cachedAssets.find(a => a.id === assetId);
        if (!asset) return;
        document.getElementById('issue_asset_id').value = asset.id;
        document.getElementById('issue_asset_name').value = `[${asset.tag_or_serial}] ${asset.item_name}`;
        document.getElementById('issue_date').value = new Date().toISOString().slice(0, 10);
        showModal('modal-issue-asset');
    };

    document.getElementById('form-issue-asset').addEventListener('submit', async (e) => {
        e.preventDefault();
        const assetId = document.getElementById('issue_asset_id').value;
        const payload = {
            status: 'Issued Out',
            issued_to: document.getElementById('issue_custodian_name').value.trim(),
            issued_date: document.getElementById('issue_date').value
        };

        const { error } = await supabase.from('assets').update(payload).eq('id', assetId);
        if (error) alert('Error issuing asset: ' + error.message);
        else {
            alert('Asset custody handover recorded successfully!');
            hideModal('modal-issue-asset');
            loadAssets();
        }
    });

    window.openReturnModal = (assetId) => {
        const asset = cachedAssets.find(a => a.id === assetId);
        if (!asset) return;
        document.getElementById('return_asset_id').value = asset.id;
        document.getElementById('return_asset_name').value = `[${asset.tag_or_serial}] ${asset.item_name} (Held by ${asset.issued_to || 'Staff'})`;
        document.getElementById('return_date').value = new Date().toISOString().slice(0, 10);
        document.getElementById('penalty-waiver-block').style.display = 'none';
        showModal('modal-return-asset');
    };

    document.getElementById('return_condition').addEventListener('change', (e) => {
        document.getElementById('penalty-waiver-block').style.display = ['Damaged', 'Lost'].includes(e.target.value) ? 'block' : 'none';
    });

    document.getElementById('form-return-asset').addEventListener('submit', async (e) => {
        e.preventDefault();
        const assetId = document.getElementById('return_asset_id').value;
        const condition = document.getElementById('return_condition').value;
        const isFaulty = ['Damaged', 'Lost'].includes(condition);

        const payload = {
            status: isFaulty ? condition : 'In Store',
            return_condition: condition,
            return_date: document.getElementById('return_date').value,
            issued_to: isFaulty ? document.getElementById('return_asset_name').value : null,
            penalty_status: isFaulty ? 'Penalty Pending' : 'None',
            penalty_amount: isFaulty ? parseFloat(document.getElementById('return_penalty_amount').value) || 0 : 0,
            waiver_notes: isFaulty ? document.getElementById('return_waiver_notes').value.trim() : null
        };

        const { error } = await supabase.from('assets').update(payload).eq('id', assetId);
        if (error) alert('Error recording return: ' + error.message);
        else {
            alert(isFaulty ? 'Asset marked as damaged/lost. Flagged for Admin Dorothy to review.' : 'Asset returned and cleared back into store inventory.');
            hideModal('modal-return-asset');
            loadAssets();
        }
    });

    window.openWaiverModal = (assetId) => {
        const asset = cachedAssets.find(a => a.id === assetId);
        if (!asset) return;
        document.getElementById('waiver_asset_id').value = asset.id;
        document.getElementById('waiver_asset_name').value = `[${asset.tag_or_serial}] ${asset.item_name}`;
        document.getElementById('waiver_penalty_amount').value = asset.penalty_amount || 0;
        document.getElementById('waiver_admin_password').value = '';
        document.getElementById('waiver_reason').value = '';
        showModal('modal-admin-waiver');
    };

    document.getElementById('form-admin-waiver').addEventListener('submit', async (e) => {
        e.preventDefault();
        const assetId = document.getElementById('waiver_asset_id').value;
        const reason = document.getElementById('waiver_reason').value.trim();
        const enteredPassword = document.getElementById('waiver_admin_password').value;

        const { error: authErr } = await supabase.auth.signInWithPassword({
            email: currentUserEmail,
            password: enteredPassword
        });

        if (authErr) {
            alert('Authorization Failed: Invalid Admin Password. Waiver not executed.');
            return;
        }

        const payload = {
            penalty_status: 'Waived by Admin',
            waiver_notes: reason,
            waived_by_name: currentUserName,
            waived_by_email: currentUserEmail,
            waived_at: new Date().toISOString()
        };

        const { error: updateErr } = await supabase.from('assets').update(payload).eq('id', assetId);
        if (updateErr) alert('Error applying waiver: ' + updateErr.message);
        else {
            alert('Waiver officially authorized and logged in the audit trail.');
            hideModal('modal-admin-waiver');
            loadAssets();
        }
    });

    // --------------------------------------------------------------------------
    // 11. ASSET CREATION
    // --------------------------------------------------------------------------
    document.getElementById('form-create-asset').addEventListener('submit', async (e) => {
        e.preventDefault();

        const targetDeptId = (currentUserDeptCode !== 'AD001')
            ? cachedDepts.find(d => d.dept_code === currentUserDeptCode)?.id
            : toValidUUID(document.getElementById('asset_dept_id').value);

        if (!targetDeptId) {
            alert('Please select a department for this asset.');
            return;
        }

        const serialTag = document.getElementById('asset_tag').value.trim();
        if (serialTag) {
            const exists = cachedAssets.some(a => (a.tag_or_serial || '').toLowerCase() === serialTag.toLowerCase());
            if (exists) {
                alert(`Serial / Tag "${serialTag}" is already assigned to another asset!`);
                return;
            }
        }

        const payload = {
            item_name: document.getElementById('asset_name').value.trim(),
            department_id: targetDeptId,
            acquisition_type: document.getElementById('asset_acq_type').value,
            condition: document.getElementById('asset_condition').value,
            cost_or_value: parseFloat(document.getElementById('asset_cost').value) || 0,
            storage_location: document.getElementById('asset_location').value.trim(),
            custodian: document.getElementById('asset_custodian').value.trim(),
            tag_or_serial: serialTag || null,
            status: 'In Store',
            performed_by_name: currentUserName,
            performed_by_email: currentUserEmail
        };

        const { data: newAsset, error } = await supabase.from('assets').insert([payload]).select().single();
        if (error) {
            alert('Error saving asset: ' + error.message);
        } else {
            alert(`Asset successfully recorded with tracking code: ${newAsset.tag_or_serial}`);
            document.getElementById('form-create-asset').reset();
            populateDropdowns();
            hideModal('modal-new-asset');
            await loadAssets();
        }
    });

    // --------------------------------------------------------------------------
    // 12. ITEM MASTER & QUICK PRICE / NATURE EDITOR
    // --------------------------------------------------------------------------
    window.openQuickEditItem = (itemId) => {
        const item = cachedItems.find(i => i.id === itemId);
        if (!item) return;

        document.getElementById('edit_item_id').value = item.id;
        document.getElementById('edit_item_name').value = item.name;
        document.getElementById('edit_item_unit').value = item.unit;
        document.getElementById('edit_item_category').value = item.category;
        document.getElementById('edit_item_nature').value = item.item_nature || (item.is_perishable ? 'perishable' : 'non_perishable');
        document.getElementById('edit_item_cost').value = item.last_purchase_price || item.standard_cost || 0;
        document.getElementById('edit_item_reorder').value = item.reorder_level || 5;

        showModal('modal-quick-edit-item');
    };

    document.getElementById('form-quick-edit-item').addEventListener('submit', async (e) => {
        e.preventDefault();
        const itemId = document.getElementById('edit_item_id').value;
        const cost = parseFloat(document.getElementById('edit_item_cost').value) || 0;
        const nature = document.getElementById('edit_item_nature').value;

        const payload = {
            name: document.getElementById('edit_item_name').value.trim(),
            unit: document.getElementById('edit_item_unit').value.trim(),
            category: document.getElementById('edit_item_category').value,
            item_nature: nature,
            is_perishable: (nature === 'perishable'),
            standard_cost: cost,
            last_purchase_price: cost,
            reorder_level: parseFloat(document.getElementById('edit_item_reorder').value) || 5
        };

        const { error } = await supabase.from('items').update(payload).eq('id', itemId);
        if (error) {
            alert('Error updating commodity: ' + error.message);
        } else {
            alert('Item amendments and price updated successfully across the system!');
            hideModal('modal-quick-edit-item');
            await loadMasterMetadata();
            refreshAllViews();
        }
    });

    document.getElementById('form-create-item').addEventListener('submit', async (e) => {
        e.preventDefault();
        const nature = document.getElementById('new_item_nature').value;
        const scope = document.getElementById('new_item_scope').value;
        const activeDeptId = toValidUUID(document.getElementById('department_id').value) || cachedDepts.find(d => d.dept_code === currentUserDeptCode)?.id || null;
        const cost = parseFloat(document.getElementById('new_item_cost').value) || 0;

        const payload = {
            name: document.getElementById('new_item_name').value.trim(),
            unit: document.getElementById('new_item_unit').value.trim(),
            category: document.getElementById('new_item_category').value,
            item_nature: nature,
            is_perishable: (nature === 'perishable'),
            reorder_level: parseFloat(document.getElementById('new_item_reorder').value) || 5,
            standard_cost: cost,
            last_purchase_price: cost,
            department_id: (scope === 'DEPT') ? activeDeptId : null
        };

        const { data, error } = await supabase.from('items').insert([payload]).select().single();
        if (error) {
            alert('Error adding item: ' + error.message);
        } else {
            alert(`Item "${payload.name}" successfully created!`);
            document.getElementById('form-create-item').reset();
            hideModal('modal-new-item');
            await loadMasterMetadata();

            if (data && data.id) {
                document.getElementById('item_search_input').value = `${data.name} (${data.unit})`;
                applySelectedItemDetails(data);
            }
        }
    });

    // --------------------------------------------------------------------------
    // 13. DONORS DIRECTORY & EDITING (ISOLATED PER DEPARTMENT)
    // --------------------------------------------------------------------------
    function openDonorEditor(donorId = null) {
        document.getElementById('form-donor-editor').reset();
        document.getElementById('edit_donor_id').value = donorId || '';
        populateDropdowns();

        if (donorId) {
            const d = cachedDonors.find(donor => (donor.donor_id === donorId || donor.id === donorId));
            if (d) {
                document.getElementById('donor_full_name').value = d.donor_name || d.name || '';
                document.getElementById('donor_phone_number').value = d.phone_number || '';
                document.getElementById('donor_contact_info').value = d.contact_info || '';
                if (d.department_id) document.getElementById('donor_dept_id').value = d.department_id;
                document.getElementById('modal-donor-title').textContent = 'Edit Donor Details';
            }
        } else {
            document.getElementById('modal-donor-title').textContent = 'Register Department Donor';
        }
        showModal('modal-donor-editor');
    }

    document.getElementById('form-donor-editor').addEventListener('submit', async (e) => {
        e.preventDefault();
        const donorId = toValidUUID(document.getElementById('edit_donor_id').value);
        const deptId = (currentUserDeptCode !== 'AD001')
            ? cachedDepts.find(d => d.dept_code === currentUserDeptCode)?.id
            : toValidUUID(document.getElementById('donor_dept_id').value);

        const payload = {
            name: document.getElementById('donor_full_name').value.trim(),
            phone_number: document.getElementById('donor_phone_number').value.trim(),
            contact_info: document.getElementById('donor_contact_info').value.trim(),
            department_id: deptId
        };

        let result;
        if (donorId) {
            result = await supabase.from('donors').update(payload).eq('id', donorId);
        } else {
            result = await supabase.from('donors').insert([payload]).select().single();
        }

        if (result.error) {
            alert('Error saving donor: ' + result.error.message);
        } else {
            alert('Donor profile updated successfully!');
            hideModal('modal-donor-editor');
            await loadMasterMetadata();
            loadDonorsDirectory();

            if (!donorId && result.data) {
                document.getElementById('donor_search_input').value = `[${result.data.donor_code || 'DNR'}] ${result.data.name}`;
                document.getElementById('donor_id').value = result.data.id;
            }
        }
    });

    async function loadDonorsDirectory() {
        const tbody = document.getElementById('donors-table-body');
        const { data, error } = await supabase.from('donor_summary_view').select('*');
        if (error) {
            tbody.innerHTML = `<tr><td colspan="8" class="p-4 text-center text-red-500">Error: ${error.message}</td></tr>`;
            return;
        }

        cachedDonors = data || [];
        populateSearchableComboboxes();
        renderDonorsTable();
    }

    function renderDonorsTable() {
        const tbody = document.getElementById('donors-table-body');
        const search = document.getElementById('filter-donor-search').value.toLowerCase();
        const deptFilter = document.getElementById('filter-donors-dept').value;
        const sortBy = document.getElementById('sort-donor-activity').value;

        let filtered = cachedDonors.filter(d => {
            const name = (d.donor_name || d.name || '').toLowerCase();
            const code = (d.donor_code || '').toLowerCase();
            const phone = (d.phone_number || '').toLowerCase();
            const matchesSearch = !search || code.includes(search) || name.includes(search) || phone.includes(search);
            const matchesDept = deptFilter === 'ALL' || d.dept_code === deptFilter;
            return matchesSearch && matchesDept;
        });

        filtered.sort((a, b) => {
            const dateA = a.last_donation_date ? new Date(a.last_donation_date).getTime() : 0;
            const dateB = b.last_donation_date ? new Date(b.last_donation_date).getTime() : 0;
            if (sortBy === 'LATEST_FIRST') return dateB - dateA;
            if (sortBy === 'OLDEST_FIRST') return dateA - dateB;
            if (sortBy === 'NAME_ASC') return (a.donor_name || a.name || '').localeCompare(b.donor_name || b.name || '');
            return 0;
        });

        if (!filtered.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-gray-400">No donors found for this department.</td></tr>';
            return;
        }

        tbody.innerHTML = filtered.map(d => {
            const lastDate = d.last_donation_date
                ? new Date(d.last_donation_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                : '<span class="text-gray-400">No donations yet</span>';
            const donorIdVal = d.donor_id || d.id;

            return `
                <tr class="hover:bg-gray-50 border-b">
                    <td class="p-2.5 font-mono font-bold text-[#0b3b2c]">${d.donor_code || 'DNR'}</td>
                    <td class="p-2.5 font-bold text-gray-900">${d.donor_name || d.name}</td>
                    <td class="p-2.5 text-xs text-gray-600">${d.department_name || '—'}</td>
                    <td class="p-2.5 font-mono text-gray-700">${d.phone_number || '—'}</td>
                    <td class="p-2.5 text-gray-500">${d.contact_info || '—'}</td>
                    <td class="p-2.5 font-medium text-emerald-800">${lastDate}</td>
                    <td class="p-2.5 font-mono font-bold text-center">${d.total_donation_instances || 0}</td>
                    <td class="p-2.5 text-right">
                        <button onclick="window.triggerEditDonor('${donorIdVal}')" class="text-xs bg-gray-100 hover:bg-gray-200 px-2.5 py-1 rounded text-gray-700 font-semibold">Edit Details</button>
                    </td>
                </tr>
            `;
        }).join('');
    }

    window.triggerEditDonor = (id) => openDonorEditor(id);

    // --------------------------------------------------------------------------
    // 14. REPLENISHMENT LIST (ISOLATED PER DEPARTMENT; ADMIN SEES ALL + FILTER)
    // --------------------------------------------------------------------------
    async function loadReplenishmentList() {
        const tbody = document.getElementById('replenishment-table-body');
        const budgetElem = document.getElementById('total-market-budget');
        const deptFilter = document.getElementById('filter-replenish-dept').value;

        let query = supabase.from('replenishment_needed_view').select('*');
        if (currentUserDeptCode !== 'AD001') {
            query = query.eq('dept_code', currentUserDeptCode);
        } else if (deptFilter && deptFilter !== 'ALL') {
            query = query.eq('dept_code', deptFilter);
        }

        const { data, error } = await query;
        if (error) {
            tbody.innerHTML = `<tr><td colspan="8" class="text-center p-4 text-red-500">Error: ${error.message}</td></tr>`;
            return;
        }

        if (!data || !data.length) {
            tbody.innerHTML = `<tr><td colspan="8" class="text-center p-6 text-emerald-700 font-semibold">🎉 All items are adequately stocked! No replenishment required.</td></tr>`;
            budgetElem.textContent = 'Estimated Budget: KES 0.00';
            return;
        }

        let totalEst = 0;
        tbody.innerHTML = data.map(r => {
            totalEst += Number(r.estimated_cost || 0);
            const unitPrice = Number(r.effective_unit_price ?? r.standard_cost ?? 0);

            return `
                <tr class="hover:bg-amber-50/50 border-b">
                    <td class="p-2.5 font-bold text-gray-900">${r.item_name}</td>
                    <td class="p-2.5 text-xs text-gray-600">${r.department_name || ''}</td>
                    <td class="p-2.5 text-gray-500">${r.category}</td>
                    <td class="p-2.5 font-mono text-red-700 font-semibold">${Number(r.current_stock).toFixed(1)} ${r.unit}</td>
                    <td class="p-2.5 font-mono text-gray-600">${r.reorder_level} ${r.unit}</td>
                    <td class="p-2.5 font-mono font-black text-[#e85d04]">${Number(r.suggested_reorder_qty).toFixed(1)} ${r.unit}</td>
                    <td class="p-2.5 font-mono text-gray-700">KES ${unitPrice.toFixed(2)}</td>
                    <td class="p-2.5 text-right font-mono font-bold text-[#0b3b2c]">KES ${Number(r.estimated_cost).toFixed(2)}</td>
                </tr>
            `;
        }).join('');

        budgetElem.textContent = `Estimated Budget: KES ${totalEst.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`;
    }

    // --------------------------------------------------------------------------
    // 15. DEPARTMENT BALANCES (ISOLATED PER DEPT; ADMIN SEES ALL)
    // --------------------------------------------------------------------------
    async function loadStockBalances() {
        const tbody = document.getElementById('balances-table-body');
        let query = supabase.from('current_stock_balances').select('*').order('item_name');

        if (currentUserDeptCode !== 'AD001') {
            query = query.eq('dept_code', currentUserDeptCode);
            document.getElementById('stock-scope-desc').textContent = `Showing isolated inventory held by [${currentUserDeptCode}]`;
        } else {
            document.getElementById('stock-scope-desc').textContent = 'Admin Oversight: View all departments combined or filter individually';
        }

        const { data, error } = await query;
        if (error) {
            tbody.innerHTML = `<tr><td colspan="8" class="text-center p-4 text-red-500">Error: ${error.message}</td></tr>`;
            return;
        }

        cachedBalances = data || [];
        updateOrganizationValuation();
        renderStockBalancesTable();
    }

    async function updateOrganizationValuation() {
        if (currentUserDeptCode !== 'AD001') return;

        const { data: orgData } = await supabase.from('master_inventory_summary_view').select('*');
        if (!orgData) return;

        const totalItems = cachedItems.length || orgData.length;
        const ahTotal = cachedBalances.filter(b => b.dept_code === 'AH001').reduce((s, b) => s + Number(b.balance), 0);
        const deptTotal = orgData.reduce((sum, i) => sum + Number(i.departments_stock || 0), 0);
        const totalValuation = orgData.reduce((sum, i) => sum + Number(i.total_valuation_kes || 0), 0);

        document.getElementById('counter-total-items').textContent = totalItems;
        document.getElementById('counter-central-stock').textContent = ahTotal.toFixed(1);
        document.getElementById('counter-dept-stock').textContent = deptTotal.toFixed(1);
        document.getElementById('counter-total-valuation').textContent = `KES ${totalValuation.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`;
    }

    function renderStockBalancesTable() {
        const tbody = document.getElementById('balances-table-body');
        const search = document.getElementById('filter-stock-search').value.toLowerCase();
        const nature = document.getElementById('filter-stock-nature').value;
        const dept = document.getElementById('filter-stock-dept').value;
        const cat = document.getElementById('filter-stock-category').value;
        const health = document.getElementById('filter-stock-health').value;

        const filtered = cachedBalances.filter(r => {
            const matchesSearch = !search || r.item_name.toLowerCase().includes(search);
            const rNature = r.item_nature || (r.is_perishable ? 'perishable' : 'non_perishable');
            const matchesNature = nature === 'ALL' || rNature === nature;
            const matchesDept = dept === 'ALL' || r.dept_code === dept;
            const matchesCat = cat === 'ALL' || r.category === cat;

            const bal = Number(r.balance);
            let matchesHealth = true;
            if (health === 'IN_STOCK') matchesHealth = bal > 0;
            else if (health === 'LOW') matchesHealth = bal <= r.reorder_level;
            else if (health === 'OUT_OF_STOCK') matchesHealth = bal <= 0;
            else if (health === 'HEALTHY') matchesHealth = bal > r.reorder_level;

            return matchesSearch && matchesNature && matchesDept && matchesCat && matchesHealth;
        });

        if (!filtered.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-gray-400">No stock commodities match criteria.</td></tr>';
            return;
        }

        const isAdmin = currentUserDeptCode === 'AD001';

        tbody.innerHTML = filtered.map(r => {
            const bal = Number(r.balance);
            const isZero = bal <= 0;
            const isLow = bal <= r.reorder_level && bal > 0;
            const unitPrice = Number(r.standard_cost || 0);
            const totalValuation = Number(bal * unitPrice);
            const rNature = r.item_nature || (r.is_perishable ? 'perishable' : 'non_perishable');
            const expHtml = (rNature === 'perishable' && r.nearest_expiry)
                ? `<span class="block text-[10px] text-orange-700 font-mono mt-0.5">Exp: ${r.nearest_expiry}</span>`
                : '';

            return `
                <tr class="hover:bg-gray-50 border-b">
                    <td class="p-3">
                        <span class="font-semibold text-gray-900">${r.item_name}</span>
                        <span class="block text-[10px] uppercase text-gray-400 font-semibold">${rNature.replace('_', ' ')}</span>
                    </td>
                    <td class="p-3 text-xs text-gray-500">${r.category}</td>
                    <td class="p-3 text-xs font-medium text-[#0b3b2c]">${r.department_name}</td>
                    <td class="p-3 font-mono font-bold text-sm ${isZero ? 'text-red-700' : isLow ? 'text-orange-600' : 'text-[#0b3b2c]'}">
                        ${bal.toFixed(2)} <span class="text-xs font-normal text-gray-500">${r.unit}</span>
                    </td>
                    <td class="p-3 font-mono text-xs text-gray-700">KES ${unitPrice.toFixed(2)}</td>
                    <td class="p-3 font-mono text-xs font-bold text-gray-800">KES ${totalValuation.toLocaleString('en-KE', { minimumFractionDigits: 2 })}</td>
                    <td class="p-3">
                        <span class="px-2 py-0.5 rounded text-xs font-semibold ${
                            isZero ? 'bg-red-200 text-red-950 font-black' :
                            isLow ? 'bg-orange-100 text-orange-800' : 'bg-green-100 text-green-800'
                        }">
                            ${isZero ? '🔴 Out of Stock (0)' : isLow ? '⚠️ Low Stock' : '✓ Healthy'}
                        </span>
                        ${expHtml}
                    </td>
                    <td class="p-3 text-right space-x-1">
                        ${isAdmin ? `<button onclick="window.openQuickEditItem('${r.item_id}')" class="text-xs bg-gray-100 hover:bg-emerald-100 text-[#0b3b2c] font-bold px-2 py-1 rounded transition">✏️ Edit</button>` : ''}
                        ${isZero ? `<button onclick="window.quickRestockItem('${r.item_id}', '${r.dept_code}')" class="text-xs bg-[#0b3b2c] hover:bg-[#07281c] text-white px-2 py-1 rounded">➕ Restock</button>` : ''}
                    </td>
                </tr>
            `;
        }).join('');
    }

    window.quickRestockItem = (itemId, deptCode) => {
        document.querySelector('[data-tab="tab-move"]').click();
        document.getElementById('movement_type').value = 'Purchase';
        document.getElementById('movement_type').dispatchEvent(new Event('change'));

        const dept = cachedDepts.find(d => d.dept_code === deptCode);
        if (dept && currentUserDeptCode === 'AD001') {
            document.getElementById('department_id').value = dept.id;
        }

        const item = cachedItems.find(i => i.id === itemId);
        if (item) {
            document.getElementById('item_search_input').value = `${item.name} (${item.unit})`;
            applySelectedItemDetails(item);
        }
    };

    // --------------------------------------------------------------------------
    // 16. MOVEMENT LEDGER
    // --------------------------------------------------------------------------
    async function loadLedgerRecords() {
        const tbody = document.getElementById('ledger-table-body');

        let query = supabase.from('stock_movements')
            .select('*, items(name, unit, item_nature), departments!department_id(name, dept_code)')
            .order('created_at', { ascending: false })
            .limit(200);

        if (currentUserDeptCode !== 'AD001') {
            const dept = cachedDepts.find(d => d.dept_code === currentUserDeptCode);
            if (dept) query = query.eq('department_id', dept.id);
        }

        const { data, error } = await query;
        if (error) {
            tbody.innerHTML = `<tr><td colspan="8" class="text-center p-4 text-red-500">Error loading ledger: ${error.message}</td></tr>`;
            return;
        }

        cachedMovements = data || [];
        renderLedgerTable();
    }

    function renderLedgerTable() {
        const tbody = document.getElementById('ledger-table-body');
        const search = document.getElementById('filter-ledger-search').value.toLowerCase();
        const moveType = document.getElementById('filter-ledger-type').value;
        const natureFilter = document.getElementById('filter-ledger-nature').value;
        const dept = document.getElementById('filter-ledger-dept').value;
        const dateVal = document.getElementById('filter-ledger-date').value;

        const filtered = cachedMovements.filter(m => {
            const matchesSearch = !search ||
                (m.txn_code && m.txn_code.toLowerCase().includes(search)) ||
                (m.items?.name && m.items.name.toLowerCase().includes(search)) ||
                (m.performed_by_name && m.performed_by_name.toLowerCase().includes(search)) ||
                (m.book_genre && m.book_genre.toLowerCase().includes(search)) ||
                (m.book_code && m.book_code.toLowerCase().includes(search)) ||
                (m.reason && m.reason.toLowerCase().includes(search));

            let matchesType = true;
            if (moveType === 'Donation') matchesType = (m.movement_type || '').startsWith('Donation');
            else if (moveType !== 'ALL') matchesType = m.movement_type === moveType;

            const matchesNature = natureFilter === 'ALL' || m.items?.item_nature === natureFilter;
            const matchesDept = dept === 'ALL' || m.departments?.dept_code === dept;
            const matchesDate = !dateVal || m.created_at.startsWith(dateVal);

            return matchesSearch && matchesType && matchesNature && matchesDept && matchesDate;
        });

        if (!filtered.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-gray-400">No ledger records match filters.</td></tr>';
            return;
        }

        tbody.innerHTML = filtered.map(m => {
            const dateStr = new Date(m.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });
            const isIn = m.direction === 'In';
            const costStr = Number(m.total_cost || (m.quantity * (m.unit_price || 0))).toLocaleString('en-KE', { minimumFractionDigits: 2 });

            const extra = [];
            if (m.reason) extra.push(m.reason);
            if (m.expiry_date) extra.push(`Exp: ${m.expiry_date}`);
            if (m.book_genre) extra.push(`Genre: ${m.book_genre}`);
            if (m.book_code) extra.push(`Code: ${m.book_code}`);
            if (m.people_count) extra.push(`${m.people_count} people`);

            return `
                <tr class="hover:bg-gray-50 border-b">
                    <td class="p-2.5 font-mono font-bold text-gray-700">${m.txn_code || '—'}</td>
                    <td class="p-2.5 text-gray-500 whitespace-nowrap">${dateStr}</td>
                    <td class="p-2.5">
                        <span class="px-2 py-0.5 rounded text-xs font-semibold ${
                            m.movement_type === 'Top-up' ? 'bg-orange-100 text-orange-800' :
                            isIn ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-800'
                        }">
                            ${m.movement_type}
                        </span>
                    </td>
                    <td class="p-2.5 font-bold">${m.items?.name || 'Item'}</td>
                    <td class="p-2.5 text-xs text-gray-600">${m.departments?.name || '—'}</td>
                    <td class="p-2.5 font-mono font-bold">
                        <span class="${isIn ? 'text-emerald-700' : 'text-red-700'}">
                            ${isIn ? '▲' : '▼'} ${Math.abs(m.quantity)} ${m.items?.unit || ''}
                        </span>
                        <span class="block text-[10px] text-gray-500 font-normal">KES ${costStr}</span>
                    </td>
                    <td class="p-2.5 text-xs text-gray-700">${extra.join(' · ') || '—'}</td>
                    <td class="p-2.5 text-xs text-gray-700 font-medium">
                        ${m.performed_by_name} <br>
                        <span class="text-gray-400 font-mono text-[10px]">${m.performed_by_dept || ''}</span>
                    </td>
                </tr>
            `;
        }).join('');
    }

    // --------------------------------------------------------------------------
    // 17. DONATION REGISTER (ISOLATED PER DEPT; ADMIN SEES ALL)
    // --------------------------------------------------------------------------
    async function loadDonationRegister() {
        const tbody = document.getElementById('donations-table-body');
        let query = supabase.from('donation_register_view').select('*').order('date_received', { ascending: false });

        if (currentUserDeptCode !== 'AD001') {
            query = query.eq('dept_code', currentUserDeptCode);
        }

        const { data, error } = await query;
        if (error) {
            tbody.innerHTML = `<tr><td colspan="8" class="text-center p-4 text-red-500">Error: ${error.message}</td></tr>`;
            return;
        }

        cachedDonations = data || [];
        renderDonationsTable();
    }

    function renderDonationsTable() {
        const tbody = document.getElementById('donations-table-body');
        const search = document.getElementById('filter-donations-search').value.toLowerCase();
        const deptFilter = document.getElementById('filter-donations-dept').value;
        const intent = document.getElementById('filter-donations-intent').value;
        const status = document.getElementById('filter-donations-status').value;

        const filtered = cachedDonations.filter(d => {
            const matchesSearch = !search ||
                (d.donation_ref || '').toLowerCase().includes(search) ||
                (d.donor_name || '').toLowerCase().includes(search) ||
                (d.item_name || '').toLowerCase().includes(search);

            const matchesDept = deptFilter === 'ALL' || d.dept_code === deptFilter;
            const matchesIntent = intent === 'ALL' || (intent === 'Unrestricted' ? d.donor_intent === 'Unrestricted' : d.donor_intent !== 'Unrestricted');
            const hasRemaining = Number(d.remaining_balance) > 0;
            const matchesStatus = status === 'ALL' || (status === 'AVAILABLE' ? hasRemaining : !hasRemaining);

            return matchesSearch && matchesDept && matchesIntent && matchesStatus;
        });

        if (!filtered.length) {
            tbody.innerHTML = '<tr><td colspan="8" class="text-center p-6 text-gray-400">No donations match filters.</td></tr>';
            return;
        }

        tbody.innerHTML = filtered.map(d => `
            <tr class="hover:bg-gray-50 border-b">
                <td class="p-2.5 font-mono font-bold text-orange-950">${d.donation_ref}</td>
                <td class="p-2.5 text-xs text-gray-600">${d.department_name || d.dept_code}</td>
                <td class="p-2.5 font-medium">${d.donor_name}</td>
                <td class="p-2.5 font-semibold">${d.item_name}</td>
                <td class="p-2.5 text-xs">
                    <span class="font-semibold ${d.donor_intent === 'Unrestricted' ? 'text-emerald-700' : 'text-blue-700'}">${d.donor_intent}</span>
                    <span class="px-1.5 py-0.5 ml-1 rounded bg-gray-100">${d.item_condition || 'Good'}</span>
                </td>
                <td class="p-2.5 font-mono text-green-700">${Number(d.total_received).toFixed(1)} ${d.unit}</td>
                <td class="p-2.5 font-mono text-red-700">${Number(d.total_used).toFixed(1)} ${d.unit}</td>
                <td class="p-2.5 font-mono font-bold text-[#0b3b2c]">${Number(d.remaining_balance).toFixed(1)} ${d.unit}</td>
            </tr>
        `).join('');
    }

    // --------------------------------------------------------------------------
    // 18. STAFF ACCOUNTS (ADMIN ONLY)
    // --------------------------------------------------------------------------
    async function loadStaffAccounts() {
        if (currentUserDeptCode !== 'AD001') return;

        const tbody = document.getElementById('staff-table-body');
        const { data, error } = await supabase.from('staff_profiles').select('*').order('dept_code');

        if (error) {
            tbody.innerHTML = `<tr><td colspan="6" class="p-4 text-center text-red-500">Error: ${error.message}</td></tr>`;
            return;
        }

        cachedStaff = data || [];
        tbody.innerHTML = cachedStaff.map(s => `
            <tr class="hover:bg-gray-50 border-b">
                <td class="p-2.5 font-mono font-bold text-emerald-950">${s.dept_code}</td>
                <td class="p-2.5 font-semibold text-gray-800">${s.staff_name}</td>
                <td class="p-2.5 text-gray-600 font-mono">${s.email}</td>
                <td class="p-2.5"><span class="px-2 py-0.5 rounded text-xs bg-gray-100 font-medium">${s.role}</span></td>
                <td class="p-2.5">
                    <span class="px-2 py-0.5 rounded text-xs font-semibold ${s.is_active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}">
                        ${s.is_active ? 'Active' : 'Inactive'}
                    </span>
                </td>
                <td class="p-2.5 text-right space-x-1">
                    <button onclick="window.triggerEditStaff('${s.id}')" class="text-xs bg-gray-100 hover:bg-gray-200 px-2 py-1 rounded text-gray-700 font-semibold">Edit</button>
                    <button onclick="window.triggerToggleStaff('${s.id}', ${s.is_active})" class="text-xs ${s.is_active ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-green-50 text-green-600 hover:bg-green-100'} px-2 py-1 rounded font-semibold">
                        ${s.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                </td>
            </tr>
        `).join('');
    }

    document.getElementById('form-create-staff').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
            staff_name: document.getElementById('new_staff_name').value.trim(),
            dept_code: document.getElementById('new_staff_dept').value,
            role: document.getElementById('new_staff_role').value,
            email: document.getElementById('new_staff_email').value.trim().toLowerCase(),
            is_active: true
        };

        const { error } = await supabase.from('staff_profiles').insert([payload]);
        if (error) alert('Error creating staff: ' + error.message);
        else {
            alert('Staff member registered successfully!');
            document.getElementById('form-create-staff').reset();
            hideModal('modal-new-staff');
            loadStaffAccounts();
        }
    });

    window.triggerEditStaff = (staffId) => {
        const staff = cachedStaff.find(s => s.id === staffId);
        if (!staff) return;
        document.getElementById('edit_staff_id').value = staff.id;
        document.getElementById('edit_staff_name').value = staff.staff_name;
        document.getElementById('edit_staff_dept').value = staff.dept_code;
        document.getElementById('edit_staff_role').value = staff.role;
        document.getElementById('edit_staff_active').checked = staff.is_active;
        showModal('modal-edit-staff');
    };

    window.triggerToggleStaff = async (staffId, currentStatus) => {
        if (!confirm(`Are you sure you want to ${currentStatus ? 'deactivate' : 'activate'} this account?`)) return;
        const { error } = await supabase.from('staff_profiles').update({ is_active: !currentStatus }).eq('id', staffId);
        if (error) alert('Error updating status: ' + error.message);
        else loadStaffAccounts();
    };

    document.getElementById('form-edit-staff').addEventListener('submit', async (e) => {
        e.preventDefault();
        const staffId = document.getElementById('edit_staff_id').value;
        const payload = {
            staff_name: document.getElementById('edit_staff_name').value.trim(),
            dept_code: document.getElementById('edit_staff_dept').value,
            role: document.getElementById('edit_staff_role').value,
            is_active: document.getElementById('edit_staff_active').checked,
            updated_at: new Date().toISOString()
        };

        const { error } = await supabase.from('staff_profiles').update(payload).eq('id', staffId);
        if (error) alert('Error updating staff: ' + error.message);
        else {
            alert('Staff details updated successfully!');
            hideModal('modal-edit-staff');
            loadStaffAccounts();
        }
    });

    // --------------------------------------------------------------------------
    // 19. FILTERS & REFRESH
    // --------------------------------------------------------------------------
    function setupFilters() {
        ['filter-stock-search', 'filter-stock-nature', 'filter-stock-category', 'filter-stock-dept', 'filter-stock-health'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('input', renderStockBalancesTable);
        });

        ['filter-ledger-search', 'filter-ledger-type', 'filter-ledger-nature', 'filter-ledger-dept', 'filter-ledger-date'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('input', renderLedgerTable);
        });

        ['filter-donations-search', 'filter-donations-dept', 'filter-donations-intent', 'filter-donations-status'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('input', renderDonationsTable);
        });

        ['filter-donor-search', 'filter-donors-dept', 'sort-donor-activity'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('input', renderDonorsTable);
        });

        ['filter-assets-search', 'filter-assets-status', 'filter-assets-dept', 'filter-assets-condition'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('input', renderAssetsTable);
        });

        const repDept = document.getElementById('filter-replenish-dept');
        if (repDept) repDept.addEventListener('change', loadReplenishmentList);

        ['filter-requests-dept', 'filter-requests-status'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('change', renderRequisitionsTable);
        });
    }

    function refreshAllViews() {
        loadActionCentre();
        loadStockBalances();
        loadLedgerRecords();
        loadRequisitions();
        loadReplenishmentList();
        loadAssets();
        loadDonationRegister();
        loadDonorsDirectory();
        if (currentUserDeptCode === 'AD001') {
            loadStaffAccounts();
        }
    }

    // --------------------------------------------------------------------------
    // 20. CSV EXPORTS (RESPECTING ISOLATION & ADMIN FILTERS)
    // --------------------------------------------------------------------------
    function downloadCSV(csvContent, fileName) {
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute('download', fileName);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    document.getElementById('btn-export-donors').addEventListener('click', async () => {
        const deptFilter = document.getElementById('filter-donors-dept').value;
        let query = supabase.from('donor_summary_view').select('*').order('last_donation_date', { ascending: false });
        if (currentUserDeptCode !== 'AD001') query = query.eq('dept_code', currentUserDeptCode);
        else if (deptFilter && deptFilter !== 'ALL') query = query.eq('dept_code', deptFilter);

        const { data } = await query;
        if (!data || !data.length) return alert('No donors to export.');

        let csv = 'Donor Code,Donor Name,Department,Phone Number,Contact Details,Last Active Donation Date,Total Donations Given\n';
        data.forEach(d => {
            csv += `"${d.donor_code || ''}","${(d.donor_name || d.name || '').replace(/"/g, '""')}","${d.department_name || ''}","${d.phone_number || ''}","${(d.contact_info || '').replace(/"/g, '""')}","${d.last_donation_date || 'No Donations'}","${d.total_donation_instances || 0}"\n`;
        });
        downloadCSV(csv, `Amys_House_Donors_${currentUserDeptCode}_${new Date().toISOString().slice(0, 10)}.csv`);
    });

    document.getElementById('btn-export-replenish').addEventListener('click', async () => {
        const deptFilter = document.getElementById('filter-replenish-dept').value;
        let query = supabase.from('replenishment_needed_view').select('*');
        if (currentUserDeptCode !== 'AD001') query = query.eq('dept_code', currentUserDeptCode);
        else if (deptFilter && deptFilter !== 'ALL') query = query.eq('dept_code', deptFilter);

        const { data } = await query;
        if (!data || !data.length) return alert('No replenishment items to export.');

        let csv = 'Item Name,Department,Category,Current Stock,Reorder Level,Recommended Buy Qty,Unit,Procurement Channel,Unit Cost (KES),Total Estimated Budget (KES)\n';
        data.forEach(r => {
            const unitPrice = Number(r.effective_unit_price ?? r.standard_cost ?? 0);
            csv += `"${(r.item_name || '').replace(/"/g, '""')}","${r.department_name || ''}","${r.category}",${r.current_stock},${r.reorder_level},${r.suggested_reorder_qty},"${r.unit}","${r.procurement_source || 'Purchase at Market'}",${unitPrice},${r.estimated_cost}\n`;
        });
        downloadCSV(csv, `Amys_House_Replenishment_${currentUserDeptCode}_${new Date().toISOString().slice(0, 10)}.csv`);
    });

    document.getElementById('btn-export-stock').addEventListener('click', async () => {
        const deptFilter = document.getElementById('filter-stock-dept').value;
        let query = supabase.from('current_stock_balances').select('*').order('item_name');
        if (currentUserDeptCode !== 'AD001') query = query.eq('dept_code', currentUserDeptCode);
        else if (deptFilter && deptFilter !== 'ALL') query = query.eq('dept_code', deptFilter);

        const { data } = await query;
        if (!data || !data.length) return alert('No stock data to export.');

        let csv = 'Item Name,Nature,Category,Department,Balance,Unit,Reorder Level,Unit Cost,Valuation (KES),Nearest Expiry\n';
        data.forEach(r => {
            const unitCost = Number(r.standard_cost || 0);
            const val = Number(r.balance * unitCost);
            csv += `"${(r.item_name || '').replace(/"/g, '""')}","${r.item_nature || ''}","${r.category}","${r.department_name}",${r.balance},"${r.unit}",${r.reorder_level},${unitCost},${val},"${r.nearest_expiry || ''}"\n`;
        });
        downloadCSV(csv, `Amys_House_Balances_${currentUserDeptCode}_${new Date().toISOString().slice(0, 10)}.csv`);
    });

    document.getElementById('btn-export-ledger').addEventListener('click', async () => {
        const deptFilter = document.getElementById('filter-ledger-dept').value;
        let query = supabase.from('stock_movements').select('*, items(name, unit), departments!department_id(name, dept_code)').order('created_at', { ascending: false });
        if (currentUserDeptCode !== 'AD001') {
            const dept = cachedDepts.find(d => d.dept_code === currentUserDeptCode);
            if (dept) query = query.eq('department_id', dept.id);
        } else if (deptFilter && deptFilter !== 'ALL') {
            const dept = cachedDepts.find(d => d.dept_code === deptFilter);
            if (dept) query = query.eq('department_id', dept.id);
        }

        const { data } = await query;
        if (!data || !data.length) return alert('No movements to export.');

        let csv = 'Txn Code,Timestamp,Movement Type,Direction,Item,Quantity,Unit,Unit Price,Total Cost,Department,Expiry Date,Book Genre,Book Code,Reason,Operator Name,Operator Dept\n';
        data.forEach(m => {
            const tot = Number(m.total_cost || (m.quantity * (m.unit_price || 0)));
            csv += `"${m.txn_code || ''}","${m.created_at}","${m.movement_type}","${m.direction}","${(m.items?.name || '').replace(/"/g, '""')}",${m.quantity},"${m.items?.unit || ''}",${m.unit_price || 0},${tot},"${m.departments?.name || ''}","${m.expiry_date || ''}","${m.book_genre || ''}","${m.book_code || ''}","${(m.reason || '').replace(/"/g, '""')}","${(m.performed_by_name || '').replace(/"/g, '""')}","${m.performed_by_dept || ''}"\n`;
        });
        downloadCSV(csv, `Amys_House_Ledger_${currentUserDeptCode}_${new Date().toISOString().slice(0, 10)}.csv`);
    });

    document.getElementById('btn-export-donations').addEventListener('click', async () => {
        const deptFilter = document.getElementById('filter-donations-dept').value;
        let query = supabase.from('donation_register_view').select('*');
        if (currentUserDeptCode !== 'AD001') query = query.eq('dept_code', currentUserDeptCode);
        else if (deptFilter && deptFilter !== 'ALL') query = query.eq('dept_code', deptFilter);

        const { data } = await query;
        if (!data || !data.length) return alert('No donations to export.');

        let csv = 'Ref No,Department,Donor,Item,Intent,Condition,Total Received,Total Used,Remaining,Unit\n';
        data.forEach(d => {
            csv += `"${d.donation_ref}","${d.department_name || ''}","${(d.donor_name || '').replace(/"/g, '""')}","${(d.item_name || '').replace(/"/g, '""')}","${d.donor_intent}","${d.item_condition}",${d.total_received},${d.total_used},${d.remaining_balance},"${d.unit}"\n`;
        });
        downloadCSV(csv, `Amys_House_Donations_${currentUserDeptCode}_${new Date().toISOString().slice(0, 10)}.csv`);
    });

    document.getElementById('btn-export-assets').addEventListener('click', async () => {
        const deptFilter = document.getElementById('filter-assets-dept').value;
        let query = supabase.from('assets').select('*, departments(name, dept_code)');
        if (currentUserDeptCode !== 'AD001') {
            const dept = cachedDepts.find(d => d.dept_code === currentUserDeptCode);
            if (dept) query = query.eq('department_id', dept.id);
        } else if (deptFilter && deptFilter !== 'ALL') {
            const dept = cachedDepts.find(d => d.dept_code === deptFilter);
            if (dept) query = query.eq('department_id', dept.id);
        }

        const { data } = await query;
        if (!data || !data.length) return alert('No assets to export.');

        let csv = 'Serial Tag,Asset Name,Department,Status,Custodian,Issued To,Issued Date,Return Condition,Penalty Status,Penalty Amount (KES),Waived By,Waiver Notes\n';
        data.forEach(a => {
            csv += `"${a.tag_or_serial || ''}","${(a.item_name || '').replace(/"/g, '""')}","${a.departments?.name || ''}","${a.status}","${a.custodian || ''}","${a.issued_to || ''}","${a.issued_date || ''}","${a.return_condition || ''}","${a.penalty_status || ''}","${a.penalty_amount || 0}","${a.waived_by_name || ''}","${(a.waiver_notes || '').replace(/"/g, '""')}"\n`;
        });
        downloadCSV(csv, `Amys_House_Assets_${currentUserDeptCode}_${new Date().toISOString().slice(0, 10)}.csv`);
    });

    // --------------------------------------------------------------------------
    // 21. NETWORK STATUS MONITOR
    // --------------------------------------------------------------------------
    const syncStatus = document.getElementById('sync-status');
    window.addEventListener('online', () => {
        syncStatus.innerHTML = '<span class="w-2 h-2 rounded-full bg-emerald-400"></span> Online';
        syncStatus.className = 'bg-emerald-800 border border-emerald-600 px-2.5 py-1 rounded-full text-emerald-100 flex items-center gap-1.5';
    });
    window.addEventListener('offline', () => {
        syncStatus.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-400"></span> Offline (Cached)';
        syncStatus.className = 'bg-amber-800 border border-amber-600 px-2.5 py-1 rounded-full text-amber-100 flex items-center gap-1.5';
    });
});
