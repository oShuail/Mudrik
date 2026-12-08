"""Test setup: a throwaway SQLite database per run, one test studio, and one signed-in client.

Every TestClient request gets the test client's token unless the test passes its own Authorization
header, so older tests that predate accounts keep working unchanged. The fixture session endpoint
(POST /sessions) is switched on here only.
"""
import os
import tempfile

_tmp = tempfile.mkdtemp(prefix='mudrik-test-')
# MUDRIK_TEST_DATABASE_URL: run the suite on an empty Postgres database instead (never a real one).
os.environ['DATABASE_URL'] = os.getenv('MUDRIK_TEST_DATABASE_URL') or f'sqlite:///{_tmp}/test.db'
os.environ['MUDRIK_SECRET'] = 'test-secret'
os.environ['MUDRIK_ENABLE_FIXTURE'] = '1'
os.environ.pop('MUDRIK_ENV', None)
# Never call a real model from the suite, even when a developer's .env has a key (tests inject fakes).
os.environ['MUDRIK_LLM_PROVIDER'] = ''

from starlette.testclient import TestClient  # noqa: E402

from backend import main  # noqa: E402

from backend.tests.test_accounts_data import REVIEWER_EMAIL, STUDIO_EMAIL, STUDIO_PASSWORD, TEST_STUDIO  # noqa: E402

main.companies.create_company('Test Studio', TEST_STUDIO)
main.accounts.create_user(STUDIO_EMAIL, STUDIO_PASSWORD, 'admin', company_id=TEST_STUDIO)
main.accounts.create_user(REVIEWER_EMAIL, STUDIO_PASSWORD, 'reviewer', company_id=TEST_STUDIO)
CLIENT_TOKEN, _ = main.accounts.signup_client('client@test.sa', 'client-pass-1', 'Test client')

_request = TestClient.request


def _with_client_token(self, method, url, *args, headers=None, **kwargs):
    headers = dict(headers or {})
    if not any(k.lower() == 'authorization' for k in headers):
        headers['Authorization'] = f'Bearer {CLIENT_TOKEN}'
    return _request(self, method, url, *args, headers=headers, **kwargs)


TestClient.request = _with_client_token
