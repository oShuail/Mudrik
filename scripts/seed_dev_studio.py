"""Create or refresh "Mudrik Dev Studio": the team's development company for testing Mudrik. It
builds complete coffee-shop and restaurant ordering apps (like Starbucks) from zero, with Apple Pay and
Saudi government integrations, and says in its AI context what it does not build. All hours and past
projects are the team's own estimates for testing (labelled), not a real company's prices.

Run from the repo root (uses DATABASE_URL from .env, like the API). Safe to run again: it updates the
catalog, context and past projects in place and keeps everything else.

    python -m scripts.seed_dev_studio

Fixed test sign-in (team use only; change it or delete the company before a public deployment):
    email dev@mudrik.studio   password MudrikDev2026
Client link: /start/mudrik-dev
"""
from __future__ import annotations

import argparse
import sys

from backend.settings import load_env_file

load_env_file()

from sqlalchemy import delete, insert, update  # noqa: E402

from backend.db import schema as db  # noqa: E402
from backend.db.schema import make_engine  # noqa: E402
from backend.schemas import CatalogRow, PastProject  # noqa: E402
from backend.services.auth import AccountError, Accounts  # noqa: E402
from backend.services.company import CompanyStore  # noqa: E402

SLUG, NAME = 'mudrik-dev', 'Mudrik Dev Studio'
DEV_EMAIL, DEV_PASSWORD = 'dev@mudrik.studio', 'MudrikDev2026'  # test account, see the docstring
NOTE = 'Team estimate for testing'
IOS_ANDROID = ['ios', 'android']
ALL = ['ios', 'android', 'web']

# Sample catalog rows this studio does differently (status, effort).
OVERRIDES = {
    'apple_pay': {'status': 'supported', 'effort_hours_min': 12, 'effort_hours_max': 24,
                  'notes': 'Done in many apps; needs the client\'s Apple merchant ID and a Saudi PSP (HyperPay, Moyasar or Tap)'},
    'nafath_verification': {'status': 'supported', 'effort_hours_min': 24, 'effort_hours_max': 40,
                            'notes': 'Integrated through an approved Nafath gateway; client provides the service agreement'},
    'mada_payment': {'status': 'supported'},
    'stc_pay': {'status': 'supported'},
}


def row(id, name, category, hmin, hmax, description, platforms=ALL, requires=(), status='supported',
        variant_group=None, notes=NOTE):
    return {'id': id, 'name': name, 'category': category, 'description': description, 'platforms': list(platforms),
            'effort_hours_min': hmin, 'effort_hours_max': hmax, 'requires': list(requires),
            'variant_group': variant_group, 'status': status, 'notes': notes}


