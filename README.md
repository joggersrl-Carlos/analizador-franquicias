# 📊 Analizador de Rentabilidad de Franquicias

Aplicación web para análisis de rentabilidad y punto de equilibrio de franquicias de indumentaria, con soporte multi-sucursal y asistente de negocios con IA.

## ✨ Características Principales

### 📈 Análisis Financiero Completo
- **Cálculo de Punto de Equilibrio**: Determina las unidades y facturación necesarias para cubrir costos
- **Análisis de Rentabilidad**: Calcula contribución marginal, margen y utilidad/pérdida
- **Gestión de Inventario**: Calcula CMV (Costo de Mercadería Vendida) automáticamente
- **Vista Consolidada**: Analiza el rendimiento total de todas las sucursales

### 🏢 Multi-Sucursal
- Gestiona múltiples sucursales independientes
- Compara rendimiento entre sucursales
- Vista consolidada con costos centrales
- Datos persistentes por sucursal

### 🤖 Asistente de Negocios con IA
Integración con Gemini AI para obtener:
1. Análisis estratégico de rentabilidad
2. Proyecciones de ventas
3. Ideas de marketing estacional
4. Análisis de gestión de inventario
5. Optimización de precios
6. Simulación de impacto inflacionario
7. Comparación entre sucursales

### 📅 Análisis Estacional
El sistema reconoce automáticamente el ciclo de negocio según el mes:
- **Marzo-Junio**: Compra/Pico Otoño-Invierno (incluye Día del Padre)
- **Julio-Agosto**: Liquidación Invierno
- **Septiembre-Diciembre**: Compra/Pico Primavera-Verano (incluye Navidad)
- **Enero-Febrero**: Liquidación Verano

### 💾 Persistencia de Datos
- Guardado automático en localStorage
- Los datos persisten entre sesiones
- Indicador visual de guardado

### 📄 Exportación
- Exporta resúmenes a PDF con html2canvas y jsPDF
- **Exporta datos completos a JSON** para respaldo
- **Importa datos desde JSON** para restaurar información
- Nombres de archivo con fecha automática

## 🚀 Uso

### Instalación
No requiere instalación. Simplemente abre el archivo `index.html` en tu navegador web.

### Primeros Pasos

1. **Crear una Sucursal**
   - Ingresa el nombre de la sucursal en el campo "Nombre de nueva sucursal"
   - Haz clic en "Agregar Sucursal"

2. **Configurar Fecha del Reporte**
   - Selecciona el mes y año del análisis en "Controles Globales"

3. **Ingresar Datos**
   - **Sección 1 - Costos Variables (CVu)**: Costos por prenda vendida
   - **Sección 2 - Costos Fijos (CF)**: Costos mensuales de la sucursal
   - **Sección 3 - Precio y Unidades**: Precio promedio y cantidad vendida
   - **Sección 4 - Inventario** (Opcional): Para calcular CMV automáticamente
   - **Sección 5 - Costos Centrales**: Costos compartidos entre sucursales

4. **Ver Resultados**
   - El panel derecho muestra automáticamente:
     - Contribución Marginal
     - Margen de Contribución %
     - Punto de Equilibrio (unidades y facturación)
     - Utilidad/Pérdida

5. **Usar el Asistente IA** (Opcional)
   - Configura tu API Key de Gemini (ver sección de configuración)
   - Haz clic en cualquiera de las opciones del asistente
   - Recibe análisis y recomendaciones personalizadas

6. **Exportar/Importar Datos**
   - **Exportar Datos (Respaldo)**: Descarga todos tus datos en formato JSON
   - **Importar Datos (Restaurar)**: Carga un archivo de respaldo para restaurar tus datos
   - Recomendación: Exporta tus datos regularmente como respaldo

## ⚙️ Configuración de API Key de Gemini

Para usar el Asistente de Negocios IA:

1. Obtén una API Key gratuita de Google AI Studio: https://makersuite.google.com/app/apikey
2. Abre el archivo `index.html` en un editor de texto
3. Busca la línea `const API_KEY = "";` (aproximadamente línea 492)
4. Reemplaza con tu clave: `const API_KEY = "TU_API_KEY_AQUI";`
5. Guarda el archivo

