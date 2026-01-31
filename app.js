const appStateKey = 'franchiseAnalyzerState';

let appState = {
    selectedBranchId: null,
    branches: [],
    centralCosts: {},
    globalSettings: {
        month: new Date().getMonth(),
        year: new Date().getFullYear(),
        viewMode: 'actual' // 'actual' or 'budget'
    },
    savedScenarios: [], // Added for Phase 3
    cloudConfig: {
        url: '',
        key: '',
        userId: '',
        enabled: false
    }
};

let fileHandle = null;
let branchToDeleteId = null;

const branchInputIds = [
    // Costos Variables
    'cmv-mensual', 'comisiones-totales', 'costos-pos-totales',
    'impuesto-debito-total', 'impuesto-credito-total', 'packaging-total',
    'tasa-seguridad-higiene', 'tasa-publicidad', 'promociones-total', 'descuentos-total', 'comision-tarjetas', 'iibb', 'mantenimiento-local',
    'otros-variables-total',
    // Costos Fijos
    'alquiler-local', 'sueldos', 'cargas-sociales',
    'electricidad', 'gas', 'agua', 'internet', 'telefonia',
    'seguros', 'abl', 'abono-sistema', 'mantenimiento-cuenta', 'honorarios-sucursal', 'royalty-sucursal', 'marketing-publicidad-sucursal', 'otros-cf',
    // Ingresos
    'facturacion-mensual', 'cantidad-tickets', 'unidades-vendidas',
    // Stock
    'inv-inicial', 'compras-mes', 'inv-final',
    // --- NUEVOS CAMPOS RETAIL ---
    // Aging de Inventario
    'stock-0-30', 'stock-31-60', 'stock-61-90', 'stock-90-plus',
    // Métricas de Conversión
    'trafico-clientes', 'devoluciones',
    // Mix de Ventas
    'venta-mujer', 'venta-hombre', 'venta-accesorios', 'venta-calzado',
    // Shrinkage
    'shrinkage-monto',
    // Benchmark y Eficiencia
    'metros-cuadrados', 'cantidad-empleados', 'horas-trabajadas'
];

const centralInputIds = []; // Reserved for future use
let currentCalculatedData = {};

// --- Business Cycle Logic ---
const getBusinessCycleInfo = () => {
    const monthSelect = document.getElementById('report-month-select');
    const monthIndex = parseInt(monthSelect.value, 10);
    const monthName = monthSelect.options[monthIndex].text;
    const year = document.getElementById('report-year-input').value || new Date().getFullYear();

    let cycle = "";
    let context = "";

    // Kevingston Specific Cycles
    if ([1, 2, 3, 4, 5].includes(monthIndex)) {
        cycle = "Temporada Otoño-Invierno (Compra/Venta)";
        context = `Período de ingresos de mercadería de invierno. Junio es un hito crítico (Día del Padre), representando históricamente el 15% de la facturación anual.`;
    } else if ([6, 7, 8].includes(monthIndex)) {
        cycle = "Liquidación Invierno (SALE)";
        context = `Período de liquidación de stock de invierno (Julio a Septiembre). El margen puede verse afectado por ofertas puntuales para ganar liquidez.`;
    } else if ([7, 8, 9, 10, 11].includes(monthIndex)) {
        cycle = "Temporada Primavera-Verano (Compra/Venta)";
        context = `Período de ingresos de mercadería de verano. Diciembre es el mes más fuerte del año (Navidad/Reyes), representando entre el 20% y 25% de la facturación anual.`;
    } else {
        cycle = "Liquidación Verano (SALE)";
        context = `Período de liquidación de stock de verano (Enero a Marzo). Foco en rotación de inventario para preparar la nueva temporada de invierno.`;
    }

    return { monthIndex, monthName, year, cycle, context };
};

// --- Database Logic (File System Access API) ---
const saveToDatabase = async () => {
    if (!fileHandle) return;
    try {
        const writable = await fileHandle.createWritable();
        const dataToSave = {
            version: "1.0",
            lastUpdated: new Date().toISOString(),
            user: "OneDriveUser",
            appState: appState
        };
        await writable.write(JSON.stringify(dataToSave, null, 2));
        await writable.close();
        console.log("Database saved successfully to file.");
    } catch (error) {
        console.error("Error saving to database file:", error);
        alert("Error al guardar en base de datos local. Verifica permisos.");
    }
};

const updateDbStatus = (fileName, isVerified) => {
    const statusEl = document.getElementById('db-connection-status');
    if (statusEl) {
        statusEl.textContent = `Conectado a: ${fileName}`;
        statusEl.style.color = isVerified ? 'green' : 'orange';
    }
};

// --- State and UI Sync ---
const saveState = async () => {
    localStorage.setItem('profitabilityAnalysisState', JSON.stringify(appState));
    if (fileHandle) {
        await saveToDatabase();
    }
    // Added for Cloud Sync
    if (typeof supabaseClient !== 'undefined' && supabaseClient && appState.cloudConfig && appState.cloudConfig.enabled) {
        saveToSupabase();
    }
    const statusEl = document.getElementById('save-status');
    if (statusEl) {
        statusEl.textContent = 'Guardado automáticamente...';
        statusEl.classList.remove('opacity-0');
        clearTimeout(window.saveTimeout);
        window.saveTimeout = setTimeout(() => {
            statusEl.classList.add('opacity-0');
            statusEl.textContent = '';
        }, 2000);
    }
};

const loadState = () => {
    console.log("Starting loadState...");
    try {
        const savedState = localStorage.getItem('profitabilityAnalysisState');
        if (savedState) {
            try {
                appState = JSON.parse(savedState);
            } catch (e) {
                console.error("Error parsing saved state:", e);
                alert("Error al leer datos guardados. Se reiniciarán los datos por seguridad.");
                localStorage.removeItem('profitabilityAnalysisState');
                location.reload();
                return;
            }

            try {
                // UI Initialization and Rendering
                document.getElementById('branch-list').innerHTML = ''; // Clear list
                appState.branches.forEach(branch => {
                    const branchEl = createBranchElement(branch.id, branch.name);
                    document.getElementById('branch-list').appendChild(branchEl);
                });

                centralInputIds.forEach(id => {
                    const input = document.getElementById(id);
                    if (input && appState.centralCosts[id] !== undefined) {
                        input.value = formatNumberForInput(appState.centralCosts[id]);
                        formatInputValue(input);
                    }
                });

                document.getElementById('report-month-select').value = appState.globalSettings.month;
                document.getElementById('report-year-input').value = appState.globalSettings.year;

                if (appState.branches.length > 0) {
                    addConsolidatedView();
                }

                const lastSelectedId = appState.selectedBranchId;
                const branchExists = appState.branches.some(b => b.id === lastSelectedId);
                const consolidatedExists = document.getElementById('branch-consolidated');

                if (lastSelectedId === 'consolidated' && consolidatedExists) {
                    selectBranch('consolidated');
                } else if (lastSelectedId && branchExists) {
                    selectBranch(lastSelectedId);
                } else if (appState.branches.length > 0) {
                    selectBranch(appState.branches[0].id); // Fallback a la primera
                } else if (consolidatedExists) {
                    selectBranch('consolidated');
                }
                renderScenarios();

                if (appState.cloudConfig) {
                    document.getElementById('supabase-url').value = appState.cloudConfig.url || '';
                    document.getElementById('supabase-key').value = appState.cloudConfig.key || '';
                    document.getElementById('supabase-user-id').value = appState.cloudConfig.userId || '';
                    if (appState.cloudConfig.enabled) {
                        setTimeout(() => initSupabase(), 500); // Small delay to ensure everything is ready
                    }
                }
            } catch (renderError) {
                console.error("Error al renderizar UI inicial:", renderError);
                alert("Hubo un problema al cargar algunos gráficos o vistas, pero tus datos están seguros.");
            }
        } else {
            addBranch('Sucursal Principal');
        }
    } catch (error) {
        console.error("Error CRÍTICO en loadState:", error);
        alert(`Error al cargar datos:\n${error.message}\n\nLos datos parecen corruptos. Haz click en 'Aceptar' para borrarlos e intentar iniciar limpio.`);
        localStorage.removeItem('profitabilityAnalysisState');
        alert("Datos borrados. Por favor recarga la página manualmente (F5) una vez.");
    }
};

const updateDataFromUI = () => {
    const newMonth = document.getElementById('report-month-select').value;
    const newYear = document.getElementById('report-year-input').value;

    // Save current data to the current month/year before changing
    if (appState.selectedBranchId && appState.selectedBranchId !== 'consolidated') {
        const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
        if (branch) {
            // Get current data from UI
            const currentData = {};
            branchInputIds.forEach(id => {
                const input = document.getElementById(id);
                if (input) {
                    currentData[id] = parseFormattedNumber(input.value);
                }
            });

            // Update the working month data
            if (appState.globalSettings.viewMode === 'budget') {
                branch.budgetData = branch.budgetData || {};
                branch.budgetData = currentData;
            } else {
                branch.data = currentData;
            }
        }
    }

    // Update global settings
    appState.globalSettings.month = newMonth;
    appState.globalSettings.year = newYear;

    appState.centralCosts = {};
    centralInputIds.forEach(id => {
        appState.centralCosts[id] = parseFormattedNumber(document.getElementById(id).value);
    });
};

const updateUIFromData = () => {
    let data = {};
    if (appState.selectedBranchId === 'consolidated') {
        data = {};
        document.getElementById('summary-title').textContent = "Resumen Consolidado (Total)";
        document.getElementById('pe-money-label').textContent = "PE Consolidado (Facturación)";
        document.getElementById('profit-label').textContent = "Utilidad NETA (U/P)";
        toggleBranchInputs(true);
    } else {
        const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
        if (branch) {
            // Get current selected month/year
            const selectedMonth = appState.globalSettings.month;
            const selectedYear = appState.globalSettings.year;

            const isBudget = appState.globalSettings.viewMode === 'budget';

            // Try to load data from history for this month/year (Only for Actual)
            if (!isBudget && branch.history && branch.history.length > 0) {
                const historyEntry = branch.history.find(h =>
                    h.month == selectedMonth && h.year == selectedYear
                );

                if (historyEntry && historyEntry.data) {
                    data = historyEntry.data;
                } else {
                    data = branch.data || {};
                }
            } else {
                data = isBudget ? (branch.budgetData || {}) : (branch.data || {});
            }

            document.getElementById('summary-title').textContent = `${isBudget ? '[PRESUPUESTO] ' : ''}Resumen: ${branch.name}`;
            document.body.classList.toggle('budget-mode', isBudget);
            document.getElementById('pe-money-label').textContent = "Punto de Equilibrio (Facturación)";
            document.getElementById('profit-label').textContent = "Utilidad / Pérdida (U/P)";
            toggleBranchInputs(false);
        }
    }

    branchInputIds.forEach(id => {
        const input = document.getElementById(id);
        if (!input) return;
        input.value = formatNumberForInput(data[id]);
        formatInputValue(input);
    });

    document.querySelectorAll('.branch-item').forEach(el => {
        el.classList.remove('active');
        if (el.dataset.id === appState.selectedBranchId) {
            el.classList.add('active');
        }
    });

    const compareBtn = document.getElementById('main-compare-btn');
    if (compareBtn) compareBtn.style.display = appState.branches.length > 1 ? 'block' : 'none';
};

const toggleBranchInputs = (disabled) => {
    branchInputIds.forEach(id => {
        const input = document.getElementById(id);
        if (input) input.disabled = disabled;
    });
    const dataCards = document.getElementById('data-cards-container');
    if (appState.selectedBranchId === 'consolidated') {
        dataCards.querySelectorAll('.card').forEach(card => {
            if (card.id !== 'central-costs-card') {
                card.style.display = 'none';
            }
        });
    } else {
        dataCards.querySelectorAll('.card').forEach(card => {
            card.style.display = 'block';
        });
    }
};

const updateAndSave = () => {
    updateDataFromUI();
    calculateAndDisplay();
    saveState();
};

// Handle month/year change events
const handleMonthYearChange = () => {
    // First, save the current UI data to the OLD month/year (before we update globalSettings)
    if (appState.selectedBranchId && appState.selectedBranchId !== 'consolidated') {
        const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
        if (branch) {
            // Save current UI data to branch.data (it will be associated with the OLD month)
            const currentData = {};
            branchInputIds.forEach(id => {
                const input = document.getElementById(id);
                if (input) {
                    currentData[id] = parseFormattedNumber(input.value);
                }
            });
            branch.data = currentData;
        }
    }

    // Now update the global settings to the new month/year
    appState.globalSettings.month = document.getElementById('report-month-select').value;
    appState.globalSettings.year = document.getElementById('report-year-input').value;

    // Reload UI with data from the new month (from history if it exists)
    updateUIFromData();
    calculateAndDisplay();
    saveState();
};

