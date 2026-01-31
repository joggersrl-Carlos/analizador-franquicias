import codecs

# Read the file
with open(r'c:\Users\kvnsa\OneDrive\Escritorio\Analizador renatbilidad de franquicias\index.html', 'r', encoding='utf-8') as f:
    content = f.read()

# Replace all garbled characters with correct Spanish characters
replacements = [
    ('AÁÂÁÂÁÂÁÂ±o', 'Año'),
    ('GestiÁÂÁÂÁÂÁÂ³n', 'Gestión'),
    ('DÁÂÁÂÁÂÁÂ©bito', 'Débito'),
    ('CrÁÂÁÂÁÂÁÂ©dito', 'Crédito'),
    ('varÁÂÁÂÁÂÁÂ­an', 'varían'),
    ('TelefonÁÂÁÂÁÂÁÂ­a', 'Telefonía'),
    ('MercaderÁÂÁÂÁÂÁÂ­a', 'Mercadería'),
    ('dividirÁÂÁÂÁÂÁÂ¡', 'dividirá'),
    ('secciÁÂÁÂÁÂÁÂ³n', 'sección'),
    ('ÁÂÁÂÁÂÁÂºnica', 'única'),
    ('ContribuciÁÂÁÂÁÂÁÂ³n', 'Contribución'),
    ('FacturaciÁÂÁÂÁÂÁÂ³n', 'Facturación'),
    ('PÁÂÁÂÁÂÁÂ©rdida', 'Pérdida'),
    ('ObtÁÂÁÂÁÂÁÂ©n', 'Obtén'),
    ('anÁÂÁÂÁÂÁÂ¡lisis', 'análisis'),
    ('EstratÁÂ©gico', 'Estratégico'),
    ('PrÁÂ³ximo', 'Próximo'),
    ('OptimizaciÁÂ³n', 'Optimización'),
    ('InflaciÁÂ³n', 'Inflación'),
]

for old, new in replacements:
    content = content.replace(old, new)

# Write back
with open(r'c:\Users\kvnsa\OneDrive\Escritorio\Analizador renatbilidad de franquicias\index.html', 'w', encoding='utf-8') as f:
    f.write(content)

print("Fixed all encoding issues successfully!")
