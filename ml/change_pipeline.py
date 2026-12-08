"""The change classifier's recipe, without pandas, so the server can rebuild the model itself.

`ml.training.train_change` compares models and writes the committed manifest (scores, threshold).
The weights are not in Git (repo rule), so a machine without them rebuilds the chosen model here from
the built dataset `data/change_requests.csv`: same features, same model, same rows (train + cv), same
threshold. It takes a few seconds and the scores in the committed manifest describe it."""
from __future__ import annotations

import csv
import hashlib
import json
import platform
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / 'data' / 'change_requests.csv'
COMMITTED = ROOT / 'models' / 'change_clf' / 'manifest.json'
LOCAL = ROOT / 'data' / 'local' / 'models' / 'change_clf'     # git-ignored


def features():
    """Word n-grams catch meaning; character n-grams survive dialect spelling and typos."""
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.pipeline import FeatureUnion
    return FeatureUnion([
        ('word', TfidfVectorizer(analyzer='word', ngram_range=(1, 2), min_df=1, sublinear_tf=True)),
        ('char', TfidfVectorizer(analyzer='char_wb', ngram_range=(2, 5), min_df=1, sublinear_tf=True)),
    ])


def svm_pipeline():
    from sklearn.calibration import CalibratedClassifierCV
    from sklearn.pipeline import Pipeline
    from sklearn.svm import LinearSVC
    return Pipeline([('f', features()), ('clf', CalibratedClassifierCV(LinearSVC(C=0.5, class_weight='balanced'), cv=3))])


def build_local(out_dir: Path = LOCAL, dataset: Path = DATASET) -> Path:
    """Fit the committed recipe on the built dataset; write model.joblib and a manifest next to it."""
    import joblib
    import sklearn
    committed = json.loads(COMMITTED.read_text(encoding='utf-8'))
    if committed.get('model') != 'tfidf_svm':
        raise ValueError(f"the committed model is {committed.get('model')!r}; retrain it with ml.training.train_change")
    with open(dataset, encoding='utf-8', newline='') as f:
        rows = [r for r in csv.DictReader(f) if r['split'] in ('train', 'cv')]
    if not rows:
        raise FileNotFoundError(f'no training rows in {dataset}')
    model = svm_pipeline()
    model.fit([r['text'] for r in rows], [r['label'] for r in rows])
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    tmp = out_dir / 'model.joblib.tmp'
    joblib.dump(model, tmp)
    tmp.replace(out_dir / 'model.joblib')
    digest = hashlib.sha256(b''.join((r['text'] + '\t' + r['label'] + '\n').encode() for r in rows)).hexdigest()[:8]
    manifest = {
        'model_version': f"change_clf-local-{date.today():%Y%m%d}-{digest}", 'model': 'tfidf_svm',
        'threshold': committed['threshold'], 'labels': sorted({r['label'] for r in rows}), 'train_rows': len(rows),
        'rebuilt_from': f"{dataset.relative_to(ROOT).as_posix()} with the recipe of {committed['model_version']}",
        'scores': 'see models/change_clf/manifest.json (same recipe, same rows)',
        'python': platform.python_version(), 'sklearn': sklearn.__version__,
        'sha256': hashlib.sha256((out_dir / 'model.joblib').read_bytes()).hexdigest(),
    }
    (out_dir / 'manifest.json').write_text(json.dumps(manifest, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    return out_dir


if __name__ == '__main__':
    print('built', build_local())