// --- Branch Management ---
const createBranchElement = (id, name) => {
    const el = document.createElement('div');
    el.className = 'branch-item';
    el.dataset.id = id;
    const nameEl = document.createElement('span');
    nameEl.className = 'branch-name';
    nameEl.textContent = name;
    nameEl.onclick = () => selectBranch(id);
    const deleteEl = document.createElement('span');
    deleteEl.className = 'branch-delete';
    deleteEl.innerHTML = '&times;';
    deleteEl.onclick = (e) => {
        e.stopPropagation();
        deleteBranch(id);
    };
    el.appendChild(nameEl);
    el.appendChild(deleteEl);
    return el;
};

const addBranch = (defaultName = '') => {
    const nameInput = document.getElementById('new-branch-name');
    const name = defaultName || nameInput.value.trim();
    if (name) {
        const id = 'branch_' + new Date().getTime();
        const newBranch = { id, name, data: {}, budgetData: {}, history: [] }; // Added budgetData
        appState.branches.push(newBranch);
        const branchEl = createBranchElement(id, name);
        document.getElementById('branch-list').appendChild(branchEl);
        if (nameInput) nameInput.value = '';
        selectBranch(id);
        if (appState.branches.length === 1) {
            addConsolidatedView();
        }
        updateAndSave();
    }
};

const addConsolidatedView = () => {
    if (document.getElementById('branch-consolidated')) return;
    const el = document.createElement('div');
    el.className = 'branch-item';
    el.id = 'branch-consolidated';
    el.dataset.id = 'consolidated';
    const nameEl = document.createElement('span');
    nameEl.className = 'branch-name';
    nameEl.textContent = 'Ver Consolidado (Total)';
    nameEl.onclick = () => selectBranch('consolidated');
    el.appendChild(nameEl);
    document.getElementById('branch-list').prepend(el);
};

const deleteBranch = (id) => {
    if (appState.branches.length === 1) {
        alert("No puedes borrar la última sucursal. Agrega otra primero.");
        return;
    }
    const branch = appState.branches.find(b => b.id === id);
    if (branch) {
        branchToDeleteId = id;
        document.getElementById('delete-branch-name').textContent = branch.name;
        document.getElementById('delete-modal').classList.add('open');
    }
};

const closeDeleteModal = () => {
    document.getElementById('delete-modal').classList.remove('open');
    branchToDeleteId = null;
};

const confirmDeleteBranch = () => {
    if (!branchToDeleteId) return;
    const id = branchToDeleteId;
    appState.branches = appState.branches.filter(b => b.id !== id);
    const branchEl = document.querySelector(`.branch-item[data-id="${id}"]`);
    if (branchEl) {
        branchEl.remove();
    }
    if (appState.selectedBranchId === id) {
        selectBranch('consolidated');
    }
    if (appState.branches.length === 0) {
        const consolidatedEl = document.getElementById('branch-consolidated');
        if (consolidatedEl) consolidatedEl.remove();
    }
    updateAndSave();
    closeDeleteModal();
};

const switchViewMode = (mode) => {
    updateDataFromUI(); // Save current mode data
    appState.globalSettings.viewMode = mode;

    // Update button UI
    const realBtn = document.getElementById('view-mode-real');
    const budgetBtn = document.getElementById('view-mode-budget');
    if (realBtn && budgetBtn) {
        if (mode === 'budget') {
            realBtn.classList.remove('active');
            budgetBtn.classList.add('active');
        } else {
            realBtn.classList.add('active');
            budgetBtn.classList.remove('active');
        }
    }

    updateUIFromData();
    calculateAndDisplay();
    saveState();
};

const selectBranch = (id) => {
    appState.selectedBranchId = id;
    updateUIFromData();
    calculateAndDisplay(); // Force recalculation when switching branches
    renderScenarios();
    saveState();
};


// --- Calculation Logic ---
const parseFormattedNumber = (value) => {
    if (typeof value !== 'string' || value === '') return 0;
    // Remove everything that is not a digit or a comma (for decimals if we allowed them, but here we strip dots and assume integer keys usually)
    // Actually, simple way: remove all non-digits. Since we don't handle cents in inputs usually (maximumFractionDigits: 0)
    return parseFloat(value.replace(/\D/g, '')) || 0;
};

const formatNumberForInput = (value) => {
    if (value === null || value === undefined || value === 0) return '';
    return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(value);
};

const formatCurrency = (value) => {
    if (isNaN(value)) value = 0;
    return new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(value);
};

const formatNumber = (value) => {
    if (isNaN(value)) value = 0;
    return new Intl.NumberFormat('es-AR').format(value);
};

const formatPercentage = (value) => {
    if (isNaN(value) || !isFinite(value)) value = 0;
    return new Intl.NumberFormat('es-AR', {
        style: 'percent',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(value);
};

const formatInputValue = (input) => {
    if (!input) return;

    // First, check for negative values before formatting
    const rawValue = input.value.replace(/[^\d.-]/g, ''); // Keep digits, dots, and minus
    const numValue = parseFloat(rawValue);

    // Validate: Check for negative numbers
    if (!isNaN(numValue) && numValue < 0) {
        alert('⚠️ Los valores no pueden ser negativos.\n\nEl campo se ajustará a 0.');
        input.value = '0';
    }

    // Validate: Check for invalid text (only if there's content and it's not a valid number)
    if (input.value && input.value.trim() !== '' && input.value !== '$' && input.value !== '$ ') {
        const testValue = input.value.replace(/[^\d]/g, '');
        if (testValue === '' && input.value.replace(/\s/g, '').length > 0) {
            alert('⚠️ Por favor ingresa solo números válidos.\n\nEl campo se ajustará a 0.');
            input.value = '0';
        }
    }

    // Continue with normal formatting
    let value = input.value.replace(/\D/g, '');
    let formatted = value ? new Intl.NumberFormat('es-AR').format(value) : '';

    // Add $ sign if not excluded
    const excludedIds = ['cantidad-tickets', 'unidades-vendidas', 'report-year-input', 'growth-rate-input'];
    if (!excludedIds.includes(input.id) && formatted !== '') {
        input.value = '$ ' + formatted;
    } else {
        input.value = formatted;
    }
};

const calculateBranchData = (data) => {
    const facturacion = data['facturacion-mensual'] || 0;

    // Calculate Variable Costs
    const cv = (data['cmv-mensual'] || 0) +
        (data['comisiones-totales'] || 0) +
        (data['costos-pos-totales'] || 0) +
        (data['impuesto-debito-total'] || 0) +
        (data['impuesto-credito-total'] || 0) +
        (data['packaging-total'] || 0) +
        (data['tasa-seguridad-higiene'] || 0) +
        (data['tasa-publicidad'] || 0) +
        (data['promociones-total'] || 0) +
        (data['descuentos-total'] || 0) +
        (data['comision-tarjetas'] || 0) +
        (data['iibb'] || 0) +
        (data['mantenimiento-local'] || 0) +
        (data['otros-variables-total'] || 0);

    const totalCvEl = document.getElementById('total-cv');
    if (totalCvEl) totalCvEl.textContent = formatCurrency(cv);

    // Calculate Fixed Costs
    const cf = (data['alquiler-local'] || 0) +
        (data['sueldos'] || 0) +
        (data['cargas-sociales'] || 0) +
        (data['electricidad'] || 0) +
        (data['gas'] || 0) +
        (data['agua'] || 0) +
        (data['internet'] || 0) +
        (data['telefonia'] || 0) +
        (data['seguros'] || 0) +
        (data['abl'] || 0) +
        (data['abono-sistema'] || 0) +
        (data['mantenimiento-cuenta'] || 0) +
        (data['honorarios-sucursal'] || 0) +
        (data['royalty-sucursal'] || 0) +
        (data['marketing-publicidad-sucursal'] || 0) +
        (data['otros-cf'] || 0);

    const cm = facturacion - cv;
    const margin = (facturacion > 0) ? (cm / facturacion) * 100 : 0;
    // Break Even Point: CF / (MarginRatio) where MarginRatio = Margin/100
    const qe = (margin > 0) ? (cf / (margin / 100)) : 0;
    const utilidad = cm - cf;

    // Stock Metric Calculations
    const invInicial = data['inv-inicial'] || 0;
    const invFinal = data['inv-final'] || 0;
    const stockPromedio = (invInicial + invFinal) / 2;
    // Rotation = Cost of Goods / Average Inventory.  Using CMV (Costo Mercadería) if available, otherwise approximation.
    // Ideally user inputs CMV in Costos Variables.
    const cmvReal = data['cmv-mensual'] || 0;

    let rotacion = 0;
    let diasCalle = 0;
    if (stockPromedio > 0 && cmvReal > 0) {
        rotacion = cmvReal / stockPromedio;
        diasCalle = 30 / rotacion;
    }

    return {
        facturacion, cv, cf, cm, margin, qe, utilidad, cvu: cv, pvu: facturacion, q: 0, qc: 0,
        stockData: { invInicial, invFinal, stockPromedio, rotacion, diasCalle },
        salesStats: { // New Sales Statistics
            tickets: data['cantidad-tickets'] || 0,
            units: data['unidades-vendidas'] || 0,
            avgTicket: (data['cantidad-tickets'] > 0) ? (facturacion / data['cantidad-tickets']) : 0,
            upt: (data['cantidad-tickets'] > 0) ? (data['unidades-vendidas'] / data['cantidad-tickets']) : 0
        }
    };
};

const calculateConsolidatedData = () => {
    let totalCF = 0;
    let totalCV = 0;
    let totalFacturacion = 0;
    let totalCM = 0;

    appState.branches.forEach(branch => {
        const branchData = calculateBranchData(branch.data);
        totalCF += branchData.cf;
        totalCV += branchData.cv;
        totalFacturacion += branchData.facturacion;
        totalCM += branchData.cm;
    });

    // Consolidated Sales Stats Link
    let totalTickets = 0;
    let totalUnits = 0;

    appState.branches.forEach(branch => {
        totalTickets += (branch.data['cantidad-tickets'] || 0);
        totalUnits += (branch.data['unidades-vendidas'] || 0);
    });

    const margin = (totalFacturacion > 0) ? (totalCM / totalFacturacion) * 100 : 0;
    const qe = (margin > 0) ? (totalCF / (margin / 100)) : 0;
    const utilidad = totalCM - totalCF;

    // Consolidated Stock Metrics (Sums for Inventory, Recalc for KPIs)
    // Note: Summing rotation isn't mathematically perfect for average, but summing Inventories and CMV gives weighted average rotation.
    let totalInvInicial = 0;
    let totalInvFinal = 0;
    let totalCMV = 0;

    appState.branches.forEach(branch => {
        totalInvInicial += (branch.data['inv-inicial'] || 0);
        totalInvFinal += (branch.data['inv-final'] || 0);
        totalCMV += (branch.data['cmv-mensual'] || 0);
    });

    const stockPromedioTotal = (totalInvInicial + totalInvFinal) / 2;
    let rotacionTotal = 0;
    let diasCalleTotal = 0;

    if (stockPromedioTotal > 0 && totalCMV > 0) {
        rotacionTotal = totalCMV / stockPromedioTotal;
        diasCalleTotal = 30 / rotacionTotal;
    }

    return {
        facturacion: totalFacturacion, cv: totalCV, cf: totalCF, cm: totalCM, margin, qe, utilidad, cvu: totalCV, pvu: totalFacturacion, q: 0, qc: 0,
        stockData: { invInicial: totalInvInicial, invFinal: totalInvFinal, stockPromedio: stockPromedioTotal, rotacion: rotacionTotal, diasCalle: diasCalleTotal },
        salesStats: {
            tickets: totalTickets,
            units: totalUnits,
            avgTicket: (totalTickets > 0) ? (totalFacturacion / totalTickets) : 0,
            upt: (totalTickets > 0) ? (totalUnits / totalTickets) : 0
        }
    };
};

const safeSetText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
};

const displayVariance = (actualResults, budgetResults) => {
    if (!budgetResults) {
        ['diff-cm', 'diff-margin', 'diff-pe-money', 'diff-profit'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.add('hidden');
        });
        return;
    }

    const calcVar = (a, b) => (b && b !== 0) ? ((a - b) / Math.abs(b)) * 100 : 0;

    const setVarUI = (id, variance, isInverse = false) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (variance === 0 || isNaN(variance)) { el.classList.add('hidden'); return; }
        el.classList.remove('hidden');
        const isPositive = variance > 0;
        const isGood = isInverse ? !isPositive : isPositive;
        el.textContent = (isPositive ? '+' : '') + variance.toFixed(1) + '%';
        el.style.backgroundColor = isGood ? 'rgba(74, 222, 128, 0.2)' : 'rgba(248, 113, 113, 0.2)';
        el.style.color = isGood ? '#4ade80' : '#f87171';
    };

    setVarUI('diff-cm', calcVar(actualResults.cm, budgetResults.cm));
    setVarUI('diff-margin', calcVar(actualResults.margin, budgetResults.margin));
    setVarUI('diff-pe-money', calcVar(actualResults.qe, budgetResults.qe), true); // Lower PE is better
    setVarUI('diff-profit', calcVar(actualResults.utilidad, budgetResults.utilidad));
};

