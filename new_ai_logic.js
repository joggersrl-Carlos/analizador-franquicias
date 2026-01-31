// --- AI Assistant Logic ---
let CURRENT_MODEL = localStorage.getItem('gemini_model_id') || 'gemini-1.5-flash';

const getApiKey = () => {
    const input = document.getElementById('google-gemini-token');
    if (input && input.value) {
        localStorage.setItem('gemini_api_key', input.value);
        return input.value;
    }
    return localStorage.getItem('gemini_api_key') || '';
};

const autoConfigureModel = async (apiKey) => {
    try {
        console.log("Auto-configuring model...");
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
        if (!response.ok) {
            console.warn("Failed to list models, keeping default:", CURRENT_MODEL);
            return;
        }

        const data = await response.json();
        if (data.models) {
            // Filter models that support generateContent
            const models = data.models.filter(m => m.supportedGenerationMethods && m.supportedGenerationMethods.includes('generateContent'));

            // Preference logic: Flash -> Pro -> Any
            let chosen = models.find(m => m.name.includes('gemini-1.5-flash'));
            if (!chosen) chosen = models.find(m => m.name.includes('gemini-1.0-pro'));
            if (!chosen && models.length > 0) chosen = models[0];

            if (chosen) {
                // The API returns names like "models/gemini-1.5-flash"
                // The generateContent URL expects "models/gemini-1.5-flash" usually, 
                // or sometimes just "gemini-1.5-flash". 
                // Let's use the exact name returned by the API to be safe, removing 'models/' prefix if the fetch URL adds it again?
                // Wait, standard usage is `v1beta/models/MODEL_NAME:generateContent`. 
                // If chosen.name is "models/gemini-1.5-flash", and we put it in `v1beta/models/${CURRENT_MODEL}:...`, it becomes `models/models/...`.
                // So we MUST strip "models/" prefix.

                let cleanName = chosen.name.replace('models/', '');
                CURRENT_MODEL = cleanName;
                localStorage.setItem('gemini_model_id', cleanName);
                console.log("Auto-configured AI Model:", cleanName);

                // Update UI feedback immediately
                const feedback = document.getElementById('api-key-status');
                if (feedback) {
                    feedback.textContent = `Modelo detectado: ${cleanName} ✓`;
                    feedback.className = "text-[10px] text-green-600 mt-1";
                }
            }
        }
    } catch (e) {
        console.warn("Could not auto-configure model:", e);
    }
};

// Load API Key on start and setup listeners
window.addEventListener('load', () => {
    const savedKey = localStorage.getItem('gemini_api_key');
    const input = document.getElementById('google-gemini-token');

    if (input) {
        if (savedKey) {
            input.value = savedKey;
            // Show that we loaded a saved key
            const feedback = document.getElementById('api-key-status');
            if (feedback) {
                feedback.textContent = "✓ Clave guardada y cargada automáticamente";
                feedback.className = "text-[10px] text-green-600 mt-1 font-medium";
            }
        }

        // Auto-save on change/blur with better feedback
        const saveKey = async () => {
            const key = input.value.trim();
            if (key) {
                localStorage.setItem('gemini_api_key', key);

                // Visual feedback of saving
                const feedback = document.getElementById('api-key-status');
                if (feedback) {
                    feedback.textContent = "⏳ Verificando y guardando...";
                    feedback.className = "text-[10px] text-blue-600 mt-1";
                }

                // Try to config model when key changes
                await autoConfigureModel(key);

                // Show success message
                if (feedback) {
                    feedback.textContent = "✓ Clave guardada. No necesitas ingresarla de nuevo.";
                    feedback.className = "text-[10px] text-green-600 mt-1 font-medium";
                }
            }
        };

        input.addEventListener('change', saveKey);
        input.addEventListener('blur', saveKey);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                saveKey();
                input.blur();
            }
        });
    }
});