ADDITIONS = [
    # ---- coffee shop / restaurant ordering, the Starbucks-style app ---------------------------------
    row('drink_customization', 'Drink customization', 'ordering', 20, 36,
        'Size, milk, shots, syrups, temperature and notes per drink, each with its price', requires=['product_detail']),
    row('saved_favorite_orders', 'Saved favorite drinks', 'ordering', 10, 18,
        'Save a customized drink and reorder it in one tap', requires=['drink_customization', 'favorites']),
    row('branch_locator', 'Branch finder', 'ordering', 14, 26,
        'Nearest branches on a map with hours, distance and busy level', requires=['google_maps_view', 'multi_branch']),
    row('order_ahead_time', 'Order ahead for a pickup time', 'ordering', 14, 24,
        'Choose a pickup time; the branch starts the order at the right moment', requires=['checkout_pickup']),
    row('curbside_drive_thru', 'Curbside and drive-thru pickup', 'ordering', 16, 30,
        'Customer says "I am here" with car details; staff brings the order out', requires=['checkout_pickup']),
    row('order_ready_alerts', 'Order ready notifications', 'ordering', 8, 14,
        'Push when the order is accepted, being prepared and ready', requires=['push_notifications', 'order_tracking_status']),
    row('dine_in_qr', 'Order from the table (QR)', 'ordering', 20, 36,
        'Scan a table QR code, order and pay without the counter', requires=['cart']),
    row('wallet_topup', 'App wallet and top-up', 'ordering', 30, 56,
        'Load balance with mada or Apple Pay and pay from the wallet (like a coffee card)', requires=['mada_payment']),
    row('gift_cards', 'Digital gift cards', 'ordering', 24, 44,
        'Buy and send a gift card to a friend by phone number', requires=['wallet_topup']),
    row('loyalty_tiers', 'Loyalty tiers and rewards', 'ordering', 30, 56,
        'Stars per riyal, tiers, free-drink rewards and birthday reward', requires=['loyalty_points_basic']),
    row('apple_wallet_pass', 'Apple Wallet loyalty card', 'ordering', 12, 24,
        'The loyalty card in Apple Wallet with the current balance', platforms=['ios'], requires=['loyalty_points_basic']),
    row('coffee_subscription', 'Coffee subscription', 'ordering', 30, 56,
        'Monthly plan (for example one drink a day) with auto-renewal', requires=['mada_payment']),
    row('nutrition_allergens', 'Nutrition and allergens', 'ordering', 8, 16,
        'Calories, caffeine and allergens per item, updated by size and milk', requires=['product_detail']),
    row('store_hours_closures', 'Branch hours and item availability', 'ordering', 12, 22,
        'Opening hours, temporary closures and sold-out items per branch', requires=['multi_branch']),
    row('pos_integration_foodics', 'POS integration (Foodics)', 'ordering', 40, 80,
        'Orders go straight into the branch POS; menu and prices sync from it', requires=['cart'],
        status='needs_provider_setup', notes='Needs the client\'s Foodics account and API access'),
    row('delivery_aggregators', 'Delivery apps (HungerStation, Jahez, ToYou)', 'ordering', 30, 60,
        'Receive or dispatch delivery orders through aggregator partners', requires=['checkout_delivery'],
        status='needs_provider_setup', notes='Needs partner agreements; each aggregator is integrated separately'),
    row('staff_order_dashboard', 'Branch staff dashboard', 'ordering', 30, 56,
        'Tablet screen for baristas: new orders, prepare, ready, handed over', platforms=['web'],
        requires=['kitchen_display']),
    row('menu_management', 'Menu and offers management', 'ordering', 30, 56,
        'Owner edits items, prices, photos, options and offers per branch without a developer', platforms=['web'],
        requires=['admin_dashboard_basic']),
    row('sales_reports', 'Sales reports per branch', 'ordering', 20, 40,
        'Daily sales, top items, peak hours and loyalty use per branch', platforms=['web'],
        requires=['analytics_basic']),
    row('digital_receipts', 'Digital receipts with VAT', 'ordering', 10, 20,
        'Receipt in the app and by email, showing 15% VAT', requires=['order_history']),
    row('bnpl_tabby_tamara', 'Buy now, pay later (Tabby / Tamara)', 'shared', 20, 36,
        'Instalment checkout with Tabby or Tamara for larger orders', requires=['mada_payment'],
        status='needs_provider_setup', notes='Needs the client\'s merchant account with the provider'),
    # ---- Saudi government integrations ------------------------------------------------------------
    row('national_address', 'National Address (SPL)', 'shared', 12, 24,
        'Pick and validate a Saudi National Address for delivery', requires=['location_picker'],
        status='needs_provider_setup', notes='Needs an SPL National Address API key'),
    row('wathq_cr_lookup', 'Commercial registration lookup (Wathq)', 'shared', 16, 30,
        'Fetch company details from a CR number (for business customers)', status='needs_provider_setup',
        notes='Needs a Wathq API subscription'),
    row('zatca_einvoice', 'ZATCA e-invoicing (Fatoora)', 'shared', 40, 80,
        'Phase 2 compliant invoices with QR code, reported to ZATCA', status='needs_provider_setup',
        notes='Needs the client\'s ZATCA onboarding (CSID)'),
    row('sadad_payment', 'SADAD bill payment', 'shared', 24, 44,
        'Issue SADAD bills for government-style payments', status='needs_provider_setup',
        notes='Needs a biller account through a bank'),
    row('gov_service_requests', 'Government e-services flow', 'shared', 60, 120,
        'Request, track and receive a service: forms, attachments, status steps and notifications',
        requires=['nafath_verification', 'push_notifications']),
    row('gov_e_signature', 'Electronic signature', 'shared', 24, 48,
        'Sign documents with a certified Saudi e-signature provider', requires=['nafath_verification'],
        status='needs_provider_setup', notes='Needs a licensed e-signature provider'),
    row('dga_design_standards', 'DGA digital design standards', 'shared', 16, 32,
        'Accessible Arabic-first UI following the Digital Government Authority guidelines', requires=['bilingual_ar_en']),
    row('pdpl_consent', 'PDPL privacy consent', 'shared', 10, 20,
        'Consent screens, privacy notice and data export or delete requests (Saudi PDPL)'),
]