const displayResults = (results) => {
    const { cvu, cf, cm, margin, qc, qe, utilidad } = results;

    if (appState.selectedBranchId !== 'consolidated') {
        safeSetText('total-cv', formatCurrency(cvu));
        safeSetText('total-cf', formatCurrency(cf));
    }

    safeSetText('summary-profit', formatCurrency(utilidad));
    const profitEl = document.getElementById('summary-profit');
    if (profitEl) profitEl.style.color = utilidad >= 0 ? '#4ade80' : '#f87171';

    safeSetText('summary-margin', formatPercentage(margin / 100));
    safeSetText('summary-pe-money', formatCurrency(qe));
    safeSetText('summary-cm', formatCurrency(cm));
};

const calculateAndDisplay = () => {
    let results;
    if (appState.selectedBranchId === 'consolidated') {
        results = calculateConsolidatedData();
    } else {
        const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
        const data = branch ? branch.data : {};
        results = calculateBranchData(data);
    }
    currentCalculatedData = results;
    displayResults(results);

    // Calculate variations if in Actual mode
    if (appState.globalSettings.viewMode === 'actual' && appState.selectedBranchId !== 'consolidated') {
        const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
        if (branch && branch.budgetData && Object.keys(branch.budgetData).length > 0) {
            const budgetResults = calculateBranchData(branch.budgetData);
            displayVariance(results, budgetResults);
        } else {
            displayVariance(results, null);
        }
    } else {
        displayVariance(results, null);
    }

    renderDashboardCharts(results); // Update Dashboard Charts
    updateSimulator();

    // PHASE 4: Advanced Bridges
    if (appState.globalSettings.viewMode === 'actual' && appState.selectedBranchId !== 'consolidated') {
        const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
        if (branch && branch.budgetData && Object.keys(branch.budgetData).length > 0) {
            const budgetResults = calculateBranchData(branch.budgetData);
            renderWaterfallChart(results, budgetResults);
        } else {
            document.getElementById('waterfall-container')?.classList.add('hidden');
        }
    } else {
        document.getElementById('waterfall-container')?.classList.add('hidden');
    }

    renderCashFlowBridge(results);
    renderSensitivityHeatmap(results);

    // Update Consolidate View Msg
    const dataCards = document.getElementById('data-cards-container');
    const existingMsg = document.getElementById('consolidated-msg');

    if (appState.selectedBranchId === 'consolidated') {
        if (!existingMsg) {
            const msg = document.createElement('div');
            msg.id = 'consolidated-msg';
            msg.className = 'card bg-blue-50 border-l-4 border-blue-500 p-4';
            msg.innerHTML = '<p class="text-blue-700 font-bold">Vista Consolidada (Sólo Lectura)</p><p class="text-sm text-blue-600">Estás viendo la suma de todas las sucursales. Para editar costos o ingresos, selecciona una sucursal específica en el menú "Gestión de Sucursales".</p>';
            dataCards.parentElement.insertBefore(msg, dataCards);
        } else {
            existingMsg.style.display = 'block';
        }
    } else {
        if (existingMsg) existingMsg.style.display = 'none';
    }

    // Render Time Series
    renderEvolutionCharts();

    // Display retail-specific metrics (FASE 1-2)
    if (appState.selectedBranchId !== 'consolidated') {
        const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
        if (branch && branch.data) {
            displayRetailMetrics(branch.data);
            updateKevingstonAdvisor();
        }
    } else {
        document.getElementById('kevingston-advisor').classList.add('hidden');
    }
};

const updateKevingstonAdvisor = () => {
    const advisorEl = document.getElementById('kevingston-advisor');
    const hintEl = document.getElementById('kevingston-hint');
    const labelEl = document.getElementById('kevingston-period-label');
    const badgeEl = document.getElementById('kevingston-target-badge');

    if (!advisorEl || !hintEl) return;

    const { monthIndex, cycle, context } = getBusinessCycleInfo();
    const monthlyData = SEASONALITY[monthIndex];

    advisorEl.classList.remove('hidden');
    labelEl.textContent = cycle;
    badgeEl.textContent = `Meta: ${(monthlyData.targetPct * 100).toFixed(0)}% anual`;
    hintEl.textContent = context;

    // Highlight critical months
    if (monthIndex === 5 || monthIndex === 11) {
        advisorEl.style.borderColor = '#ff006e';
        badgeEl.style.backgroundColor = '#ff006e';
    } else {
        advisorEl.style.borderColor = '#b537f2';
        badgeEl.style.backgroundColor = '#b537f2';
    }
};

// ===================================================================
// --- RETAIL-SPECIFIC CALCULATIONS (FASE 1-2) ---
// ===================================================================

// Estacionalidad para retail de ropa en Argentina
const SEASONALITY = {
    0: { name: 'Enero', season: 'Liquidación Verano', weight: 0.80, targetPct: 0.06 },
    1: { name: 'Febrero', season: 'Liquidación/Transición', weight: 0.70, targetPct: 0.05 },
    2: { name: 'Marzo', season: 'Otoño Build-up', weight: 0.85, targetPct: 0.06 },
    3: { name: 'Abril', season: 'Temporada Invierno', weight: 0.90, targetPct: 0.07 },
    4: { name: 'Mayo', season: 'Temporada Invierno', weight: 1.00, targetPct: 0.08 },
    5: { name: 'Junio', season: 'Día del Padre (Pico)', weight: 1.50, targetPct: 0.15 },
    6: { name: 'Julio', season: 'Liquidación Invierno', weight: 0.85, targetPct: 0.07 },
    7: { name: 'Agosto', season: 'Primavera Build-up', weight: 0.75, targetPct: 0.05 },
    8: { name: 'Septiembre', season: 'Temporada Verano', weight: 0.85, targetPct: 0.06 },
    9: { name: 'Octubre', season: 'Temporada Verano', weight: 1.00, targetPct: 0.08 },
    10: { name: 'Noviembre', season: 'Cierre Temporada', weight: 1.10, targetPct: 0.10 },
    11: { name: 'Diciembre', season: 'Navidad (Pico)', weight: 2.00, targetPct: 0.22 } // Adjusted for 22% to keep total balanced
};

const calculateRetailMetrics = (data) => {
    const metrics = {};

    // 1. AGING DE INVENTARIO
    const stock030 = parseFormattedNumber(data['stock-0-30'] || 0);
    const stock3160 = parseFormattedNumber(data['stock-31-60'] || 0);
    const stock6190 = parseFormattedNumber(data['stock-61-90'] || 0);
    const stock90plus = parseFormattedNumber(data['stock-90-plus'] || 0);
    const totalAging = stock030 + stock3160 + stock6190 + stock90plus;

    metrics.aging = {
        stock030,
        stock3160,
        stock6190,
        stock90plus,
        total: totalAging,
        pct030: totalAging > 0 ? (stock030 / totalAging) * 100 : 0,
        pct3160: totalAging > 0 ? (stock3160 / totalAging) * 100 : 0,
        pct6190: totalAging > 0 ? (stock6190 / totalAging) * 100 : 0,
        pct90plus: totalAging > 0 ? (stock90plus / totalAging) * 100 : 0
    };

    // 2. MÉTRICAS DE CONVERSIÓN
    const trafico = parseFormattedNumber(data['trafico-clientes'] || 0);
    const tickets = parseFormattedNumber(data['cantidad-tickets'] || 0);
    const facturacion = parseFormattedNumber(data['facturacion-mensual'] || 0);
    const devoluciones = parseFormattedNumber(data['devoluciones'] || 0);

    metrics.conversion = {
        trafico,
        tickets,
        tasaConversion: trafico > 0 ? (tickets / trafico) * 100 : 0,
        captureRate: trafico > 0 ? (tickets / trafico) * 100 : 0,
        pctRetorno: facturacion > 0 ? (devoluciones / facturacion) * 100 : 0
    };

    // 3. MIX DE VENTAS
    const ventaMujer = parseFormattedNumber(data['venta-mujer'] || 0);
    const ventaHombre = parseFormattedNumber(data['venta-hombre'] || 0);
    const ventaAccesorios = parseFormattedNumber(data['venta-accesorios'] || 0);
    const ventaCalzado = parseFormattedNumber(data['venta-calzado'] || 0);
    const totalMix = ventaMujer + ventaHombre + ventaAccesorios + ventaCalzado;

    metrics.salesMix = {
        mujer: ventaMujer,
        hombre: ventaHombre,
        accesorios: ventaAccesorios,
        calzado: ventaCalzado,
        total: totalMix,
        pctMujer: totalMix > 0 ? (ventaMujer / totalMix) * 100 : 0,
        pctHombre: totalMix > 0 ? (ventaHombre / totalMix) * 100 : 0,
        pctAccesorios: totalMix > 0 ? (ventaAccesorios / totalMix) * 100 : 0,
        pctCalzado: totalMix > 0 ? (ventaCalzado / totalMix) * 100 : 0,
        matchesRevenue: Math.abs(totalMix - facturacion) < 100 // tolerance $100
    };

    // 4. SHRINKAGE
    const shrinkageMonto = parseFormattedNumber(data['shrinkage-monto'] || 0);
    metrics.shrinkage = {
        monto: shrinkageMonto,
        pct: facturacion > 0 ? (shrinkageMonto / facturacion) * 100 : 0
    };

    // 5. BENCHMARK Y EFICIENCIA
    const metrosCuadrados = parseFormattedNumber(data['metros-cuadrados'] || 0);
    const cantidadEmpleados = parseFormattedNumber(data['cantidad-empleados'] || 0);
    const horasTrabajadas = parseFormattedNumber(data['horas-trabajadas'] || 0);
    const sueldos = parseFormattedNumber(data['sueldos'] || 0);
    const cargasSociales = parseFormattedNumber(data['cargas-sociales'] || 0);

    metrics.efficiency = {
        ventaPorM2: metrosCuadrados > 0 ? facturacion / metrosCuadrados : 0,
        ventaPorEmpleado: cantidadEmpleados > 0 ? facturacion / cantidadEmpleados : 0,
        ventaPorHora: horasTrabajadas > 0 ? facturacion / horasTrabajadas : 0,
        costoPersonalPorVenta: facturacion > 0 ? ((sueldos + cargasSociales) / facturacion) * 100 : 0
    };

    // 6. ESTACIONALIDAD
    const currentMonth = parseInt(appState.globalSettings.month);
    const seasonInfo = SEASONALITY[currentMonth];
    metrics.seasonality = seasonInfo;

    return metrics;
};

