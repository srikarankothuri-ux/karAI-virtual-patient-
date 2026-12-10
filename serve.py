"""
Simple local web server for the KarAI dashboard.
Run this instead of opening index.html directly in the browser.
This fixes the CORS / file:// security errors.
"""
import http.server
import socketserver
import webbrowser
import os

PORT = 5000
DIRECTORY = os.path.join(os.path.dirname(os.path.abspath(__file__)), "public")

os.chdir(DIRECTORY)

Handler = http.server.SimpleHTTPRequestHandler

print(f"Starting KarAI Dashboard server...")
print(f"Serving files from: {DIRECTORY}")
print(f"Open in browser: http://localhost:{PORT}")
print(f"Press Ctrl+C to stop.\n")

# Auto-open in browser
webbrowser.open(f"http://localhost:{PORT}")

with socketserver.TCPServer(("", PORT), Handler) as httpd:
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
