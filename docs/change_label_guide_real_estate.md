# RE-H4 Change-request labels for real estate (addendum, was R2.15)

Read `docs/change_label_guide.md` first. Same 6 labels, same rule: **one label per message**, and the label decides whether Mudrik applies the change at once or shows the cost impact card first.

Here the client is a family building a home through an engineering design office. Mudrik shows them a **needs brief** (rooms per floor against the allowed area, finish, cost range, fees) and a **design preview** (3D massing and zones on their plot: guests, family, bedrooms, services). Then they type what they want changed. Messages about a development project (units, rent, sale price) are still fine; they were the first version of this guide.

## What each label means for real estate
| Label | It means here | Cost changes? |
|---|---|---|
| `cosmetic` | How it **looks** in the preview or the report, at the same spec: colours, which view is shown, style of the drawing | No |
| `content` | **Names and labels**: project name, unit or room names, the text on the report | No |
| `structural` | **Move or reorder what is already there**: swap rooms, move a room to another floor, move the entrance, put guests on another street side, put parking in an existing basement | Maybe a little |
| `feature` | Anything that **changes the area, the cost or the revenue**: add, remove or resize a room; add or remove a floor, a pool, an annex, a lift; finish level; a basement that wasn't planned; unit mix | **Yes** |
| `vague` | Unhappy or unsure, **no concrete target** | Not yet known |
| `question` | Asks for **information**, changes nothing | No |

## Five examples per label
For learning the labels only. **Never copy them into the dataset**, and don't write near copies of them.

**cosmetic**
1. خل لون الواجهة بيج بدل الرمادي
2. Show it from the street side, not from above
3. الرسمة باهتة، خل الألوان أوضح
4. أبي أشوف الواجهة بالليل
5. Make the windows look bigger in the drawing

**content**
1. سمّ المشروع "دار الياسمين"
2. Rename apartment 1 to A1 and apartment 2 to A2
3. اكتب "مجلس رجال" بدل "صالة" في الدور الأرضي
4. التقرير يطلع باسم أبوي مو باسمي
5. Change "ملحق" to "roof annex" in the English version

**structural**
1. خل المواقف قبو
2. Put the kitchen at the back instead of next to the entrance
3. بدّل غرفة النوم الرئيسية مع غرفة الضيوف
4. أبي المدخل من الشارع الجانبي
5. Move the stairs to the middle

**feature**
1. زيد دور
2. أبي مسبح في الحوش
3. خل التشطيب فاخر
4. Make it 6 apartments instead of 4
5. شيل الملحق، ما أحتاجه

**vague**
1. مدري، حاسه مو مربح
2. It doesn't feel like a family home
3. مو هذا اللي تخيلته
4. Something about the layout is off
5. الأرقام ما ريحتني

**question**
1. كم يزيد السعر لو زدت دور؟
2. Is a basement allowed in this district?
3. وش الفرق بين التشطيب العادي والفاخر؟
4. How long would the build take?
5. أقدر أأجر الملحق لحاله؟

### More examples from the needs brief (RE-H4)
Same rule: for learning only, never copy them or write near copies.

**cosmetic**
1. لون منطقة الضيافة في الرسمة مو واضح
2. Show the preview from the back of the plot

**content**
1. سمّ غرفة الضيوف "مكتب" بس اسم، نفس المساحة
2. Write the brief title as "Villa Al-Rashid"

**structural**
1. خل مجلس الرجال جنب المدخل
2. نزّل غرفة الوالدة للدور الأرضي
3. Put the family living room at the back, away from the street
4. خل الضيافة على الشارع الجانبي

**feature**
1. زيد غرفة نوم للولد
2. أبي قبو للمواقف
3. كبّر مجلس النساء
4. Remove the guest room on the roof

**vague**
1. مو حاسة إنه بيت عائلة
2. The bedrooms feel too far apart

**question**
1. كم تزيد رسوم الرخصة لو سويت قبو؟
2. Why is the ground floor smaller than the first floor?

## Borderline cases
1. **Finish level is `feature`.** "خل التشطيب فاخر" sounds cosmetic but changes the cost per m². Same for "stone facade instead of paint" when it is a material change, not a colour.
2. **Colour of the same material is `cosmetic`.** "خل الحجر لونه أفتح" changes nothing in the cost table.
3. **Removing is `feature` too:** "شيل المسبح" changes the estimate.
4. **Unit mix is `feature`:** more or fewer units changes both cost and revenue, even with the same floor area.
5. **Basement: new is `feature`, existing is `structural`.** "أبي قبو للمواقف" when the brief has no basement adds area and cost: `feature` (this is how the workflow page labels it). "خل المواقف في القبو" when the brief already has a basement only moves parking: `structural`. If you can't tell from the message, write `feature` and say why in `note`.
6. **Mixed messages:** pick the most expensive label: `feature` > `structural` > `content` > `cosmetic`. "غير لون الواجهة وزيد دور" is `feature`.
7. **"Is it allowed?" is `question`.** "Is a basement allowed?" asks; "أبي قبو" requests (`feature`).

## How to write messages
Each writer adds a file `data/real_estate/change_requests_re/raw/<your-name>.csv`:

```
text,label,language,note
زيد دور ثاني للشقق,feature,ar,
```

- Imagine you own a plot in Riyadh and Mudrik just showed you the needs brief for your villa (rooms per floor, allowed area, cost) and the 3D preview of its zones on your plot. Write what you would really type. About two thirds should be about the brief and the preview (rooms, majlis, bedrooms, floors, basement, finish, where things go), the rest can be about any real estate plan.
- Target about 300 messages from the team and classmates, about 50 per label. Mix about 50% Saudi Arabic, 25% English, 25% mixed. Short chat style, typos are fine.
- **Your own words only.** No AI, no copying from the examples above or from each other.
- No real names, phone numbers, deed numbers or addresses.

## Test set and agreement
- `python data/real_estate/scripts/08_change_requests_re.py build` merges the files, drops duplicates and rows too close to the guide examples, and freezes **100 human messages as the test set**, stratified by label. The test set is never paraphrased or used for training.
- It also writes `agreement_100_for_b.csv`: 100 messages **without** the writer's label. A second person labels them blind in `label_b`.
- `python data/real_estate/scripts/08_change_requests_re.py kappa` reports Cohen's kappa. Target **0.7 or more**; if lower, look at the top confusions, fix the rules above, and re-label.
- Paraphrases (LLM or by hand) only for training rows, and the synthetic share is reported.