CONTEXT = {
    'summary': ('Mudrik Dev Studio builds complete customer apps for coffee shops and restaurants from zero, like '
                'the Starbucks app: menu with drink customization, order ahead for pickup, curbside or delivery, '
                'Apple Pay, mada and STC Pay, wallet and gift cards, loyalty tiers, and the branch staff and owner '
                'dashboards behind them. iOS, Android and a web admin, Arabic first with English. We also build '
                'Saudi government-style service apps with Nafath sign-in. This is the Mudrik team\'s test company.'),
    'can_do': [
        'Coffee shop, bakery, juice bar and restaurant ordering apps, single branch or many branches',
        'Drink and meal customization with prices per option (size, milk, extra shot, syrups, notes)',
        'Order ahead with a pickup time, curbside or drive-thru pickup, dine-in table QR ordering',
        'Delivery with our own driver app, or through HungerStation, Jahez or ToYou (client\'s agreements)',
        'Apple Pay, mada, STC Pay, Tabby and Tamara through a Saudi payment gateway (HyperPay, Moyasar or Tap)',
        'App wallet top-up, digital gift cards, coffee subscriptions',
        'Loyalty points, stamps, tiers, birthday rewards and an Apple Wallet loyalty card',
        'Push notifications, branch finder with hours and busy level, nutrition and allergens',
        'Branch staff order screen, owner dashboard for menu, offers, branches and sales reports',
        'Foodics POS integration (client\'s Foodics account)',
        'Saudi government integrations: Nafath, National Address, ZATCA e-invoicing, SADAD, Wathq, e-signature',
        'Government e-service apps following DGA design standards, PDPL privacy consent',
        'Arabic and English, right-to-left first, dark mode',
    ],
    'cannot_do': [
        'Multi-seller marketplaces (many independent vendors in one app with seller payouts)',
        'Booking apps for salons, clinics or classes, and real estate listing apps',
        'Social networks, video streaming, games, AR or VR',
        'Hardware: POS terminals, receipt printers or kiosks (we integrate with the client\'s existing ones)',
        'Crypto payments or payment gateways outside Saudi Arabia',
        'Hosting the client\'s app for free: hosting is quoted separately',
    ],
    'notes': ('Payment features need the client\'s merchant account with a Saudi payment gateway; Apple Pay also '
              'needs their Apple merchant ID. Government integrations need the client\'s own subscriptions. '
              'Typical project: 6 to 14 weeks.'),
}

