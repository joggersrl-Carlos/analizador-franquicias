            // Variable Costs (monthly totals)
            'cmv-mensual', 'comisiones-totales', 'costos-pos-totales',
            'impuesto-debito-total', 'impuesto-credito-total', 'packaging-total',
            'tasa-seguridad-higiene', 'tasa-publicidad', 'comision-tarjetas', 'iibb', 'mantenimiento-local',
            'otros-variables-total',
            // Fixed Costs
            'alquiler-local', 'sueldos',
            'electricidad', 'gas', 'agua', 'internet', 'telefonia',
            'seguros', 'abl', 'abono-sistema', 'mantenimiento-cuenta', 'otros-cf',
            // Monthly Revenue
            'facturacion-mensual'
        ];

        const centralInputIds = [
            'sueldo-gerente', 'alquiler-oficina', 'honorarios-central', 'marketing-central', 'desarrollo-producto', 'cargas-sociales-central', 'royalty'
        ];
        let currentCalculatedData = {}; // Cache para los datos calculados

        // --- LÃ³gica de Negocio Estacional ---
        const getBusinessCycleInfo = () => {
