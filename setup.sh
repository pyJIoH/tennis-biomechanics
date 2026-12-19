#!/bin/sh
set -eu
mkdir -p videos .models .private
if command -v uv >/dev/null 2>&1; then
  uv venv --allow-existing --python 3.12
  uv pip install -r requirements.txt
else
  python3 -m venv .venv
  .venv/bin/python -m pip install -r requirements.txt
fi
model=.models/pose_landmarker_full.task
if ! test -s "$model"; then
  curl -fL https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task -o "$model"
fi
.venv/bin/python -c "import hashlib; assert hashlib.sha256(open('$model','rb').read()).hexdigest()=='5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1', 'Model checksum failed'"
npm ci
