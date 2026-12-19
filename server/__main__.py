import uvicorn
from .app import app, PORT

uvicorn.run(app, host="127.0.0.1", port=PORT, access_log=False)