const displayRetailMetrics = (data) => {
    const metrics = calculateRetailMetrics(data);

    // 1. AGING DE INVENTARIO
    const agingSummary = document.getElementById('aging-summary');
    if (agingSummary && metrics.aging.total > 0) {
        agingSummary.textContent = formatCurrency(metrics.aging.total);
    }

    const agingAlerts = document.getElementById('aging-alerts');
    if (agingAlerts) {
        agingAlerts.innerHTML = '';
        if (metrics.aging.pct90plus > 15) {
            const alert = document.createElement('div');
            alert.className = 'bg-red-100 border-l-4 border-red-500 text-red-700 p-3 text-sm rounded';
            alert.innerHTML = `<strong>⚠️ Dead Stock Crítico:</strong> ${metrics.aging.pct90plus.toFixed(1)}% del inventario tiene +90 días. Considera markdown agresivo del 30-50%.`;
            agingAlerts.appendChild(alert);
        } else if (metrics.aging.pct90plus > 10) {
            const alert = document.createElement('div');
            alert.className = 'bg-yellow-100 border-l-4 border-yellow-500 text-yellow-700 p-3 text-sm rounded';
            alert.innerHTML = `<strong>⚠️ Stock Viejo:</strong> ${metrics.aging.pct90plus.toFixed(1)}% del inventario en riesgo. Planifica liquidación.`;
            agingAlerts.appendChild(alert);
        } else if (metrics.aging.total > 0) {
            const alert = document.createElement('div');
            alert.className = 'bg-green-100 border-l-4 border-green-500 text-green-700 p-3 text-sm rounded';
            alert.innerHTML = `<strong>✓ Stock Saludable:</strong> Solo ${metrics.aging.pct90plus.toFixed(1)}% tiene +90 días. Rotación eficiente.`;
            agingAlerts.appendChild(alert);
        }
    }

    // 2. MÉTRICAS DE CONVERSIÓN
    safeSetText('kpi-conversion', metrics.conversion.tasaConversion.toFixed(1) + '%');
    safeSetText('kpi-capture', metrics.conversion.captureRate.toFixed(1) + '%');
    safeSetText('kpi-retorno', metrics.conversion.pctRetorno.toFixed(1) + '%');

    // Color coding para conversión
    const conversionEl = document.getElementById('kpi-conversion');
    if (conversionEl) {
        if (metrics.conversion.tasaConversion >= 40) conversionEl.style.color = '#10b981';
        else if (metrics.conversion.tasaConversion >= 30) conversionEl.style.color = '#f59e0b';
        else conversionEl.style.color = '#ef4444';
    }

    // 3. MIX DE VENTAS - Validación
    const mixValidation = document.getElementById('mix-validation');
    if (mixValidation) {
        if (metrics.salesMix.total > 0) {
            if (metrics.salesMix.matchesRevenue) {
                mixValidation.textContent = `✓ Mix de ventas suma ${formatCurrency(metrics.salesMix.total)} (coincide con facturación)`;
                mixValidation.className = 'text-sm text-green-600 font-medium';
            } else {
                const diff = metrics.salesMix.total - parseFormattedNumber(data['facturacion-mensual'] || 0);
                mixValidation.textContent = `⚠️ Diferencia de ${formatCurrency(Math.abs(diff))} con la facturación total`;
                mixValidation.className = 'text-sm text-orange-600 font-medium';
            }
        } else {
            mixValidation.textContent = '';
        }
    }

    // 4. SHRINKAGE
    safeSetText('kpi-shrinkage', metrics.shrinkage.pct.toFixed(2) + '%');
    const shrinkageEl = document.getElementById('kpi-shrinkage');
    if (shrinkageEl) {
        if (metrics.shrinkage.pct > 2) {
            shrinkageEl.style.color = '#ef4444';
        } else if (metrics.shrinkage.pct > 1.5) {
            shrinkageEl.style.color = '#f59e0b';
        } else {
            shrinkageEl.style.color = '#10b981';
        }
    }

    // 5. EFICIENCIA
    safeSetText('kpi-venta-m2', metrics.efficiency.ventaPorM2 > 0 ? formatCurrency(metrics.efficiency.ventaPorM2) : '-');
    safeSetText('kpi-venta-empleado', metrics.efficiency.ventaPorEmpleado > 0 ? formatCurrency(metrics.efficiency.ventaPorEmpleado) : '-');
    safeSetText('kpi-venta-hora', metrics.efficiency.ventaPorHora > 0 ? formatCurrency(metrics.efficiency.ventaPorHora) : '-');
    safeSetText('kpi-costo-personal-venta', metrics.efficiency.costoPersonalPorVenta > 0 ? metrics.efficiency.costoPersonalPorVenta.toFixed(1) + '%' : '-');
};

// --- Time Series & History Logic ---
const saveCurrentMonthToHistory = () => {
    if (appState.selectedBranchId === 'consolidated') {
        alert("Por favor, guarda el historial sucursal por sucursal para mantener los datos limpios.");
        return;
    }
    const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
    if (!branch) return;

    if (!branch.history) branch.history = [];

    const currentMonth = appState.globalSettings.month;
    const currentYear = appState.globalSettings.year;

    // Check if entry exists
    const existingIndex = branch.history.findIndex(h => h.month == currentMonth && h.year == currentYear);

    // Create snapshot
    const budgetResults = (branch.budgetData && Object.keys(branch.budgetData).length > 0)
        ? calculateBranchData(branch.budgetData)
        : null;

    const snapshot = {
        month: currentMonth,
        year: currentYear,
        data: JSON.parse(JSON.stringify(branch.data)), // Deep copy
        results: calculateBranchData(branch.data), // Calculate results for quick access
        budgetResults: budgetResults, // Save budget for comparison
        timestamp: new Date().toISOString()
    };

    if (existingIndex >= 0) {
        if (confirm(`Ya existe un registro para ${parseInt(currentMonth) + 1}/${currentYear}. ¿Deseas sobrescribirlo?`)) {
            branch.history[existingIndex] = snapshot;
            saveState();
            alert("Registro actualizado.");
        }
    } else {
        branch.history.push(snapshot);
        // Sort history by date
        branch.history.sort((a, b) => {
            if (a.year != b.year) return a.year - b.year;
            return a.month - b.month;
        });
        saveState();
        alert("Mes guardado en el historial.");
    }
    renderEvolutionCharts();
};

// --- Clean Empty History Data ---
const cleanEmptyHistoryData = () => {
    if (appState.selectedBranchId === 'consolidated') {
        // Clean all branches
        let totalCleaned = 0;
        appState.branches.forEach(branch => {
            if (branch.history && branch.history.length > 0) {
                const beforeCount = branch.history.length;
                branch.history = branch.history.filter(entry => {
                    // Check if this entry has meaningful data
                    const hasRevenue = entry.data && (entry.data['facturacion-mensual'] > 0);
                    const hasCosts = entry.data && (
                        (entry.data['cmv-mensual'] > 0) ||
                        (entry.data['alquiler-local'] > 0) ||
                        (entry.data['sueldos'] > 0)
                    );
                    return hasRevenue || hasCosts;
                });
                const cleaned = beforeCount - branch.history.length;
                totalCleaned += cleaned;
            }
        });

        if (totalCleaned > 0) {
            saveState();
            alert(`Se limpiaron ${totalCleaned} entradas vacías del histórico de todas las sucursales.`);
            renderEvolutionCharts();
        } else {
            alert('No se encontraron entradas vacías para limpiar en el histórico.');
        }
    } else {
        // Clean current branch only
        const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
        if (!branch) return;

        let totalCleaned = 0;

        // Clean history
        if (branch.history && branch.history.length > 0) {
            const beforeCount = branch.history.length;
            branch.history = branch.history.filter(entry => {
                // Check if this entry has meaningful data
                const hasRevenue = entry.data && (entry.data['facturacion-mensual'] > 0);
                const hasCosts = entry.data && (
                    (entry.data['cmv-mensual'] > 0) ||
                    (entry.data['alquiler-local'] > 0) ||
                    (entry.data['sueldos'] > 0)
                );
                return hasRevenue || hasCosts;
            });
            totalCleaned = beforeCount - branch.history.length;
        }

        // Check if current data is also empty
        const currentHasRevenue = branch.data && (branch.data['facturacion-mensual'] > 0);
        const currentHasCosts = branch.data && (
            (branch.data['cmv-mensual'] > 0) ||
            (branch.data['alquiler-local'] > 0) ||
            (branch.data['sueldos'] > 0)
        );
        const currentIsEmpty = !currentHasRevenue && !currentHasCosts;

        if (totalCleaned > 0 && currentIsEmpty) {
            saveState();
            alert(`Se limpiaron ${totalCleaned} entradas vacías del histórico de "${branch.name}".\n\nNota: Los datos del mes actual también están vacíos. Considera eliminar esta sucursal si no la necesitas.`);
            renderEvolutionCharts();
        } else if (totalCleaned > 0) {
            saveState();
            alert(`Se limpiaron ${totalCleaned} entradas vacías del histórico de "${branch.name}".`);
            renderEvolutionCharts();
        } else if (currentIsEmpty && (!branch.history || branch.history.length === 0)) {
            alert(`Esta sucursal no tiene histórico y los datos actuales están vacíos.\n\nSi no necesitas esta sucursal, puedes eliminarla usando el botón ✕ en la lista de sucursales.`);
        } else if (!branch.history || branch.history.length === 0) {
            alert('Esta sucursal no tiene histórico para limpiar.');
        } else {
            alert('No se encontraron entradas vacías para limpiar en el histórico de esta sucursal.');
        }
    }
}

let evolutionChartInstance = null;
let projectionChartInstance = null;

const renderEvolutionCharts = () => {
    let historyData = [];

    // Get Data
    if (appState.selectedBranchId === 'consolidated') {
        // Aggregate history is complex because branches might have different saved months
        // Logic: Find all unique month/year keys across all branches
        let allKeys = new Set();
        appState.branches.forEach(b => {
            if (b.history) b.history.forEach(h => allKeys.add(`${h.year}-${h.month}`));
        });

        // Sort keys
        const sortedKeys = Array.from(allKeys).sort();

        // Build Consolidated Points
        historyData = sortedKeys.map(key => {
            const [year, month] = key.split('-');
            let totalRev = 0;
            let totalProfit = 0;
            let totalBudgetRev = 0;

            appState.branches.forEach(b => {
                if (b.history) {
                    const entry = b.history.find(h => h.year == year && h.month == month);
                    if (entry) {
                        totalRev += entry.results.facturacion;
                        totalProfit += entry.results.utilidad;
                        if (entry.budgetResults) totalBudgetRev += entry.budgetResults.facturacion;
                    }
                }
            });
            return { month: parseInt(month), year: parseInt(year), revenue: totalRev, profit: totalProfit, budgetRevenue: totalBudgetRev };
        });

    } else {
        const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
        if (branch && branch.history) {
            historyData = branch.history.map(h => ({
                month: parseInt(h.month),
                year: parseInt(h.year),
                revenue: h.results.facturacion,
                profit: h.results.utilidad,
                budgetRevenue: h.budgetResults ? h.budgetResults.facturacion : 0
            }));
        }
    }

    // Add Current Active Data as the last point (Projected/Current)
    const currentM = parseInt(appState.globalSettings.month);
    const currentY = parseInt(appState.globalSettings.year);

    // Only add if not already in history (or to show live changes)
    const inHistory = historyData.some(h => h.month === currentM && h.year === currentY);
    if (!inHistory) {
        let currentBudgetRev = 0;
        if (appState.selectedBranchId !== 'consolidated') {
            const b = appState.branches.find(br => br.id === appState.selectedBranchId);
            if (b && b.budgetData) currentBudgetRev += calculateBranchData(b.budgetData).facturacion;
        } else {
            appState.branches.forEach(b => {
                if (b.budgetData) currentBudgetRev += calculateBranchData(b.budgetData).facturacion;
            });
        }

        historyData.push({
            month: currentM,
            year: currentY,
            revenue: currentCalculatedData.facturacion || 0,
            profit: currentCalculatedData.utilidad || 0,
            budgetRevenue: currentBudgetRev,
            isCurrent: true
        });
    }

    // Sort again just in case current was inserted weirdly
    historyData.sort((a, b) => {
        if (a.year != b.year) return a.year - b.year;
        return a.month - b.month;
    });

    const labels = historyData.map(h => `${h.month + 1}/${h.year}`);
    const revenues = historyData.map(h => h.revenue);
    const profits = historyData.map(h => h.profit);
    const budgetRevenues = historyData.map(h => h.budgetRevenue);

    // Chart 1: Evolution
    const ctx = document.getElementById('evolution-chart');
    if (ctx) {
        if (evolutionChartInstance) evolutionChartInstance.destroy();
        evolutionChartInstance = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    { label: 'Ventas (Real)', data: revenues, borderColor: '#6366f1', tension: 0.1, fill: false }, // Indigo
                    { label: 'PPTO (Ventas)', data: budgetRevenues, borderColor: '#10b981', borderDash: [5, 5], tension: 0.1, fill: false }, // Emerald
                    { label: 'Utilidad', data: profits, borderColor: '#f59e0b', tension: 0.1, fill: false } // Amber
                ]
            },
            options: { responsive: true, scales: { y: { beginAtZero: true } } }
        });
    }

    // Chart 2: Projection (Next Quarter)
    // Simple logic: Take last data point, apply growth %
    const ctxProj = document.getElementById('projection-chart');
    if (!ctxProj) return;

    if (historyData.length === 0) return;

    const lastPoint = historyData[historyData.length - 1];
    const growthInput = document.getElementById('growth-rate-input');
    const growthRate = growthInput ? (parseFloat(growthInput.value) / 100) : 0.10;

    const projLabels = [];
    const projRevenue = [];

    let baseRevenue = lastPoint.revenue;
    let baseMonth = lastPoint.month; // 0-indexed

    for (let i = 1; i <= 3; i++) {
        baseRevenue = baseRevenue * (1 + growthRate);
        baseMonth++;
        if (baseMonth > 11) baseMonth = 0; // Wrap Jan

        projLabels.push(`Mes +${i}`);
        projRevenue.push(baseRevenue);
    }

    if (projectionChartInstance) projectionChartInstance.destroy();
    projectionChartInstance = new Chart(ctxProj, {
        type: 'bar',
        data: {
            labels: projLabels,
            datasets: [
                {
                    label: 'Ventas Proyectadas',
                    data: projRevenue,
                    backgroundColor: '#6366f1', // Indigo
                    borderRadius: 4
                }
            ]
        },
        options: { responsive: true, scales: { y: { beginAtZero: true } } }
    });
};

