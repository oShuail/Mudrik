"""M4 4.4: train the change-request classifier. Run: python -m ml.training.train_change

Data: human messages from data/change_requests/raw/ (test split made by change_data.build) plus
synthetic train-only messages from data/change_requests/generated.csv.
Models compared on a validation split carved from train (by group):
  majority class, TF-IDF word+char n-grams + Logistic Regression (baseline from the brief),
  TF-IDF + linear SVM (calibrated). The multilingual encoder runs in the notebook on Colab.
The confidence threshold is chosen on validation only. The human test split is scored once, at
the end, and only if it exists. Artifact: models/change_clf/model.joblib + manifest.json.
"""
from __future__ import annotations

import hashlib
import json
import platform
from datetime import date
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.dummy import DummyClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupShuffleSplit, StratifiedKFold
from sklearn.pipeline import Pipeline

from ml import change_pipeline, metrics
from ml.training import change_data as cd

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / 'data' / 'change_requests' / 'raw'
CR = ROOT / 'data' / 'change_requests'
GENERATED = CR / 'generated.csv'               # synthetic, train only
GENERATED_B = CR / 'generated_b.csv'           # synthetic, train only
REVIEWS = CR / 'reviews' / 'reviews_labelled.csv'  # real app reviews, 2 annotators, 5-fold CV
TEST_HOLDOUT = CR / 'test_prototype.csv'       # prototype-style messages, test only, never trained on
BUILT = ROOT / 'data' / 'change_requests.csv'
ARTIFACT = ROOT / 'models' / 'change_clf'
DEFAULT_THRESHOLD = 0.6


def load_dataset(raw_dir=RAW, generated=GENERATED, seed=42, verbose=False) -> pd.DataFrame:
    """Test slices first (so nothing generated can collide with them), then train-only messages.

    Test: team messages' test half (if any), the prototype-style hold-out; real app reviews are scored by CV.
    Train: team messages' train half and the synthetic sets. Near duplicates of
    any test row are removed from train.
    """
    try:
        data = cd.build(cd.load_raw(raw_dir), seed=seed)
    except (FileNotFoundError, ValueError) as e:
        if 'fix these rows' in str(e):
            raise
        data = pd.DataFrame(columns=cd.COLUMNS)
    if REVIEWS.exists():
        rev = pd.read_csv(REVIEWS, dtype=str).assign(language='ar', writer='app_review')
        data = cd.add_test_slice(data, rev[['text', 'label', 'language', 'writer']], 'human_review', 'r', split='cv')
    if TEST_HOLDOUT.exists():
        data = cd.add_test_slice(data, pd.read_csv(TEST_HOLDOUT, dtype=str).assign(writer='holdout'), 'holdout', 't')
    if Path(generated).exists():
        data = cd.add_generated(data, pd.read_csv(generated, dtype=str), writer='synthetic', prefix='gc')
    if GENERATED_B.exists():
        data = cd.add_generated(data, pd.read_csv(GENERATED_B, dtype=str), writer='synthetic', prefix='gg')
    data, dropped = cd.drop_near_duplicates(data)
    if verbose:
        print(f'dropped {dropped} train rows too close to a test row')
    return data


def features():
    """Word n-grams catch meaning; character n-grams survive dialect spelling and typos."""
    return change_pipeline.features()


def candidates(seed=42):
    return {
        'majority': Pipeline([('f', features()), ('clf', DummyClassifier(strategy='most_frequent'))]),
        'tfidf_logreg': Pipeline([('f', features()), ('clf', LogisticRegression(max_iter=2000, C=5.0, class_weight='balanced'))]),
        'tfidf_svm': change_pipeline.svm_pipeline(),   # the server rebuilds this one from ml/change_pipeline.py
    }


def split_train_val(data, val_share=0.2, seed=42):
    train = data[data['split'] == 'train']
    gss = GroupShuffleSplit(n_splits=1, test_size=val_share, random_state=seed)
    tr, va = next(gss.split(train, groups=train['group_id']))
    return train.iloc[tr], train.iloc[va]


def choose_threshold(proba, y_true, labels, min_precision=0.85, min_rows=30):
    """Lowest threshold whose confident answers are at least min_precision correct (most coverage).

    Below the threshold Mudrik asks one question. With fewer than min_rows validation rows the
    estimate is too noisy, so the default 0.6 is kept.
    """
    if len(y_true) < min_rows:
        return DEFAULT_THRESHOLD, 'default (validation too small)'
    conf, pred = proba.max(1), np.asarray(labels)[proba.argmax(1)]
    for t in np.round(np.arange(0.30, 0.95, 0.05), 2):
        mask = conf >= t
        if mask.sum() >= 10 and (pred[mask] == np.asarray(y_true)[mask]).mean() >= min_precision:
            return float(t), f'lowest threshold with >= {min_precision:.0%} precision on validation'
    return DEFAULT_THRESHOLD, 'default (no threshold reached the precision target)'


