import re
import subprocess
import os

html_file = r"c:\Users\kvnsa\OneDrive\Escritorio\Analizador renatbilidad de franquicias\index.html"
js_file = r"c:\Users\kvnsa\OneDrive\Escritorio\Analizador renatbilidad de franquicias\temp_debug.js"

try:
    with open(html_file, "r", encoding="utf-8") as f:
        content = f.read()

    # Extract JS between <script> tags
    # Assuming one main script block at the end
    matches = re.findall(r"<script>(.*?)</script>", content, re.DOTALL)
    
    if not matches:
        print("No script tags found.")
        exit(1)
        
    # Get the last script block which usually contains the logic
    js_content = matches[-1]
    
    with open(js_file, "w", encoding="utf-8") as f:
        f.write(js_content)
        
    print(f"Extracted JS to {js_file}")
    
    # Run node syntax check
    result = subprocess.run(["node", "-c", js_file], capture_output=True, text=True)
    
    if result.returncode == 0:
        print("Syntax OK")
    else:
        print("Syntax Error detected:")
        print(result.stderr)

except Exception as e:
    print(f"Error: {e}")