// --- Annual Comparison Logic ---
let comparisonChartInstance = null;

const populateYearSelectors = () => {
    // Find all available years in history
    let years = new Set();
    // Default range (Hardcoded to ensure options exist)
    const currentYear = new Date().getFullYear();
    // Add a wide range explicitly to avoid issues
    for (let y = 2023; y <= 2027; y++) years.add(y);

    appState.branches.forEach(b => {
        if (b.history) {
            b.history.forEach(h => years.add(parseInt(h.year)));
        }
    });

    const sortedYears = Array.from(years).sort((a, b) => a - b);

    const selA = document.getElementById('comp-year-a');
    const selB = document.getElementById('comp-year-b');

    if (!selA || !selB) return;

    // Save current selection if exists
    const valA = selA.value;
    const valB = selB.value;

    selA.innerHTML = '';
    selB.innerHTML = '';

    sortedYears.forEach(y => {
        const optA = document.createElement('option');
        optA.value = y;
        optA.textContent = y;
        selA.appendChild(optA);

        const optB = document.createElement('option');
        optB.value = y;
        optB.textContent = y;
        selB.appendChild(optB);
    });

    // Restore selection or defaults
    if (sortedYears.includes(parseInt(valA))) selA.value = valA;
    else if (sortedYears.length > 0) selA.value = sortedYears[0];

    if (sortedYears.includes(parseInt(valB))) selB.value = valB;
    else if (sortedYears.length > 1) selB.value = sortedYears[sortedYears.length - 1];
    else if (sortedYears.length > 0) selB.value = sortedYears[0];
};

const renderComparisonChart = () => {
    const yearA = parseInt(document.getElementById('comp-year-a').value);
    const yearB = parseInt(document.getElementById('comp-year-b').value);

    if (!yearA || !yearB) return;

    // Helper to get 12 months data for a year (aggregated or single branch)
    const getYearData = (targetYear) => {
        const dataPoints = Array(12).fill(0);
        const currentM = parseInt(appState.globalSettings.month);
        const currentY = parseInt(appState.globalSettings.year);

        if (appState.selectedBranchId === 'consolidated') {
            // 1. Fill from History
            for (let m = 0; m < 12; m++) {
                let sum = 0;
                appState.branches.forEach(b => {
                    if (b.history) {
                        const entry = b.history.find(h => h.year == targetYear && h.month == m);
                        if (entry) sum += entry.results.facturacion;
                    }
                });
                dataPoints[m] = sum;
            }
            // 2. Overlay Current Live Data if matching year
            if (targetYear === currentY) {
                // For consolidated, currentCalculatedData is already the sum
                // But we must be careful not to double count if the user ALREADY saved this month.
                // Ideally, we prefer the live data over the saved history for the active month.
                dataPoints[currentM] = currentCalculatedData.facturacion || 0;
            }

        } else {
            const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
            if (branch && branch.history) {
                branch.history.filter(h => h.year == targetYear).forEach(h => {
                    dataPoints[h.month] = h.results.facturacion;
                });
            }
            // Overlay Current Data
            if (targetYear === currentY) {
                dataPoints[currentM] = currentCalculatedData.facturacion || 0;
            }
        }
        return dataPoints;
    };

    const dataA = getYearData(yearA);
    const dataB = getYearData(yearB);

    const labels = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

    const ctx = document.getElementById('comparison-chart');
    if (ctx) {
        if (comparisonChartInstance) comparisonChartInstance.destroy();
        comparisonChartInstance = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: `Ventas ${yearA}`,
                        data: dataA,
                        borderColor: '#9ca3af', // Grey for base year
                        borderDash: [5, 5],
                        tension: 0.1
                    },
                    {
                        label: `Ventas ${yearB}`,
                        data: dataB,
                        borderColor: '#6366f1', // Indigo 500
                        tension: 0.1
                    }
                ]
            },
            options: {
                responsive: true,
                interaction: {
                    mode: 'index',
                    intersect: false,
                },
                scales: { y: { beginAtZero: true } }
            }
        });
    }
};

const updateSimulator = () => {
    if (!currentCalculatedData || Object.keys(currentCalculatedData).length === 0) return;

    const priceChange = parseInt(document.getElementById('sim-price')?.value || 0);
    const costChange = parseInt(document.getElementById('sim-cost')?.value || 0);
    const volumeChange = parseInt(document.getElementById('sim-volume')?.value || 0);

    if (document.getElementById('sim-price-val')) document.getElementById('sim-price-val').textContent = (priceChange > 0 ? '+' : '') + priceChange + '%';
    if (document.getElementById('sim-cost-val')) document.getElementById('sim-cost-val').textContent = (costChange > 0 ? '+' : '') + costChange + '%';
    if (document.getElementById('sim-volume-val')) document.getElementById('sim-volume-val').textContent = (volumeChange > 0 ? '+' : '') + volumeChange + '%';

    let baseFacturacion = 0, baseCV = 0, baseCF = 0;

    if (appState.selectedBranchId === 'consolidated') {
        baseFacturacion = currentCalculatedData.facturacion;
        baseCV = currentCalculatedData.cv;
        baseCF = currentCalculatedData.cf;
    } else {
        // Re-calculate strictly from storage to avoid compounding errors
        const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
        const d = branch ? branch.data : {};
        const res = calculateBranchData(d);
        baseFacturacion = res.facturacion;
        baseCV = res.cv;
        baseCF = res.cf;
    }

    const pMod = 1 + (priceChange / 100);
    const vMod = 1 + (volumeChange / 100);
    const cMod = 1 + (costChange / 100);

    const newRevenue = baseFacturacion * pMod * vMod;
    const newTotalCV = baseCV * vMod * cMod;
    const newTotalCF = baseCF * cMod;

    const newProfit = newRevenue - newTotalCV - newTotalCF;
    const oldProfit = baseFacturacion - baseCV - baseCF;

    if (document.getElementById('sim-profit')) {
        document.getElementById('sim-profit').textContent = formatCurrency(newProfit);
        const profitEl = document.getElementById('sim-profit');
        profitEl.style.color = newProfit >= 0 ? '#4ade80' : '#f87171';
    }

    const diff = newProfit - oldProfit;
    let variationPercent = 0;
    if (oldProfit !== 0) variationPercent = (diff / Math.abs(oldProfit)) * 100;
    else if (newProfit !== 0) variationPercent = 100;

    if (document.getElementById('sim-variation')) {
        const varEl = document.getElementById('sim-variation');
        varEl.textContent = (variationPercent > 0 ? '+' : '') + variationPercent.toFixed(1) + '%';
        varEl.style.color = variationPercent >= 0 ? '#60a5fa' : '#9ca3af';
    }

    const box = document.getElementById('sim-result-box');
    if (box) {
        if (newProfit < 0) box.classList.add('bg-red-900', 'bg-opacity-20');
        else box.classList.remove('bg-red-900', 'bg-opacity-20');
    }
};

const saveScenario = () => {
    const price = parseInt(document.getElementById('sim-price')?.value || 0);
    const cost = parseInt(document.getElementById('sim-cost')?.value || 0);
    const volume = parseInt(document.getElementById('sim-volume')?.value || 0);

    const name = prompt("Nombre del escenario:", `Escenario ${new Date().toLocaleTimeString()}`);
    if (!name) return;

    const scenario = {
        id: 'scen_' + new Date().getTime(),
        name: name,
        modifiers: { price, cost, volume },
        timestamp: new Date().toISOString()
    };

    if (!appState.savedScenarios) appState.savedScenarios = [];
    appState.savedScenarios.push(scenario);
    saveState();
    renderScenarios();
    alert("Escenario guardado correctamente.");
};

const renderScenarios = () => {
    const container = document.getElementById('saved-scenarios-container');
    if (!container) return;

    container.innerHTML = '';
    if (!appState.savedScenarios || appState.savedScenarios.length === 0) {
        container.innerHTML = '<p class="text-[10px] text-gray-500 italic">No hay escenarios guardados.</p>';
        return;
    }

    appState.savedScenarios.forEach(scen => {
        const div = document.createElement('div');
        div.className = 'flex justify-between items-center bg-gray-900 border border-gray-700 p-2 rounded text-[10px]';
        div.innerHTML = `
            <span class="font-bold text-indigo-300">${scen.name}</span>
            <div class="flex gap-2">
                <button onclick="applyScenario('${scen.id}')" class="text-cyan hover:underline">Cargar</button>
                <button onclick="deleteScenario('${scen.id}')" class="text-magenta hover:underline">Eliminar</button>
            </div>
        `;
        container.appendChild(div);
    });
};

const applyScenario = (id) => {
    const scen = appState.savedScenarios.find(s => s.id === id);
    if (!scen) return;

    document.getElementById('sim-price').value = scen.modifiers.price;
    document.getElementById('sim-cost').value = scen.modifiers.cost;
    document.getElementById('sim-volume').value = scen.modifiers.volume;

    updateSimulator();
};

const deleteScenario = (id) => {
    if (!confirm("¿Eliminar este escenario?")) return;
    appState.savedScenarios = appState.savedScenarios.filter(s => s.id !== id);
    saveState();
    renderScenarios();
};

// --- Dashboard Functions (Chart.js) ---
let costChartInstance = null;
let profitChartInstance = null;
let breakEvenChartInstance = null;

const renderDashboardCharts = (currentData) => {
    // KPI Updates
    const kpiMargin = document.getElementById('kpi-margin');
    const kpiPE = document.getElementById('kpi-pe');

    if (kpiMargin) kpiMargin.textContent = formatPercentage(currentData.margin / 100);

    if (kpiPE) {
        // Capacity util calculation for PE is hard without capacity, so we show PE % relative to Sales
        const pePercent = currentData.facturacion > 0 ? (currentData.qe / currentData.facturacion) * 100 : 0;
        kpiPE.textContent = formatPercentage(pePercent / 100) + " de Venta";
    }

    const kpiStockTurnover = document.getElementById('kpi-stock-turnover');
    const kpiStockDays = document.getElementById('kpi-stock-days');
    if (currentData.stockData) {
        if (kpiStockTurnover) kpiStockTurnover.textContent = currentData.stockData.rotacion.toFixed(2) + "x";
        if (kpiStockDays) kpiStockDays.textContent = currentData.stockData.diasCalle.toFixed(0) + "d";
    }

    const kpiTicketAvg = document.getElementById('kpi-ticket-avg');
    const kpiUpt = document.getElementById('kpi-upt');
    if (currentData.salesStats) {
        if (kpiTicketAvg) kpiTicketAvg.textContent = formatCurrency(currentData.salesStats.avgTicket);
        if (kpiUpt) kpiUpt.textContent = currentData.salesStats.upt.toFixed(2) + " u/t";
    }

    // 1. Cost Distribution Chart
    const ctxCost = document.getElementById('cost-distribution-chart');
    if (ctxCost) {
        if (costChartInstance) costChartInstance.destroy();
        costChartInstance = new Chart(ctxCost, {
            type: 'doughnut',
            data: {
                labels: ['Costos Fijos', 'Costos Variables', 'Utilidad'],
                datasets: [{
                    data: [currentData.cf, currentData.cv, Math.max(0, currentData.utilidad)],
                    backgroundColor: ['#f87171', '#60a5fa', '#4ade80'],
                    borderWidth: 0
                }]
            },
            options: { responsive: true }
        });
    }

    // 2. Profitability Chart (Waterfall-ish)
    const ctxProfit = document.getElementById('profitability-chart');
    if (ctxProfit) {
        if (profitChartInstance) profitChartInstance.destroy();
        profitChartInstance = new Chart(ctxProfit, {
            type: 'bar',
            data: {
                labels: ['Ingresos', 'Costos Totales', 'Utilidad Neta'],
                datasets: [{
                    label: 'Monto ($)',
                    data: [currentData.facturacion, currentData.cf + currentData.cv, currentData.utilidad],
                    backgroundColor: ['#60a5fa', '#f87171', currentData.utilidad >= 0 ? '#4ade80' : '#ef4444'],
                    borderRadius: 4
                }]
            },
            options: { responsive: true, scales: { y: { beginAtZero: true } } }
        });
    }

    // 3. Break-Even Chart (Linear Intersection)
    const peCtx = document.getElementById('break-even-chart');
    if (peCtx) {
        if (breakEvenChartInstance) breakEvenChartInstance.destroy();

        // Simulating curve points: 0%, 50%, 100% (Current), 150% of current revenue
        const labels = ['0%', '50%', '100% (Actual)', '150%'];
        const currentRev = currentData.facturacion;
        const fixedCosts = currentData.cf;
        const totalVarCosts = currentData.cv;

        // Variable Cost Ratio (CV / Ventas)
        const vcRatio = currentRev > 0 ? totalVarCosts / currentRev : 0;

        // Data Points
        const revenues = [0, currentRev * 0.5, currentRev, currentRev * 1.5];
        const totalCostsLine = revenues.map(rev => fixedCosts + (rev * vcRatio));

        const breakEvenPoint = currentData.qe;

        breakEvenChartInstance = new Chart(peCtx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'Ventas',
                        data: revenues,
                        borderColor: '#22c55e', // Green
                        backgroundColor: '#22c55e',
                        borderWidth: 2,
                        tension: 0.1
                    },
                    {
                        label: 'Costos Totales',
                        data: totalCostsLine,
                        borderColor: '#ef4444', // Red
                        backgroundColor: '#ef4444',
                        borderWidth: 2,
                        tension: 0.1
                    }
                ]
            },
            options: {
                responsive: true,
                interaction: {
                    mode: 'index',
                    intersect: false,
                },
                plugins: {
                    title: {
                        display: true,
                        text: `Punto de Equilibrio: ${new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(breakEvenPoint)}`
                    },
                    tooltip: {
                        callbacks: {
                            label: function (context) {
                                let label = context.dataset.label || '';
                                if (label) {
                                    label += ': ';
                                }
                                if (context.parsed.y !== null) {
                                    label += new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(context.parsed.y);
                                }
                                return label;
                            }
                        }
                    }
                },
                scales: {
                    y: { beginAtZero: true }
                }
            }
        });
    }

    // 4. Update Smart Alerts
    renderSmartAlerts(currentData);
};