def evaluate(model, frame):
    pred = model.predict(frame['text'])
    out = metrics.classification_metrics(frame['label'], pred, cd.LABELS)
    out['missed_feature_rate'] = metrics.missed_feature_rate(frame['label'], pred)
    return out


def cross_val_predict_slice(model_name, base, part, k=5, seed=42):
    """Predict each row of `part` with a model trained on `base` + the other k-1 folds of `part`."""
    pred = np.empty(len(part), dtype=object)
    strat = part['label'].where(part['label'].map(part['label'].value_counts()) >= k, 'rare')
    for fit_idx, pred_idx in StratifiedKFold(k, shuffle=True, random_state=seed).split(part, strat):
        m = candidates(seed)[model_name]
        m.fit(pd.concat([base['text'], part['text'].iloc[fit_idx]]), pd.concat([base['label'], part['label'].iloc[fit_idx]]))
        pred[pred_idx] = m.predict(part['text'].iloc[pred_idx])
    out = metrics.classification_metrics(part['label'], pred, cd.LABELS)
    out['missed_feature_rate'] = metrics.missed_feature_rate(part['label'], pred)
    return out


def train(data: pd.DataFrame, out_dir=ARTIFACT, seed=42) -> dict:
    tr, va = split_train_val(data, seed=seed)
    results = {}
    for name, model in candidates(seed).items():
        model.fit(tr['text'], tr['label'])
        results[name] = evaluate(model, va)
    best_name = max((n for n in results if n != 'majority'), key=lambda n: results[n]['macro_f1'])
    best = candidates(seed)[best_name]
    best.fit(tr['text'], tr['label'])
    proba = best.predict_proba(va['text'])
    threshold, rule = choose_threshold(proba, va['label'], list(best.classes_))
    base = pd.concat([tr, va])
    cv_part = data[data['split'] == 'cv'].reset_index(drop=True)
    by_source = {}
    if len(cv_part) >= 25:  # real reviews: honest score by 5-fold CV, then they join training
        by_source[cv_part['source'].iloc[0] + '_cv5'] = cross_val_predict_slice(best_name, base, cv_part, seed=seed)
    final_rows = pd.concat([base, cv_part])
    best.fit(final_rows['text'], final_rows['label'])  # final model: all train rows + cv rows

    test = data[data['split'] == 'test']
    test_result = evaluate(best, test) if len(test) else None
    by_source |= {src: evaluate(best, part) for src, part in test.groupby('source')}
    train_rows = final_rows
    version = f"change_clf-{date.today():%Y%m%d}-{hashlib.sha256(pd.util.hash_pandas_object(train_rows[['text', 'label']]).values.tobytes()).hexdigest()[:8]}"
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(best, out_dir / 'model.joblib')
    manifest = {
        'model_version': version, 'model': best_name, 'threshold': threshold, 'threshold_rule': rule,
        'labels': list(best.classes_),
        'train_rows': int(len(train_rows)), 'synthetic_share_of_train': float((train_rows['source'] == 'synthetic').mean()),
        'test_rows': int(len(test)), 'cv_rows': int(len(cv_part)),
        'validation': {n: {'macro_f1': r['macro_f1'], 'missed_feature_rate': r['missed_feature_rate']} for n, r in results.items()},
        'validation_note': 'validation rows come from train; if train is synthetic, these are NOT test scores',
        'test': None if test_result is None else {k: test_result[k] for k in ('macro_f1', 'accuracy', 'missed_feature_rate', 'confusion_matrix', 'labels')},
        'test_by_source': {src: {k: r[k] for k in ('macro_f1', 'accuracy', 'missed_feature_rate')} | {'rows': int(np.sum(r['confusion_matrix']))}
                           for src, r in by_source.items()},
        'test_note': ('holdout = prototype-style messages, never trained on. '
                      'human_review_cv5 = real Arabic app reviews (Arb-AppsReview), two blind annotators '
                      '(kappa in data/change_requests/README.md), scored by 5-fold CV; they are in the final model\'s training data'),
        'python': platform.python_version(), 'sklearn': sklearn.__version__,
        'sha256': hashlib.sha256((out_dir / 'model.joblib').read_bytes()).hexdigest(),
        'trained_or_pretrained': 'trained from scratch (TF-IDF features)',
    }
    (out_dir / 'manifest.json').write_text(json.dumps(manifest, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    return {'manifest': manifest, 'validation': results, 'test': test_result, 'test_by_source': by_source}


def main():
    data = load_dataset(verbose=True)
    data.to_csv(BUILT, index=False)
    print(cd.audit(data) | {'labels_by_split': '...'})
    out = train(data)
    m = out['manifest']
    print(json.dumps({k: m[k] for k in ('model_version', 'model', 'threshold', 'threshold_rule', 'train_rows',
                                        'synthetic_share_of_train', 'test_rows', 'cv_rows', 'validation')}, indent=1))
    print('test (all):', 'not available yet' if out['test'] is None else {k: out['test'][k] for k in ('macro_f1', 'missed_feature_rate')})
    print('test by source:', json.dumps(m['test_by_source'], indent=1))


if __name__ == '__main__':
    main()
