FROM python:3.11-slim
WORKDIR /app
COPY backend/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt
# 5.5 UI detector (about 2 GB with CPU torch). WITH_DETECTOR=0 builds a small image for 512 MB hosts
# (Render free): screenshot uploads still apply measured colors and say "UI detector unavailable".
ARG WITH_DETECTOR=1
RUN if [ "$WITH_DETECTOR" = "1" ]; then \
      pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu \
        torch==2.15.0+cpu torchvision==0.29.2+cpu && \
      pip install --no-cache-dir ultralytics==8.4.227; \
    else echo "Building without the UI detector"; fi
COPY backend /app/backend
COPY contracts /app/contracts
COPY ml/inference /app/ml/inference
# 4.4 change classifier: the weights are not in Git, so the image builds them from the committed recipe and the
# built dataset (about 2 s; scores in models/change_clf/manifest.json)
COPY ml/__init__.py ml/change_pipeline.py /app/ml/
COPY models/change_clf/manifest.json /app/models/change_clf/manifest.json
COPY data/change_requests.csv /app/data/change_requests.csv
RUN python -m ml.change_pipeline
COPY scripts/check_gold.py /app/scripts/check_gold.py
# 3.3 chat-to-spec reads the company catalog at runtime
COPY data/demo_company /app/data/demo_company
# Real estate (RE-O10): only the small files the brief reads, checked against clean_checksums.txt at start
COPY data/real_estate/clean_checksums.txt /app/data/real_estate/clean_checksums.txt
COPY data/real_estate/clean/zoning_rules.json data/real_estate/clean/room_sizes.csv data/real_estate/clean/brief_cost_lines.json /app/data/real_estate/clean/
COPY data/real_estate/reports/room_sizes_uncovered.csv /app/data/real_estate/reports/room_sizes_uncovered.csv
COPY mudrik_data/models/ui_detector /app/mudrik_data/models/ui_detector
COPY models/ui_detector/manifest.json /app/models/ui_detector/manifest.json
EXPOSE 8000
# 6.3: hosts set PORT (Render, Railway; Hugging Face Spaces uses 7860). Local default 8000.
CMD ["sh","-c","python -m uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers"]
