# Model artifacts (not included)
Expected local paths: `models/ui_detector.pt`, `models/style_clusters.pkl`, `models/req_clf/`, `models/change_clf/`, `models/effort/`, `models/recommender/`. M3/M4 publish via approved shared storage, not Git. Each artifact must have a manifest (model_version, dataset/split version, metric, Python/library versions, training commit, checksum, artifact URL, trained vs pretrained). Load only trusted artifacts; pickle/joblib may execute code. Missing artifact should fail clearly, never fabricate predictions.

## Phase 4 artifacts (6 Dec 2026)

| Folder | In Git | Not in Git (rebuild or Drive) | Rebuild |
|---|---|---|---|
| `models/ui_detector/` | manifest.json | weights.pt (Drive `mudrik_data/models/ui_detector/`) | `ml/notebooks/ui_detector.ipynb` (Colab) |
| `models/change_clf/` | manifest.json | model.joblib | `python -m ml.training.train_change` (compare and publish). Without the weights the server rebuilds the chosen recipe itself (`ml/change_pipeline.py`, about 1 s, into git-ignored `data/local/models/change_clf/`); the Docker image does it at build time |
| `models/req_clf/` | manifest.json | model.joblib | `python -m ml.training.train_requirements` (seconds) |
| `models/effort/` | manifest.json (results + decision) | complexity.joblib (not used: lost to baseline) | `python -m ml.training.train_effort` (about 8 min) |
| `models/recommender/` | manifest.json (method + scores) | nothing: fitted from `data/reference_apps.csv` at load | `python -m ml.training.train_recommender` |
| `models/style/` | manifest.json (after the Colab run) | clusters.npz (Drive `mudrik_data/models/style/`) | `ml/notebooks/style_clusters.ipynb` (Colab) |

`ml/inference/effort.py` does not load a model: the 4.5 decision is the catalog fallback. `style` stores
arrays in `.npz` (no pickle), so loading it cannot run code.