// --- Smart Alerts Implementation ---
const renderSmartAlerts = (data) => {
    const container = document.getElementById('smart-alerts-container');
    if (!container) return;

    container.innerHTML = '';
    container.classList.add('hidden');
    let alerts = [];

    const revenue = data.facturacion;
    const rent = appState.selectedBranchId === 'consolidated' ? 0 : (appState.branches.find(b => b.id === appState.selectedBranchId)?.data['alquiler-local'] || 0);
    const margin = data.margin;

    // RULE 1: Occupancy Cost (Rent / Revenue)
    if (rent > 0 && revenue > 0) {
        const occupancy = (rent / revenue) * 100;
        if (occupancy > 14) {
            alerts.push({ type: 'red', msg: `Alerta Costo Ocupación: El alquiler pesa un ${occupancy.toFixed(1)}% de la venta (ideal < 10%).` });
        } else if (occupancy > 10) {
            alerts.push({ type: 'yellow', msg: `Atención Costo Ocupación: El alquiler está en ${occupancy.toFixed(1)}% (zona de riesgo).` });
        }
    }

    // RULE 2: Net Margin
    if (margin < 8) {
        alerts.push({ type: 'red', msg: `Alerta de Rentabilidad: Margen neto bajo (${margin.toFixed(1)}%). Revisar estructura de costos.` });
    } else if (margin < 15) {
        alerts.push({ type: 'yellow', msg: `Margen Saludable: ${margin.toFixed(1)}%. Buen trabajo, pero hay oportunidad de mejora (Meta > 15%).` });
    } else {
        alerts.push({ type: 'green', msg: `Excelente Gestión: Margen neto del ${margin.toFixed(1)}% supera el objetivo.` });
    }

    // RULE 3: Break Even Status
    const totalCosts = data.cf + data.cv;
    if (revenue < totalCosts) {
        alerts.push({ type: 'red', msg: `Pérdida Operativa: Estás por debajo del Punto de Equilibrio actual.` });
    }

    // RULE 4: Stock Analysis & Seasonality (New Feature)
    const stock = data.stockData;
    if (stock && stock.diasCalle > 0) {
        const monthIndex = parseInt(appState.globalSettings.month);

        // Autumn/Winter Peak logic (March-June) -> Target: High stock for Father's Day (June)
        if ([2, 3, 4, 5].includes(monthIndex)) { // Mar, Apr, May, Jun
            if (monthIndex === 4 || monthIndex === 5) { // May or June specific check
                if (stock.diasCalle < 45) {
                    alerts.push({ type: 'yellow', msg: `Alerta Stock (Temporada Alta Invierno): Días en calle bajos (${stock.diasCalle.toFixed(0)}d). Se acerca el Día del Padre (15% venta anual), ¿estás suficientemente stockeado?` });
                } else {
                    alerts.push({ type: 'green', msg: `Stock Saludable: ${stock.diasCalle.toFixed(0)} días en calle, preparado para la demanda de invierno.` });
                }
            }
        }

        // Spring/Summer Peak logic (Aug-Dec) -> Target: High stock for Christmas (Dec)
        else if ([7, 8, 9, 10, 11].includes(monthIndex)) { // Aug-Dec
            if (monthIndex >= 9) { // Oct, Nov, Dec
                if (stock.diasCalle < 60) {
                    alerts.push({ type: 'red', msg: `CRÍTICO Stock (Navidad): Días en calle bajos (${stock.diasCalle.toFixed(0)}d). Diciembre es el 20-25% de tu venta anual. Riesgo de quiebre de stock.` });
                } else if (stock.diasCalle > 120) {
                    // Too much checking? Maybe irrelevant for Christmas build up, but good to know.
                } else {
                    alerts.push({ type: 'green', msg: `Estrategia Navidad: Stock robusto (${stock.diasCalle.toFixed(0)} días). Listo para el pico de ventas.` });
                }
            }
        }

        // Liquidation logic (July and Jan/Feb) -> Target: Low stock
        else if ([0, 1, 6].includes(monthIndex)) { // Jan, Feb, July
            if (stock.diasCalle > 90) {
                alerts.push({ type: 'red', msg: `Alerta Liquidación: Sobrestock (${stock.diasCalle.toFixed(0)} días) en período de liquidación. Riesgo de capital inmovilizado.` });
            } else if (stock.diasCalle < 30) {
                alerts.push({ type: 'green', msg: `Excelente Liquidación: Stock bajo (${stock.diasCalle.toFixed(0)} días), rotando inventario eficientemente.` });
            }
        }
    }

    if (alerts.length > 0) {
        container.classList.remove('hidden');
        alerts.forEach(a => {
            let colorClass = "";
            let icon = "";
            switch (a.type) {
                case 'red': colorClass = "bg-red-100 border-red-500 text-red-700"; icon = "🛑"; break;
                case 'yellow': colorClass = "bg-yellow-100 border-yellow-500 text-yellow-700"; icon = "⚠️"; break;
                case 'green': colorClass = "bg-green-100 border-green-500 text-green-700"; icon = "✅"; break;
            }

            const div = document.createElement('div');
            div.className = `${colorClass} border-l-4 p-2 rounded text-sm flex items-center gap-2`;
            div.innerHTML = `<span class="text-lg">${a.icon || icon}</span><span>${a.msg}</span>`;
            container.appendChild(div);
        });

        // RULE 5: Flexible Budget Analysis (Phase 4)
        if (appState.globalSettings.viewMode === 'actual' && appState.selectedBranchId !== 'consolidated') {
            const branch = appState.branches.find(b => b.id === appState.selectedBranchId);
            if (branch && branch.budgetData && Object.keys(branch.budgetData).length > 0) {
                const budgetResults = calculateBranchData(branch.budgetData);
                const budgetCVRatio = budgetResults.facturacion > 0 ? (budgetResults.cv / budgetResults.facturacion) : 0;
                const flexedCV = revenue * budgetCVRatio;

                const cvVariancePct = flexedCV > 0 ? ((data.cv - flexedCV) / flexedCV) * 100 : 0;

                const flexDiv = document.createElement('div');
                flexDiv.className = `bg-indigo-100 border-indigo-500 text-indigo-700 border-l-4 p-2 rounded text-sm flex items-center gap-2 mt-2`;

                if (cvVariancePct > 5) {
                    flexDiv.innerHTML = `<span class="text-lg">📊</span><span>Alerta Eficiencia: Tus costos variables son ${cvVariancePct.toFixed(1)}% mayores a lo esperado para este nivel de ventas (Ppto Flexible).</span>`;
                    container.appendChild(flexDiv);
                } else if (cvVariancePct < -10 && revenue > 0) {
                    flexDiv.innerHTML = `<span class="text-lg">📊</span><span>Eficiencia Extraordinaria: Costos variables ${Math.abs(cvVariancePct).toFixed(1)}% menores al ppto flexibilizado.</span>`;
                    container.appendChild(flexDiv);
                }
            }
        }
    }
};