const callGeminiAPI = async (prompt) => {
    const apiKey = getApiKey().trim();
    if (!apiKey) {
        alert("Por favor, ingresa tu Google Gemini API Key para usar el asistente.");
        document.getElementById('google-gemini-token').focus();
        return;
    }

    // Try auto-config if we haven't successfully done it yet or are on default
    if (!localStorage.getItem('gemini_model_id')) {
        await autoConfigureModel(apiKey);
    }

    document.getElementById('ai-modal').classList.add('open');
    document.getElementById('ai-loading').style.display = 'block';
    document.getElementById('ai-response').style.display = 'none';

    try {
        // Use the configured CURRENT_MODEL
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${CURRENT_MODEL}:generateContent?key=${apiKey}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                contents: [{
                    parts: [{
                        text: prompt
                    }]
                }]
            })
        });

        if (!response.ok) {
            let errorMsg = response.statusText;
            try {
                const errorData = await response.json();
                if (errorData.error && errorData.error.message) {
                    errorMsg = errorData.error.message;
                }
            } catch (e) { /* ignore json parse error */ }
            throw new Error(`API Error: ${response.status} - ${errorMsg}`);
        }

        const data = await response.json();

        if (!data.candidates || data.candidates.length === 0) {
            throw new Error("No response generated by AI.");
        }

        const text = data.candidates[0].content.parts[0].text;

        // Simple formatting
        let html = text
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\*(.*?)\*/g, '<em>$1</em>')
            .replace(/(\n\s*){2,}/g, '</p><p>')
            .replace(/\n(\d\.)/g, '<br/>$1')
            .replace(/\n(-|\*)/g, '<br/>&bull;');

        document.getElementById('ai-response').innerHTML = `<p>${html}</p>`;
        document.getElementById('ai-loading').style.display = 'none';
        document.getElementById('ai-response').style.display = 'block';

    } catch (error) {
        console.error("Error calling Gemini API:", error);

        // Detailed error for user
        let message = `Error (${CURRENT_MODEL}). Verifica tu API Key.`;
        if (error.message.includes('404')) message = `El modelo ${CURRENT_MODEL} no está disponible para tu clave.`;
        if (error.message.includes('400')) message = `Clave inválida o petición mal formada.`;

        document.getElementById('ai-response').innerHTML = `
            <p class="text-red-500 font-bold mb-2">${message}</p>
            <p class="text-xs text-mono bg-gray-100 p-2 rounded">${error.message}</p>
        `;
        document.getElementById('ai-loading').style.display = 'none';
        document.getElementById('ai-response').style.display = 'block';
    }
};

const getStrategicAnalysis = () => {
    const data = JSON.stringify(appState);
    const prompt = `Actúa como un consultor de negocios experto en franquicias. Analiza los siguientes datos de la franquicia (en formato JSON) y proporciona un análisis estratégico de rentabilidad. Identifica fortalezas, debilidades y oportunidades de mejora. Sé conciso y directo.\n\nDatos: ${data}`;
    document.getElementById('ai-modal-title').innerText = "Análisis Estratégico";
    callGeminiAPI(prompt);
};

const getSalesForecast = () => {
    const data = JSON.stringify(appState);
    const prompt = `Basándote en los datos actuales de la franquicia (JSON), proporciona una estimación cualitativa y consejos para la proyección de ventas del próximo mes. Considera factores estacionales típicos si los hay. ¿Qué acciones concretas recomiendas para aumentar la facturación?\n\nDatos: ${data}`;
    document.getElementById('ai-modal-title').innerText = "Proyección de Ventas";
    callGeminiAPI(prompt);
};

const getMarketingIdeas = () => {
    const month = appState.globalSettings.month;
    const prompt = `Genera 5 ideas de marketing creativas y de bajo costo para una franquicia, específicas para el mes de ${month}. Enfócate en acciones que puedan aumentar el tráfico al local o la venta promedio.`;
    document.getElementById('ai-modal-title').innerText = "Ideas de Marketing";
    callGeminiAPI(prompt);
};

const getInventoryAnalysis = () => {
    const data = JSON.stringify(appState);
    const prompt = `Analiza la estructura de costos variables (Costo de Mercadería) de las sucursales según estos datos (JSON). ¿Duduce algún problema de inventario o margen? Da consejos sobre cómo optimizar la gestión de inventario y reducir desperdicios.\n\nDatos: ${data}`;
    document.getElementById('ai-modal-title').innerText = "Gestión de Inventario";
    callGeminiAPI(prompt);
};

const getPriceOptimization = () => {
    const data = JSON.stringify(appState);
    const prompt = `Revisa los márgenes de las sucursales en estos datos (JSON). ¿Sugieres algún ajuste en la estrategia de precios? ¿Cómo podría un pequeño aumento de precios impactar en la utilidad neta considerando la estructura de costos actual?\n\nDatos: ${data}`;
    document.getElementById('ai-modal-title').innerText = "Optimización de Precios";
    callGeminiAPI(prompt);
};

const getInflationImpact = () => {
    const data = JSON.stringify(appState);
    const prompt = `Simula un escenario de inflación del 10% en Costos Fijos y 5% en Costos de Mercadería para estos datos (JSON). ¿Cómo afectaría esto a la rentabilidad (Utilidad Neta)? ¿Qué medidas preventivas sugieres?\n\nDatos: ${data}`;
    document.getElementById('ai-modal-title').innerText = "Simulación de Inflación";
    callGeminiAPI(prompt);
};
