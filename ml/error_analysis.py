"""7.2 error analysis: rebuild both text classifiers exactly as their training scripts do and write
every test mistake, most confident first. Run from the repo root:

    python -m ml.error_analysis

Needs data/local/text/PROMISE_exp.arff for the requirement classifier (see data/text/README.md).
Writes ml/results/failures_change_clf.csv and ml/results/failures_req_clf.csv. Nothing is saved to
models/: the served artifacts are not touched.
"""
from __future__ import annotations

import tempfile
from pathlib import Path

import joblib
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'ml' / 'results'


def mistakes(model, frame: pd.DataFrame, test_set: str) -> pd.DataFrame:
    proba = model.predict_proba(frame['text'])
    pred = model.classes_[proba.argmax(1)]
    out = frame.assign(pred=pred, confidence=proba.max(1).round(3), test_set=test_set)
    return out[out['label'] != out['pred']]


def change_clf() -> pd.DataFrame:
    from ml.training import train_change as tc
    data = tc.load_dataset()
    with tempfile.TemporaryDirectory() as tmp:
        result = tc.train(data, out_dir=tmp)
        model = joblib.load(Path(tmp) / 'model.joblib')
    print('change_clf', result['manifest']['model_version'], 'test macro F1', round(result['manifest']['test']['macro_f1'], 4))
    test = data[data['split'] == 'test'].reset_index(drop=True)
    wrong = mistakes(model, test, 'prototype-style hold-out (240)')
    cols = ['test_set', 'language', 'text', 'label', 'pred', 'confidence']
    return wrong.sort_values('confidence', ascending=False)[cols]


def req_clf() -> pd.DataFrame:
    from ml.training import train_requirements as tr
    data, labelled = tr.load_dataset()
    en = data[data['source'] == 'promise']
    rows = pd.concat([en[en['split'] == 'train'], en[en['split'] == 'val'], data[data['source'] == 'synthetic']])
    model = tr.candidates()['tfidf_svm']
    model.fit(rows['text'], rows['label'])  # same rows and settings as the served model
    parts = [mistakes(model, en[en['split'] == 'test'].assign(language='en'), 'PROMISE_exp test (133)')]
    if labelled is not None:
        parts += [mistakes(model, part, f'gold clauses {lang}') for lang, part in labelled.groupby('language')]
    wrong = pd.concat(parts, ignore_index=True)
    cols = ['test_set', 'language', 'text', 'label', 'pred', 'confidence']
    return wrong.sort_values(['test_set', 'confidence'], ascending=[True, False])[cols]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    c = change_clf()
    c.to_csv(OUT / 'failures_change_clf.csv', index=False, encoding='utf-8')
    print(f'{len(c)} change_clf mistakes -> ml/results/failures_change_clf.csv')
    r = req_clf()
    r.to_csv(OUT / 'failures_req_clf.csv', index=False, encoding='utf-8')
    print(f'{len(r)} req_clf mistakes -> ml/results/failures_req_clf.csv')


if __name__ == '__main__':
    main()