// --- PDF Export Implementation ---
const exportToPDF = () => {
    try {
        if (!appState.branches || appState.branches.length === 0) {
            alert('No hay sucursales para exportar.');
            return;
        }

        // Create jsPDF instance
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF('p', 'mm', 'a4');

        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        let yPos = 20;

        const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
            'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
        const currentMonth = monthNames[parseInt(appState.globalSettings.month)];
        const currentYear = appState.globalSettings.year;

        // Header
        doc.setFontSize(20);
        doc.setFont('helvetica', 'bold');
        doc.text('REPORTE DE RENTABILIDAD', pageWidth / 2, yPos, { align: 'center' });

        yPos += 8;
        doc.setFontSize(12);
        doc.setFont('helvetica', 'normal');
        doc.text(`${currentMonth} ${currentYear}`, pageWidth / 2, yPos, { align: 'center' });

        yPos += 5;
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.text(`Generado: ${new Date().toLocaleDateString('es-AR')}`, pageWidth / 2, yPos, { align: 'center' });

        yPos += 10;
        doc.setDrawColor(0);
        doc.line(15, yPos, pageWidth - 15, yPos);
        yPos += 8;

        // Comparison Table
        if (appState.branches.length > 1) {
            doc.setFontSize(14);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(0);
            doc.text('Comparación de Sucursales', 15, yPos);
            yPos += 8;

            // Table headers
            const colWidths = [40, 30, 25, 25, 20, 30];
            const headers = ['Sucursal', 'Facturación', 'Cost. Var.', 'Cost. Fijos', 'Margen %', 'Utilidad'];

            doc.setFillColor(50, 50, 50);
            doc.rect(15, yPos - 5, pageWidth - 30, 8, 'F');

            doc.setFontSize(9);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(255);
            let xPos = 15;
            headers.forEach((header, i) => {
                doc.text(header, xPos + 2, yPos, { maxWidth: colWidths[i] - 4 });
                xPos += colWidths[i];
            });
            yPos += 8;

            // Table rows
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(0);
            let totals = { facturacion: 0, cv: 0, cf: 0, utilidad: 0 };

            appState.branches.forEach((branch, index) => {
                const results = calculateBranchData(branch.data);
                totals.facturacion += results.facturacion;
                totals.cv += results.cv;
                totals.cf += results.cf;
                totals.utilidad += results.utilidad;

                if (yPos > pageHeight - 30) {
                    doc.addPage();
                    yPos = 20;
                }

                // Alternating row colors
                if (index % 2 === 0) {
                    doc.setFillColor(245, 245, 245);
                    doc.rect(15, yPos - 5, pageWidth - 30, 7, 'F');
                }

                xPos = 15;
                doc.setFont('helvetica', 'bold');
                doc.text(branch.name.substring(0, 18), xPos + 2, yPos);
                xPos += colWidths[0];

                doc.setFont('helvetica', 'normal');
                doc.text(formatCurrency(results.facturacion), xPos + colWidths[1] - 2, yPos, { align: 'right' });
                xPos += colWidths[1];

                doc.text(formatCurrency(results.cv), xPos + colWidths[2] - 2, yPos, { align: 'right' });
                xPos += colWidths[2];

                doc.text(formatCurrency(results.cf), xPos + colWidths[3] - 2, yPos, { align: 'right' });
                xPos += colWidths[3];

                doc.text(results.margin.toFixed(1) + '%', xPos + colWidths[4] - 2, yPos, { align: 'right' });
                xPos += colWidths[4];

                if (results.utilidad < 0) doc.setTextColor(200, 0, 0);
                doc.setFont('helvetica', 'bold');
                doc.text(formatCurrency(results.utilidad), xPos + colWidths[5] - 2, yPos, { align: 'right' });
                doc.setTextColor(0);

                yPos += 7;
            });

            // Totals row
            doc.setFillColor(200, 200, 200);
            doc.rect(15, yPos - 5, pageWidth - 30, 8, 'F');

            xPos = 15;
            doc.setFont('helvetica', 'bold');
            doc.text('TOTAL', xPos + 2, yPos);
            xPos += colWidths[0];

            doc.text(formatCurrency(totals.facturacion), xPos + colWidths[1] - 2, yPos, { align: 'right' });
            xPos += colWidths[1];

            doc.text(formatCurrency(totals.cv), xPos + colWidths[2] - 2, yPos, { align: 'right' });
            xPos += colWidths[2];

            doc.text(formatCurrency(totals.cf), xPos + colWidths[3] - 2, yPos, { align: 'right' });
            xPos += colWidths[3];

            const totalMargin = totals.facturacion > 0 ? ((totals.facturacion - totals.cv) / totals.facturacion) * 100 : 0;
            doc.text(totalMargin.toFixed(1) + '%', xPos + colWidths[4] - 2, yPos, { align: 'right' });
            xPos += colWidths[4];

            if (totals.utilidad < 0) doc.setTextColor(200, 0, 0);
            doc.text(formatCurrency(totals.utilidad), xPos + colWidths[5] - 2, yPos, { align: 'right' });
            doc.setTextColor(0);

            yPos += 12;
        }


        // Detailed summaries for ALL branches
        appState.branches.forEach((branch, branchIndex) => {
            if (yPos > pageHeight - 90) {
                doc.addPage();
                yPos = 20;
            }

            const results = calculateBranchData(branch.data);

            doc.setFontSize(14);
            doc.setFont('helvetica', 'bold');
            doc.text(`Resumen Detallado - ${branch.name}`, 15, yPos);
            yPos += 8;

            const summaryData = [
                ['Facturación', formatCurrency(results.facturacion)],
                ['Costos Variables', formatCurrency(results.cv)],
                ['Contribución Marginal', formatCurrency(results.cm)],
                ['Margen %', results.margin.toFixed(1) + '%'],
                ['Costos Fijos', formatCurrency(results.cf)],
                ['UTILIDAD/PÉRDIDA', formatCurrency(results.utilidad)],
                ['Punto de Equilibrio', formatCurrency(results.qe)]
            ];

            doc.setFontSize(10);
            summaryData.forEach((row, index) => {
                if (index === 5) {  // Utilidad row
                    doc.setFillColor(results.utilidad >= 0 ? 220 : 240, results.utilidad >= 0 ? 255 : 220, results.utilidad >= 0 ? 220 : 220);
                } else if (index % 2 === 0) {
                    doc.setFillColor(250, 250, 250);
                } else {
                    doc.setFillColor(255, 255, 255);
                }
                doc.rect(15, yPos - 5, pageWidth - 30, 7, 'F');

                doc.setFont('helvetica', 'bold');
                doc.text(row[0], 17, yPos);
                doc.setFont('helvetica', index === 5 ? 'bold' : 'normal');
                doc.text(row[1], pageWidth - 17, yPos, { align: 'right' });
                yPos += 7;
            });

            // Add spacing between branches
            if (branchIndex < appState.branches.length - 1) {
                yPos += 8;
            }
        });

        yPos += 5;

        // Performance analysis
        if (appState.branches.length > 1) {
            if (yPos > pageHeight - 30) {
                doc.addPage();
                yPos = 20;
            }

            let best = { name: '', utilidad: -Infinity };
            let worst = { name: '', utilidad: Infinity };

            appState.branches.forEach(branch => {
                const results = calculateBranchData(branch.data);
                if (results.utilidad > best.utilidad) {
                    best = { name: branch.name.substring(0, 20), utilidad: results.utilidad };
                }
                if (results.utilidad < worst.utilidad) {
                    worst = { name: branch.name.substring(0, 20), utilidad: results.utilidad };
                }
            });

            doc.setFillColor(240, 245, 255);
            doc.rect(15, yPos - 2, pageWidth - 30, 20, 'F');

            doc.setFontSize(12);
            doc.setFont('helvetica', 'bold');
            doc.text('Análisis de Desempeño', 17, yPos + 3);

            doc.setFontSize(9);
            doc.setFont('helvetica', 'normal');
            yPos += 9;
            doc.text(`Mejor desempeño: ${best.name} con ${formatCurrency(best.utilidad)}`, 17, yPos);
            yPos += 5;
            doc.text(`${worst.utilidad < 0 ? 'Mayor pérdida' : 'Menor utilidad'}: ${worst.name} con ${formatCurrency(Math.abs(worst.utilidad))}`, 17, yPos);
        }

        // Footer
        doc.setFontSize(8);
        doc.setTextColor(150);
        doc.text('Generado por Analizador de Rentabilidad de Franquicias', pageWidth / 2, pageHeight - 10, { align: 'center' });
        doc.text(new Date().toLocaleString('es-AR'), pageWidth / 2, pageHeight - 6, { align: 'center' });

        // Save
        doc.save(`Reporte_${currentYear}_${currentMonth}.pdf`);
        alert('✓ PDF generado exitosamente!\n\nRevisalo en tu carpeta de Descargas.');

    } catch (error) {
        console.error('Error generando PDF:', error);
        alert('Error al generar PDF: ' + error.message);
    }
};

// --- Initialization ---
const DB_NAME = 'FranchiseDbHandleStore';
const DB_STORE = 'handles';

const initDB = () => {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onerror = (event) => reject('IndexedDB error');
        request.onsuccess = (event) => resolve(event.target.result);
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
        };
    });
};

const saveHandle = async (handle) => {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, 'readwrite');
        const store = tx.objectStore(DB_STORE);
        const req = store.put(handle, 'db_handle');
        req.onsuccess = () => resolve();
        req.onerror = () => reject();
    });
};

const getHandle = async () => {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, 'readonly');
        const store = tx.objectStore(DB_STORE);
        const req = store.get('db_handle');
        req.onsuccess = (e) => resolve(e.target.result);
        req.onerror = () => reject();
    });
};


window.addEventListener('load', async () => {
    const monthSelect = document.getElementById('report-month-select');
    if (monthSelect) monthSelect.value = appState.globalSettings.month;
    const yearInput = document.getElementById('report-year-input');
    if (yearInput) yearInput.value = appState.globalSettings.year;

    loadState();

    try {
        const handle = await getHandle();
        if (handle) {
            fileHandle = handle;
            updateDbStatus(handle.name, false);
        }
    } catch (err) { console.warn("Could not retrieve DB handle", err); }

    const allInputs = [...branchInputIds, ...centralInputIds, 'report-month-select', 'report-year-input'];
    allInputs.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            if (id !== 'report-month-select' && id !== 'report-year-input') {
                el.addEventListener('input', () => formatInputValue(el));
                el.addEventListener('blur', () => formatInputValue(el));
                el.addEventListener('change', updateAndSave);
            } else {
                // For month/year selectors, use special handler
                el.addEventListener('change', handleMonthYearChange);
            }

            // Auto-calculate IIBB (3.5%) when Facturación changes
            if (id === 'facturacion-mensual') {
                el.addEventListener('input', () => {
                    const val = parseFormattedNumber(el.value);
                    const iibbVal = val * 0.035;
                    const iibbInput = document.getElementById('iibb');
                    if (iibbInput) {
                        iibbInput.value = formatNumberForInput(iibbVal);
                        formatInputValue(iibbInput); // Apply $ formatting
                    }

                    // Auto-calculate CMV (Facturación / 2.40)
                    const cmvVal = val / 2.40;
                    const cmvInput = document.getElementById('cmv-mensual');
                    if (cmvInput) {
                        cmvInput.value = formatNumberForInput(cmvVal);
                        formatInputValue(cmvInput);
                    }
                });
            }
        }
    });

    try {
        const addBranchBtn = document.getElementById('add-branch-btn');
        if (addBranchBtn) addBranchBtn.addEventListener('click', () => addBranch());

        // Connect DB Button
        const connectDbBtn = document.getElementById('connect-db-btn');
        if (connectDbBtn) {
            connectDbBtn.addEventListener('click', async () => {
                try {
                    const [handle] = await window.showOpenFilePicker({
                        types: [{ description: 'JSON Database', accept: { 'application/json': ['.json'] } }],
                        multiple: false
                    });
                    fileHandle = handle;
                    await saveHandle(handle);
                    updateDbStatus(handle.name, true);
                    alert("Base de datos conectada. Los cambios se guardarán automáticamente.");
                    const file = await fileHandle.getFile();
                    const contents = await file.text();
                    const dbData = JSON.parse(contents);
                    if (dbData.appState) {
                        appState = dbData.appState;
                        saveState();
                        location.reload();
                    }
                } catch (err) { console.error(err); }
            });
        }

        // Save History Button
        const saveHistBtn = document.getElementById('save-history-btn');
        if (saveHistBtn) saveHistBtn.addEventListener('click', saveCurrentMonthToHistory);

        // Clean History Button
        const cleanHistBtn = document.getElementById('clean-history-btn');
        if (cleanHistBtn) cleanHistBtn.addEventListener('click', cleanEmptyHistoryData);

        // Growth Input
        const growthInput = document.getElementById('growth-rate-input');
        if (growthInput) growthInput.addEventListener('change', renderEvolutionCharts);

        // Annual Comparison Events
        const compBtn = document.getElementById('run-comparison-btn');
        if (compBtn) {
            compBtn.addEventListener('click', renderComparisonChart);
            // Also populate selectors on load/change
            populateYearSelectors();
        }


        // View Mode Buttons
        const realBtn = document.getElementById('view-mode-real');
        const budgetBtn = document.getElementById('view-mode-budget');
        if (realBtn) realBtn.addEventListener('click', () => switchViewMode('actual'));
        if (budgetBtn) budgetBtn.addEventListener('click', () => switchViewMode('budget'));

    } catch (error) { console.error('Error attaching event listeners:', error); }

    window.addEventListener('beforeunload', (event) => updateAndSave());
});

// --- PHASE 4: Advanced Analytical Charts ---

let waterfallChartInstance = null;

const renderWaterfallChart = (actual, budget) => {
    const container = document.getElementById('waterfall-container');
    const chartCtx = document.getElementById('waterfall-chart');
    if (!container || !chartCtx) return;

    container.classList.remove('hidden');

    // Decompose Delta Profit
    // 1. Volume Effect: (RealSales - BudgetSales) * Budget CM%
    const budgetMarginRatio = (budget.facturacion > 0) ? (budget.cm / budget.facturacion) : 0;
    const volEffect = (actual.facturacion - budget.facturacion) * budgetMarginRatio;

    // 2. Offer/Margin Effect: RealSales * (RealCM% - BudgetCM%)
    const actualMarginRatio = (actual.facturacion > 0) ? (actual.cm / actual.facturacion) : 0;
    const priceEffect = actual.facturacion * (actualMarginRatio - budgetMarginRatio);

    // 3. Cost Effect: Actual Utilidad - Budget Utilidad - VolEffect - PriceEffect
    const costEffect = (actual.utilidad - budget.utilidad) - volEffect - priceEffect;

    const data = [
        budget.utilidad,
        volEffect,
        priceEffect,
        costEffect,
        actual.utilidad
    ];

    const labels = ['Ppto', 'Volumen', 'Ofertas', 'Gastos', 'Real'];
    const backgrounds = [
        '#64748b', // Slate 500
        volEffect >= 0 ? '#10b981' : '#f43f5e', // Emerald : Rose
        priceEffect >= 0 ? '#10b981' : '#f43f5e',
        costEffect >= 0 ? '#10b981' : '#f43f5e',
        '#6366f1' // Indigo 500 (Final)
    ];

    if (waterfallChartInstance) waterfallChartInstance.destroy();
    waterfallChartInstance = new Chart(chartCtx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: backgrounds,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (context) => `${context.label}: ${formatCurrency(context.parsed.y)}`
                    }
                }
            },
            scales: {
                y: {
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    ticks: { color: '#9ca3af', font: { size: 10 } }
                },
                x: {
                    grid: { display: false },
                    ticks: { color: '#9ca3af', font: { size: 10 } }
                }
            }
        }
    });

    // Update Summary
    const summary = document.getElementById('waterfall-summary');
    if (summary) {
        summary.innerHTML = `
            <div class="p-2 border border-gray-700 rounded bg-gray-800 bg-opacity-40">
                <span class="block text-gray-500 uppercase">Efecto Volumen</span>
                <span class="font-bold ${volEffect >= 0 ? 'text-green-400' : 'text-red-400'}">${formatCurrency(volEffect)}</span>
            </div>
            <div class="p-2 border border-gray-700 rounded bg-gray-800 bg-opacity-40">
                <span class="block text-gray-500 uppercase">Efecto Ofertas Kevingston</span>
                <span class="font-bold ${priceEffect >= 0 ? 'text-green-400' : 'text-red-400'}">${formatCurrency(priceEffect)}</span>
            </div>
        `;
    }
};

const renderCashFlowBridge = (results) => {
    // Basic Accrual to Cash Adjustment
    const stockInv = (results.stockData.invFinal - results.stockData.invInicial);
    const opCash = results.utilidad - stockInv;

    const advisorHint = document.getElementById('kevingston-hint');
    if (advisorHint && Math.abs(stockInv) > 1000) {
        const type = stockInv > 0 ? 'INVERSIÓN' : 'LIBERACIÓN';
        const color = stockInv > 0 ? 'text-orange-400' : 'text-green-400';
        advisorHint.innerHTML += `<br><br><span class="${color} font-bold">${type} EN STOCK:</span> Estás ${stockInv > 0 ? 'inmovilizando' : 'liberando'} ${formatCurrency(Math.abs(stockInv))} en mercadería. Tu caja estimada es **${formatCurrency(opCash)}**.`;
    }
};