PAST = [
    ('cof-multi-branch', 'Specialty coffee chain app (12 branches)', 'ordering',
     ['phone_otp_login', 'menu_catalog', 'drink_customization', 'cart', 'checkout_pickup', 'order_ahead_time',
      'apple_pay', 'mada_payment', 'wallet_topup', 'loyalty_tiers', 'branch_locator', 'staff_order_dashboard',
      'menu_management', 'sales_reports'], 1450, 16),
    ('cof-single', 'Neighborhood coffee shop app', 'ordering',
     ['phone_otp_login', 'menu_catalog', 'drink_customization', 'cart', 'checkout_pickup', 'apple_pay',
      'loyalty_stamps', 'order_ready_alerts'], 420, 8),
    ('cof-drive-thru', 'Drive-thru coffee with curbside pickup', 'ordering',
     ['menu_catalog', 'cart', 'checkout_pickup', 'curbside_drive_thru', 'apple_pay', 'mada_payment',
      'gift_cards', 'pos_integration_foodics'], 780, 11),
    ('rest-delivery', 'Burger restaurant with delivery', 'ordering',
     ['menu_catalog', 'product_options', 'cart', 'checkout_delivery', 'national_address', 'driver_app',
      'order_tracking_live_map', 'apple_pay', 'zatca_einvoice'], 1180, 14),
    ('gov-permits', 'Municipal permits app', 'booking',
     ['nafath_verification', 'gov_service_requests', 'national_address', 'sadad_payment', 'dga_design_standards',
      'push_notifications'], 1100, 18),
]


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description='Create or refresh Mudrik Dev Studio.')
    p.add_argument('--email', default=DEV_EMAIL, help=f'Admin account (default {DEV_EMAIL})')
    p.add_argument('--password', default=DEV_PASSWORD, help='Admin password (default: the fixed test password)')
    args = p.parse_args(argv)

    engine = make_engine()
    companies, accounts = CompanyStore(engine), Accounts(engine)
    created = SLUG not in companies.ids()
    if created:
        companies.create_company(NAME, SLUG, 'app_maker', status='approved')
    sample = {r['id']: r for r in CompanyStore._sample_catalog()}
    catalog = [CatalogRow.model_validate({**r, **OVERRIDES.get(r['id'], {})}).model_dump() for r in sample.values()]
    catalog += [CatalogRow.model_validate(r).model_dump() for r in ADDITIONS]
    known = {r['id'] for r in catalog}
    missing = {d for r in catalog for d in r['requires'] if d not in known}
    assert not missing, missing
    projects = [PastProject.model_validate({'id': i, 'title': t, 'category': c, 'description': t, 'features': f,
                                            'platforms': ['ios', 'android'], 'actual_hours': h, 'duration_weeks': w,
                                            'demo_data': True}).model_dump() for i, t, c, f, h, w in PAST]
    assert all(x in known for pr in projects for x in pr['features'])
    with engine.begin() as conn:
        CompanyStore._write_catalog(conn, SLUG, catalog)
        conn.execute(delete(db.past_projects).where(db.past_projects.c.company_id == SLUG))
        for i, pr in enumerate(projects):
            conn.execute(insert(db.past_projects).values(company_id=SLUG, id=pr['id'], position=i, project=pr))
        conn.execute(update(db.companies).where(db.companies.c.id == SLUG).values(
            name=NAME, sector='app_maker', sectors=['app_maker'], status='approved',
            catalog_source='Mudrik Dev Studio catalog: team test data (coffee shop ordering apps, Apple Pay, government integrations)'))
    companies.set_context(SLUG, CONTEXT)
    have = {u['email'] for u in accounts.list_users(company_id=SLUG)}
    if args.email.lower() not in have:
        try:
            accounts.create_user(args.email, args.password, 'admin', name='Dev studio admin', company_id=SLUG)
        except AccountError as exc:
            sys.exit(f'{exc} (that email belongs to another account)')
        login = f'Sign in: {args.email} / {args.password}'
    else:
        login = f'Sign in: {args.email} (existing account, password unchanged)'
    print(f"{NAME} {'created' if created else 'updated'}: {len(catalog)} catalog features "
          f"({len(ADDITIONS)} coffee-shop and government additions), {len(projects)} past projects, AI context set. "
          f'{login}. Database: {engine.dialect.name}. Client link: http://localhost:3000/start/{SLUG}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
