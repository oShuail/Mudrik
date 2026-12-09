"""Create or refresh the team's test engineering design office, shown as "دار العارض للاستشارات الهندسية"
(an invented name, not a real office). It takes villa briefs in Riyadh. Everything reads in Arabic like a
real Saudi office (its description, services, fee and its own villas), so the team can test the client and
office flows as they will look. The design fee (3% of the build cost) and the villas are the team's own
test values (demo_data in the database), not a real office's prices. The slug stays mudrik-dev-office so
links and tests keep working.

Run from the repo root (uses DATABASE_URL from .env, like the API). Safe to run again: it updates the
name, description, fee and the villas in place. Restart the API afterwards so it reads the new values.

    python -m scripts.seed_dev_office

Fixed test sign-in (team use only; change it or delete the office before a public deployment):
    email office@mudrik.studio   password MudrikDev2026
Client link: /start/mudrik-dev-office
"""
from __future__ import annotations

import argparse
import sys

from backend.settings import load_env_file

load_env_file()

from sqlalchemy import delete, insert, update  # noqa: E402

from backend.db import schema as db  # noqa: E402
from backend.db.schema import make_engine  # noqa: E402
from backend.services.auth import AccountError, Accounts  # noqa: E402
from backend.services.clients import VillaWork  # noqa: E402
from backend.services.company import CompanyStore  # noqa: E402

SLUG, NAME = 'mudrik-dev-office', 'دار العارض للاستشارات الهندسية'
ADMIN_NAME = 'م. فيصل الدوسري'  # invented
DEV_EMAIL, DEV_PASSWORD = 'office@mudrik.studio', 'MudrikDev2026'  # test account, see the docstring
SETTINGS = {'design_fee': {'method': 'percent_of_build', 'rate': 3.0},
            'services': ('كراسة الاحتياج، التصميم المبدئي والواجهات، المخططات التنفيذية (معماري، إنشائي، كهرباء، '
                         'سباكة، تكييف)، إصدار رخصة البناء من بلدي، والإشراف على التنفيذ في الرياض.')}
CONTEXT = {
    'summary': ('دار العارض للاستشارات الهندسية مكتب تصميم في الرياض متخصص في الفلل السكنية الخاصة. نبدأ من '
                'كراسة احتياج العميل والتصور المبدئي، ثم التصميم المبدئي والواجهات، فالمخططات التنفيذية ورخصة '
                'البناء، والإشراف على التنفيذ. نصمم بالطابع الحديث والنجدي والكلاسيكي.'),
    'can_do': ['فلل سكنية خاصة في الرياض على أرض واحدة',
               'فلل بقبو وملحق علوي ومصعد',
               'مجلس رجال ومجلس نساء منفصلين، وغرفة في الدور الأرضي لكبار السن',
               'الطابع الحديث والنجدي والكلاسيكي، وتشطيب عادي أو فاخر',
               'رخصة البناء عبر منصة بلدي والإشراف على التنفيذ'],
    'cannot_do': ['العمائر السكنية والمباني التجارية', 'الأراضي خارج الرياض',
                  'التصميم الداخلي والأثاث', 'المقاولات والتنفيذ (نشرف فقط)', 'بيع العقار أو تمويله'],
    'notes': 'أتعاب التصميم 3% من تكلفة البناء. نأكد كل الأرقام في أول اجتماع مع العميل.',
}

