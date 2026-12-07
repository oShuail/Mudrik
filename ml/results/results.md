# 7.2 Model results and error analysis

Every number here comes from `ml/results/results.csv`, the manifests in `models/*/manifest.json`, or a
script you can rerun (named next to it). Nothing is estimated. Where we have no examples, it says so.

## 1. One table: every model, its baseline, its metric
**Trained by us** (from scratch or fine-tuned on our data). **Bold** = the model loses to, or only ties, its baseline.

| Model (task) | What it does in Mudrik | Test set | Metric | Model | Baseline | Served? |
|---|---|---|---|---|---|---|
| Change classifier (4.4) | Routes an edit message: cosmetic, content, structural, feature, vague, question | 240 prototype-style messages, never trained on | macro F1 | 0.875 | 0.048 (majority) | Yes |
| | | 177 real Arabic app reviews, 5-fold CV | macro F1 | 0.52 | 0.111 (majority) | |
| | | same two sets | feature messages sent to the cheap path | 0.0 | | |
| Requirement classifier (4.3) | Tags intake clauses: functional, non-functional, visual, constraint | PROMISE_exp test, 133 English requirements, split by project | macro F1 | 0.453 | 0.155 (majority) | Yes |
| | | 64 Arabic clauses from our gold scenarios | macro F1 (labels present) | 0.827 | 0.418 (majority) | |
| | | 53 English / 33 mixed gold clauses | macro F1 (labels present) | 0.625 / 0.617 | 0.418 / 0.411 | |
| XLM-RoBERTa (4.3 comparison) | Same task, fine-tuned transformer | PROMISE_exp test / gold ar / en / mixed | macro F1 | 0.604 / 0.88 / 0.735 / 0.895 | TF-IDF SVM above | No: weights not saved, 1 seed |
| UI detector (4.1) | Finds components in a reference screenshot | RICO test, 2,999 screens, 12 classes | mAP50 | 0.52 | none recorded | Yes |
| | | VINS iPhone, 1,207 modern screens, 6 classes | mAP50 | 0.677 | none recorded | |
| Effort estimator (4.5) | Story points from issue text | Deep-SE, newest 20% per project (4,671 issues) | MAE (story points) | **2.997 (XGB, best)** | **2.978 (project median)** | **No: catalog ranges instead** |
| | | Deep-SE, leave one project out | MAE | 3.202 (XGB) | 3.386 (median of other projects) | |
| Recommender (4.6) | Suggests features the client forgot | 12 held-out reference apps, non-obvious features | precision@5 | 0.167 | 0.12 (category popularity) | Yes |
| | | same, all features | precision@5 | **0.68** | **0.697** | |
| Style clusters (4.2) | Groups screens into 3 style directions | 1,342 Enrico screens | topic purity | 0.283 | 0.186 (random labels) | Yes |
| | | 8,000 RICO screens | silhouette | 0.063 | -0.004 (random labels) | |

**Not trained by us** (say this clearly in the talk):
| Tool | Used for | Status |
|---|---|---|
| LLM (Claude API or Qwen through Ollama) | Writes a small extraction draft from chat and turns an edit sentence into a patch. It never decides scope, price or state. | Pretrained, not fine-tuned. Live acceptance (3.3) is still open: no provider run yet. |
| CLIP ViT-B/32 | Image embeddings for the style clusters (we fit PCA + KMeans on top) | Pretrained, frozen |
| YOLOv8s COCO weights | Starting point of the UI detector | Pretrained, then fine-tuned by us for 30 epochs |
| XLM-RoBERTa base | Comparison for the requirement classifier | Pretrained, fine-tuned by us on Colab |

Plain rules, not ML: scope optimizer (integer program, 0 constraint violations on 30 over-budget gold scenarios, value kept 0.625 = the same as the greedy baseline), feasibility, budget fit, impact, similar past projects (feature overlap).

## 2. Confusion matrices (rows = true label, columns = predicted)
**Change classifier**, 240 prototype-style hold-out messages (`models/change_clf/manifest.json`, reproduced exactly by `python -m ml.error_analysis`: same version hash `3846fda4`, same F1):

| true \ predicted | cosmetic | content | structural | feature | vague | question |
|---|---|---|---|---|---|---|
| **cosmetic** (40) | **36** | 1 | 0 | 2 | 1 | 0 |
| **content** (40) | 2 | **33** | 1 | 3 | 1 | 0 |
| **structural** (40) | 0 | 2 | **37** | 1 | 0 | 0 |
| **feature** (40) | 0 | 0 | 2 | **36** | 0 | 2 |
| **vague** (40) | 0 | 0 | 0 | 1 | **38** | 1 |
| **question** (40) | 0 | 1 | 3 | 6 | 0 | **30** |

Read it: the costly mistake (a new feature treated as a cosmetic change, so the client never sees the price impact) happens **0 times**. The weakest class is *question*: 6 of 40 questions were read as feature requests. That costs a little (the client sees an impact card instead of an answer), not money.

