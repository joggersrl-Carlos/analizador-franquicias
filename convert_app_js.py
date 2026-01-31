import codecs
import os

file_path = r'c:\Users\kvnsa\OneDrive\Escritorio\Analizador renatbilidad de franquicias\app.js'

# Read with utf-16le
try:
    with codecs.open(file_path, 'r', encoding='utf-16-le') as f:
        content = f.read()
    print("Read successfully as utf-16-le")
except Exception as e:
    print(f"Failed to read as utf-16-le: {e}")
    # Try utf-16
    try:
        with codecs.open(file_path, 'r', encoding='utf-16') as f:
            content = f.read()
        print("Read successfully as utf-16")
    except Exception as e2:
        print(f"Failed to read as utf-16: {e2}")
        exit(1)

# Write back as utf-8
with codecs.open(file_path, 'w', encoding='utf-8') as f:
    f.write(content)

print("Converted to utf-8 successfully!")