WORKS = [
    {'id': 'w-malqa', 'title': 'فلة الملقا', 'district': 'الملقا', 'year': 2024, 'status': 'completed', 'style': 'najdi',
     'floors': 2, 'plot_area_m2': 625, 'built_area_m2': 590, 'bedrooms': 5, 'build_cost_sar': 2_450_000,
     'extras': ['ملحق علوي', 'مجلس رجال ونساء', 'فناء داخلي'],
     'description': 'واجهة نجدية بلون الطين وشرفات مثلثة، وفناء داخلي يفصل الضيافة عن العائلة.'},
    {'id': 'w-narjis', 'title': 'فلة النرجس', 'district': 'النرجس', 'year': 2025, 'status': 'under_construction',
     'style': 'modern', 'floors': 2, 'plot_area_m2': 600, 'built_area_m2': 540, 'bedrooms': 5, 'build_cost_sar': 2_150_000,
     'extras': ['ملحق علوي', 'مصعد', 'غرفة سائق'],
     'description': 'واجهة حديثة بنوافذ عريضة، وجناح ضيافة كامل على الشارع.'},
    {'id': 'w-hittin', 'title': 'فلة حطين', 'district': 'حطين', 'year': 2023, 'status': 'completed', 'style': 'najdi',
     'floors': 3, 'plot_area_m2': 900, 'built_area_m2': 980, 'bedrooms': 7, 'build_cost_sar': 4_100_000,
     'extras': ['قبو', 'مصعد', 'مسبح', 'ملحق خارجي'],
     'description': 'فلة كبيرة بقبو للترفيه ومسبح، وطابع نجدي معاصر.'},
    {'id': 'w-yasmin', 'title': 'فلة الياسمين', 'district': 'الياسمين', 'year': 2024, 'status': 'completed',
     'style': 'classic', 'floors': 2, 'plot_area_m2': 500, 'built_area_m2': 470, 'bedrooms': 4, 'build_cost_sar': 1_850_000,
     'extras': ['مجلس رجال ونساء', 'غرفة خادمة'],
     'description': 'واجهة كلاسيكية بكرانيش وأقواس، ومدخل عائلة مستقل.'},
    {'id': 'w-arid', 'title': 'فلة العارض', 'district': 'العارض', 'year': 2025, 'status': 'design', 'style': 'najdi',
     'floors': 2, 'plot_area_m2': 750, 'built_area_m2': 680, 'bedrooms': 6, 'build_cost_sar': 2_900_000,
     'extras': ['ملحق علوي', 'غرفة كبار السن في الأرضي'],
     'description': 'تصميم لعائلة ممتدة مع غرفة للوالدين في الدور الأرضي.'},
    {'id': 'w-qairawan', 'title': 'فلة القيروان', 'district': 'القيروان', 'year': 2023, 'status': 'completed',
     'style': 'modern', 'floors': 3, 'plot_area_m2': 450, 'built_area_m2': 520, 'bedrooms': 5, 'build_cost_sar': 2_200_000,
     'extras': ['سطح بجلسة', 'مصعد'],
     'description': 'أرض صغيرة بثلاثة أدوار وجلسة على السطح.'},
]


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description='Create or refresh the team test design office (real estate).')
    p.add_argument('--email', default=DEV_EMAIL)
    p.add_argument('--password', default=DEV_PASSWORD)
    args = p.parse_args(argv)
    engine = make_engine()
    companies, accounts = CompanyStore(engine), Accounts(engine)
    created = SLUG not in companies.ids()
    if created:
        companies.create_company(NAME, SLUG, 'real_estate', status='approved')
    companies.set_settings(SLUG, SETTINGS)
    companies.set_context(SLUG, CONTEXT)
    works = [VillaWork.model_validate({**w, 'demo_data': True}).model_dump() for w in WORKS]
    with engine.begin() as conn:
        conn.execute(update(db.companies).where(db.companies.c.id == SLUG).values(
            name=NAME, profile={**companies.get(SLUG)['profile'], 'name': NAME}))
        conn.execute(delete(db.portfolio).where(db.portfolio.c.company_id == SLUG))
        for i, w in enumerate(works):
            conn.execute(insert(db.portfolio).values(company_id=SLUG, id=w['id'], position=i, item=w))
        conn.execute(update(db.users).where(db.users.c.company_id == SLUG, db.users.c.role == 'admin',
                                            db.users.c.email == args.email.lower()).values(name=ADMIN_NAME))
    have = {u['email'] for u in accounts.list_users(company_id=SLUG)}
    if args.email.lower() not in have:
        try:
            accounts.create_user(args.email, args.password, 'admin', name=ADMIN_NAME, company_id=SLUG)
        except AccountError as exc:
            sys.exit(f'{exc} (that email belongs to another account)')
        login = f'Sign in: {args.email} / {args.password}'
    else:
        login = f'Sign in: {args.email} (existing account, password unchanged)'
    print(f"{SLUG} ({NAME}) {'created' if created else 'updated'}: design fee 3% of build cost (test value), "
          f'AI context set, {len(works)} villas in its work. {login}. Database: {engine.dialect.name}. '
          f'Restart the API to see the changes. Client link: http://localhost:3000/start/{SLUG}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