**Requirement classifier**, served model (TF-IDF SVM + synthetic Arabic), 64 Arabic gold clauses (`models/req_clf/manifest.json`, reproduced by `ml.error_analysis`):

| true \ predicted | functional | non_functional | visual | constraint |
|---|---|---|---|---|
| **functional** (46) | **38** | 1 | 1 | 6 |
| **constraint** (18) | 2 | 1 | 0 | **15** |

The gold clauses contain no visual or non-functional rows, so only two rows exist. On English PROMISE (133) the same model gets functional 59/60, non-functional 45/60, **visual 1/11** and **constraint 0/2**: rare classes are where it fails.

## 3. Three failures per model, in plain words
"We expected X, got Y, because Z."

**Change classifier** (all 30 mistakes: `ml/results/failures_change_clf.csv`)
1. *"نقدر نخلي الواحد يحدد وقت استلام قهوته؟"* (can we let people choose a pickup time?) is a **feature**, predicted **question** at 0.74 confidence. The question mark and "نقدر" look like a question; the request is a new feature. Result: the client gets an answer instead of a price. Fix idea: a feature verb inside a question should go to the impact path.
2. *"Remove the walk-in option"* is a **feature** removal, predicted **structural** (0.61). Both go through the impact card, so the client still sees the change before it lands. Harmless for routing, wrong for the label.
3. *"Can we do better overall?"* is **vague**, predicted **question** (0.61). The system answers instead of asking what "better" means. The diagnosis flow would have been the right path.

**Requirement classifier** (all 71 mistakes: `ml/results/failures_req_clf.csv`)
1. *"الدفع STC Pay"* and *"ودفع مدى وآبل باي"* are labelled **functional** in our gold file but predicted **constraint**. Our own labelling rule says a required provider is a constraint, so here **the label is wrong, not the model**. One labeller, no second check: we found label noise.
2. *"We can only spend 18,000 SAR this year"* is a **constraint**, predicted **non_functional** (0.54). English budget sentences barely exist in PROMISE (2 constraint rows in the test set), and the synthetic budget sentences are Arabic. Most English constraint mistakes are budgets and deadlines.
3. *"أبي تطبيق يعرض محلات للتقبيل في الرياض"* (an app that lists shops for lease) is **functional**, predicted **visual** (0.60). "يعرض" (shows) is a word the synthetic visual rows use a lot. The model learned a word, not the meaning.

**UI detector** (per-class numbers from the manifest; no example images in the repo: the test images are on Drive)
1. **SearchBar**: AP50 0.029 on RICO. Almost never found. There were few training boxes (we mined them), and a search bar looks like a text input.
2. **Card**: AP50 0.354 on RICO. Card borders are faint, and cards contain other boxes, so the model finds the inside parts instead.
3. **Toggle on iPhone screens**: AP50 0.331 (0.583 on Android RICO). The detector learned the Android switch shape. In the app this only means fewer detections; the colours (palette) still work.

**Effort estimator** (per project: `ml/results/effort_by_project.csv`)
1. **moodle**: median guess MAE 6.48, XGB 7.47. Story points there are large and noisy, and the text does not explain the size.
2. **titanium**: 2.02 vs 2.30. Most issues are 1 to 3 points, so always guessing the median is very hard to beat.
3. Overall the best model (XGB, 2.997) does not beat the median (2.978). **Decision:** Mudrik does not use this model. Prices come from the studio's own catalog ranges. This is the honest mistake to show on the slide.

**Recommender**
1. On all features, precision@5 is 0.68 vs 0.697 for plain category popularity: the KNN adds nothing for common features (cart, login).
2. On non-obvious features it wins (0.167 vs 0.12), but on train apps it looked much better (0.505). Most train apps are unverified AI-written drafts, and those drafts do not match real apps.
3. **Booking** apps are its weakest category (precision@5 0.66 on all features, popularity gets 0.71): booking apps share fewer features with their nearest neighbours than ordering apps do.

**Style clusters**
1. Clusters follow the **screen type** (login, map, shop), not the visual style: Enrico purity 0.283 vs 0.186 random.
2. Silhouette 0.063: the clusters barely separate. CLIP embeddings describe *what* is on screen more than *how it looks*.
3. In the app we therefore show the 3 directions as options the client picks from, never as a decision.

**Scope optimizer** (rules, not ML): no failure on the 30 over-budget gold scenarios (0 violations), but it keeps exactly the same value as the greedy baseline (0.625). The integer program guarantees the constraints; it did not find better scopes on this data.

## 4. Reproduce
```bash
python -m ml.error_analysis          # change + requirement classifiers, writes the two failures CSVs
python -m ml.training.train_change   # full change classifier training (writes models/change_clf)
```
The requirement classifier needs `data/local/text/PROMISE_exp.arff` (public, CC BY-SA 3.0; link and checksum in `data/text/README.md`). PROMISE rows quoted in `failures_req_clf.csv` keep that licence.