> **⚠️ Importante**: Nunca compartas tu API Key públicamente. Si vas a compartir este archivo, elimina la clave primero.

## 📊 Estructura de Datos

### Costos Variables Unitarios (CVu)
- Costo de prenda (CMV unitario)
- Comisiones de vendedoras
- Costo financiero POS
- Impuestos (débito y crédito)
- Packaging
- Otros costos variables

### Costos Fijos (CF)
- Alquiler del local
- Sueldos y cargas sociales
- Servicios (electricidad, gas, agua, internet, telefonía)
- Seguros
- Impuestos (ABL)
- Honorarios profesionales
- Abono de sistema
- Otros costos fijos

### Costos Centrales (CC)
- Sueldo gerente general
- Alquiler oficina central
- Honorarios profesionales centrales
- Marketing y publicidad
- Desarrollo de producto
- Cargas sociales centrales
- Royalty

## 🧮 Fórmulas Utilizadas

- **Contribución Marginal (CM)** = PVu - CVu
- **Margen de Contribución** = (CM / PVu) × 100
- **Punto de Equilibrio (Unidades)** = CF / CM
- **Punto de Equilibrio (Facturación)** = PE(unidades) × PVu
- **Utilidad/Pérdida** = (CM × Q) - CF
- **CMV Total** = Inventario Inicial + Compras - Inventario Final

## 🎨 Tecnologías Utilizadas

- **HTML5**: Estructura
- **TailwindCSS**: Estilos y diseño responsivo
- **JavaScript Vanilla**: Lógica de negocio
- **Google Fonts (Inter)**: Tipografía
- **jsPDF**: Generación de PDFs
- **html2canvas**: Captura de pantalla para PDFs
- **Gemini AI**: Asistente de negocios inteligente
- **localStorage**: Persistencia de datos

## 💡 Consejos de Uso

1. **Completa todos los campos relevantes** para obtener cálculos precisos
2. **Usa la sección de Inventario** si no conoces el costo exacto por prenda
3. **Revisa el ciclo estacional** antes de usar el asistente IA para obtener recomendaciones contextuales
4. **Compara sucursales** regularmente para identificar oportunidades de mejora
5. **Exporta reportes a PDF** para compartir con socios o inversores

## 🔒 Privacidad y Seguridad

- Todos los datos se almacenan localmente en tu navegador
- No se envía información a servidores externos (excepto consultas al asistente IA)
- Puedes usar la aplicación sin conexión (excepto para el asistente IA)

## 📝 Licencia

Este proyecto es de uso libre para análisis de negocios personales o comerciales.

## 📱 Uso en cualquier máquina
 
La aplicación está preparada para ser utilizada en cualquier dispositivo y máquina:
 
1. **Instalación como App (PWA)**: 
   - Abre la aplicación en tu navegador (Chrome, Edge o Safari).
   - Haz clic en el ícono de "Instalar" en la barra de direcciones o selecciona "Instalar en la pantalla de inicio" en móviles.
   - La app funcionará incluso sin internet.
 
2. **Sincronización entre dispositivos**:
   - Guarda tu base de datos (`database.json`) en una carpeta de **OneDrive, Dropbox o Google Drive**.
   - En cualquier máquina nueva, abre la aplicación y usa el botón **"Conectar Local DB"**.
   - Selecciona el archivo de tu nube. Los cambios se sincronizarán automáticamente en todos tus dispositivos.
 
## 🚀 Opciones de Despliegue
 
Si quieres acceder a la aplicación desde una URL web (ej: `tu-franquicia.vercel.app`) en lugar de abrir archivos locales, puedes usar estas opciones gratuitas:
 
1. **GitHub Pages**:
   - Crea un repositorio en GitHub.
   - Sube todos los archivos (index.html, styles.css, app.js, manifest.json, sw.js, etc.).
   - En Configuración > Pages, activa el despliegue automático.
 
2. **Vercel / Netlify**:
   - Crea una cuenta gratuita.
   - Arrastra y suelta la carpeta de tu proyecto.
   - ¡Listo! Tendrás una URL segura (HTTPS) para compartir o usar tú mismo.
 
---

**Versión**: 1.0  
**Última actualización**: Diciembre 2024