const renderSensitivityHeatmap = (baseResults) => {
    const table = document.getElementById('sensitivity-table');
    if (!table) return;

    const priceMods = [-10, -5, 0, 5, 10]; // Variation in Price/Offer %
    const volMods = [-20, -10, 0, 10, 20]; // Variation in Volume %

    let html = '<thead><tr><th class="p-1 border border-slate-700 text-slate-500">Oferta \\ Vol</th>';
    volMods.forEach(v => {
        html += `<th class="p-1 border border-slate-700 text-indigo-400">${v > 0 ? '+' : ''}${v}%</th>`;
    });
    html += '</tr></thead><tbody>';

    priceMods.forEach(p => {
        html += `<tr><td class="p-1 border border-slate-700 font-bold text-slate-300 font-mono">${p > 0 ? '+' : ''}${p}%</td>`;
        volMods.forEach(v => {
            // Calculate hypothetical outcome
            const pMod = 1 + (p / 100);
            const vMod = 1 + (v / 100);

            const newRevenue = baseResults.facturacion * pMod * vMod;
            const newCV = baseResults.cv * vMod; // Assuming CV is strictly variable with volume
            const newUtilidad = newRevenue - newCV - baseResults.cf;

            const isPositive = newUtilidad > 0;
            const intensity = Math.min(Math.abs(newUtilidad) / (baseResults.facturacion * 0.1 || 1), 0.8);

            const bgColor = isPositive
                ? `rgba(16, 185, 129, ${0.1 + intensity})`
                : `rgba(244, 63, 94, ${0.1 + intensity})`;

            html += `<td class="p-1 border border-slate-700 text-center" style="background-color: ${bgColor}; color: ${isPositive ? '#4ade80' : '#fb7185'}">
                ${formatCurrency(newUtilidad).replace('ARS', '')}
            </td>`;
        });
        html += '</tr>';
    });

    html += '</tbody>';
    table.innerHTML = html;
};

const loadDemoData = () => {
    // 1. Ensure we have a branch
    if (appState.branches.length === 0) {
        addBranch("Kevingston Demo Store");
    }

    appState.selectedBranchId = appState.branches[0].id;
    const branch = appState.branches[0];

    // 2. Set realistic budget for June (Father's Day Peak)
    appState.globalSettings.month = 5; // June

    branch.budgetData = {
        'facturacion-mensual': 6500000,
        'cmv-mensual': 2700000,
        'alquiler-local': 600000,
        'sueldos': 450000,
        'cargas-sociales': 120000,
        'cantidad-tickets': 1200,
        'unidades-vendidas': 1800,
        'iibb': 227500,
        'inv-inicial': 8000000,
        'inv-final': 8200000
    };

    // 3. Set realistic actual data with variations (Price & Volume)
    // We sold less volume but at higher prices (less offers)
    branch.data = {
        'facturacion-mensual': 6200000,
        'cmv-mensual': 2500000,
        'alquiler-local': 620000, // Inflation on rent
        'sueldos': 450000,
        'cargas-sociales': 120000,
        'cantidad-tickets': 1050, // Lower volume
        'unidades-vendidas': 1500,
        'iibb': 217000,
        'inv-inicial': 8000000,
        'inv-final': 8150000
    };

    // 4. Update UI
    appState.globalSettings.viewMode = 'actual';
    updateUIFromData();
    calculateAndDisplay();
    saveState();

    alert("🚀 Datos de Demo cargados para JUNIO. \n\nRevisa el 'Puente de Utilidad' para ver por qué la utilidad varió respecto al presupuesto de $6.5M.");
};

// --- Power BI Export Function ---
const exportForPowerBI = () => {
    try {
        if (!appState.branches || appState.branches.length === 0) {
            alert('No hay sucursales para exportar. Agrega al menos una sucursal con datos.');
            return;
        }

        // CSV Headers
        const headers = [
            'Sucursal',
            'Mes',
            'Año',
            'Periodo',
            'Facturación',
            'Costos Variables',
            'Costos Fijos',
            'Contribución Marginal',
            'Margen Contribución %',
            'Punto Equilibrio $',
            'Utilidad/Pérdida',
            'Margen Neto %',
            'CMV',
            'Comisiones',
            'Costos POS',
            'Imp Débito',
            'Imp Crédito',
            'Packaging',
            'Tasa Seg e Higiene',
            'Tasa Publicidad',
            'Comisión Tarjetas',
            'IIBB',
            'Mantenimiento Local',
            'Promociones',
            'Descuentos',
            'Otros Variables',
            'Alquiler',
            'Sueldos',
            'Cargas Sociales',
            'Electricidad',
            'Gas',
            'Agua',
            'Internet',
            'Telefonía',
            'Seguros',
            'ABL',
            'Abono Sistema',
            'Mant Cta Bancaria',
            'Honorarios',
            'Royalty',
            'Marketing Central',
            'Otros Fijos',
            'Cantidad Tickets',
            'Unidades Vendidas',
            'Ticket Promedio',
            'UPT',
            'Inventario Inicial',
            'Compras Mes',
            'Inventario Final',
            'Stock Promedio',
            'Rotación Stock',
            'Días en Calle'
        ];

        const rows = [];
        const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
            'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

        // Process each branch
        appState.branches.forEach(branch => {
            // Process historical data
            if (branch.history && branch.history.length > 0) {
                branch.history.forEach(entry => {
                    const data = entry.data;
                    const results = entry.results || calculateBranchData(data);
                    const monthIndex = parseInt(entry.month);
                    const year = entry.year;
                    const periodo = `${monthNames[monthIndex]} ${year}`;

                    const row = [
                        branch.name,
                        monthNames[monthIndex],
                        year,
                        periodo,
                        results.facturacion || 0,
                        results.cv || 0,
                        results.cf || 0,
                        results.cm || 0,
                        results.margin || 0,
                        results.qe || 0,
                        results.utilidad || 0,
                        results.facturacion > 0 ? ((results.utilidad / results.facturacion) * 100) : 0,
                        // Costos Variables detallados
                        data['cmv-mensual'] || 0,
                        data['comisiones-totales'] || 0,
                        data['costos-pos-totales'] || 0,
                        data['impuesto-debito-total'] || 0,
                        data['impuesto-credito-total'] || 0,
                        data['packaging-total'] || 0,
                        data['tasa-seguridad-higiene'] || 0,
                        data['tasa-publicidad'] || 0,
                        data['comision-tarjetas'] || 0,
                        data['iibb'] || 0,
                        data['mantenimiento-local'] || 0,
                        data['promociones-total'] || 0,
                        data['descuentos-total'] || 0,
                        data['otros-variables-total'] || 0,
                        // Costos Fijos detallados
                        data['alquiler-local'] || 0,
                        data['sueldos'] || 0,
                        data['cargas-sociales'] || 0,
                        data['electricidad'] || 0,
                        data['gas'] || 0,
                        data['agua'] || 0,
                        data['internet'] || 0,
                        data['telefonia'] || 0,
                        data['seguros'] || 0,
                        data['abl'] || 0,
                        data['abono-sistema'] || 0,
                        data['mantenimiento-cuenta'] || 0,
                        data['honorarios-sucursal'] || 0,
                        data['royalty-sucursal'] || 0,
                        data['marketing-publicidad-sucursal'] || 0,
                        data['otros-cf'] || 0,
                        // Ventas
                        data['cantidad-tickets'] || 0,
                        data['unidades-vendidas'] || 0,
                        results.salesStats ? results.salesStats.avgTicket : 0,
                        results.salesStats ? results.salesStats.upt : 0,
                        // Stock
                        data['inv-inicial'] || 0,
                        data['compras-mes'] || 0,
                        data['inv-final'] || 0,
                        results.stockData ? results.stockData.stockPromedio : 0,
                        results.stockData ? results.stockData.rotacion : 0,
                        results.stockData ? results.stockData.diasCalle : 0
                    ];

                    rows.push(row);
                });
            }
        });

        if (rows.length === 0) {
            alert('No hay datos históricos para exportar. Guarda al menos un mes en el histórico usando el botón "Guardar Mes en Histórico".');
            return;
        }

        // Build CSV content
        let csvContent = headers.join(',') + '\n';
        rows.forEach(row => {
            // Format numbers and escape quotes
            const formattedRow = row.map(cell => {
                if (typeof cell === 'string') {
                    return `"${cell.replace(/"/g, '""')}"`;
                }
                return cell;
            });
            csvContent += formattedRow.join(',') + '\n';
        });

        // Create download
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);

        const timestamp = new Date().toISOString().slice(0, 10);
        const filename = `Rentabilidad_PowerBI_${timestamp}.csv`;

        link.setAttribute('href', url);
        link.setAttribute('download', filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        alert(`✓ Exportación exitosa!\n\nArchivo: ${filename}\n\nDatos exportados:\n- ${appState.branches.length} sucursales\n- ${rows.length} registros mensuales\n- ${headers.length} columnas\n\nYa puedes importar este archivo en Power BI Desktop.`);

    } catch (error) {
        console.error('Error en exportación Power BI:', error);
        alert('Error al exportar datos. Revisa la consola para más detalles.');
    }
};

// --- Supabase Cloud Sync Logic ---
let supabaseClient = null;

const initSupabase = () => {
    const urlInput = document.getElementById('supabase-url');
    const keyInput = document.getElementById('supabase-key');
    const userInput = document.getElementById('supabase-user-id');

    if (!urlInput || !keyInput || !userInput) return;

    const url = urlInput.value.trim();
    const key = keyInput.value.trim();
    const userId = userInput.value.trim();

    if (!url || !key || !userId) {
        updateCloudStatus('Configuración Incompleta', 'orange');
        return;
    }

    try {
        if (typeof supabase === 'undefined') {
            console.error('Supabase SDK no cargado.');
            updateCloudStatus('Error: SDK no cargado', '#f87171');
            return;
        }
        supabaseClient = supabase.createClient(url, key);
        appState.cloudConfig = { url, key, userId, enabled: true };
        updateCloudStatus('Conectado / Sincronizado', '#4ade80');
        loadFromSupabase(); // Try to load on init
    } catch (err) {
        console.error('Error al inicializar Supabase:', err);
        updateCloudStatus('Error de Conexión', '#f87171');
    }
};

const updateCloudStatus = (text, color) => {
    const statusEl = document.getElementById('cloud-status');
    if (statusEl) {
        statusEl.textContent = text;
        statusEl.style.color = color;
    }
};

const saveToSupabase = async () => {
    if (!supabaseClient || !appState.cloudConfig || !appState.cloudConfig.userId) return;

    try {
        const { error } = await supabaseClient
            .from('app_data')
            .upsert({
                user_id: appState.cloudConfig.userId,
                state: appState,
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id' });

        if (error) throw error;
        console.log('Sincronizado con la nube exitosamente');
        updateCloudStatus('Nube: Al día', '#4ade80');
    } catch (err) {
        console.error('Error al guardar en Supabase:', err);
        updateCloudStatus('Error de Sincro', '#f87171');
    }
};

const loadFromSupabase = async () => {
    if (!supabaseClient || !appState.cloudConfig || !appState.cloudConfig.userId) return;

    try {
        const { data, error } = await supabaseClient
            .from('app_data')
            .select('state')
            .eq('user_id', appState.cloudConfig.userId)
            .single();

        if (error) {
            if (error.code === 'PGRST116') {
                console.log('No se encontraron datos previos en la nube para este usuario.');
                return;
            }
            throw error;
        }

        if (data && data.state) {
            // Confirm with user if they want to overwrite local with cloud
            const useCloud = confirm('¿Deseas cargar los datos desde la nube? Esto reemplazará los datos locales actuales.');
            if (useCloud) {
                // Preserve current cloud config to avoid loops or disconnects
                const currentCloudConfig = JSON.parse(JSON.stringify(appState.cloudConfig));
                appState = data.state;
                appState.cloudConfig = currentCloudConfig;

                updateUIFromData();
                calculateAndDisplay();
                alert('✓ Datos cargados desde la nube.');
            }
        }
    } catch (err) {
        console.error('Error al cargar de Supabase:', err);
    }
};

// Event Listeners for Cloud
document.getElementById('toggle-cloud-btn')?.addEventListener('click', () => {
    const panel = document.getElementById('cloud-config-panel');
    panel.classList.toggle('hidden');
});

document.getElementById('save-cloud-config-btn')?.addEventListener('click', () => {
    initSupabase();
    saveToSupabase();
    saveState(); // Save config to localstorage
});
