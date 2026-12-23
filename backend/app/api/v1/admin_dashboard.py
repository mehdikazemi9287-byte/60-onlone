"""Read-only business dashboard. Counts use canonical records, never browser page lengths."""
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from flask import Blueprint, g, jsonify, request
from app.core.deps import current_user, get_db, get_settings, require_auth
from app.core.staff_access import active_staff_roles
from app.core.errors import ValidationError
from app.services import organization_operations_service as ops

bp = Blueprint('admin_dashboard', __name__, url_prefix='/api/v1/admin')

def day_bounds(zone, now=None):
    try:
        tz = ZoneInfo(zone)
    except (ZoneInfoNotFoundError, ValueError, TypeError):
        raise ValidationError('منطقه زمانی نامعتبر است')
    now = now or datetime.now(timezone.utc)
    local = now.astimezone(tz)
    start = datetime.combine(local.date(), time.min, tzinfo=tz)
    return start.astimezone(timezone.utc), (start + timedelta(days=1)).astimezone(timezone.utc)

NO_IMAGE = "NOT EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(image_urls_json) THEN CASE WHEN json_type(image_urls_json)='array' THEN image_urls_json ELSE '[]' END ELSE '[]' END) j WHERE j.type='text' AND (j.value LIKE 'https://%' OR (j.value LIKE '/%' AND j.value NOT LIKE '//%')))"
LIVE = '(EXISTS (SELECT 1 FROM products p WHERE p.master_product_id=m.id AND p.is_active=1) OR EXISTS (SELECT 1 FROM catalog_publications cp WHERE cp.master_product_id=m.id AND cp.is_visible=1))'
MINE = "FROM master_products m WHERE m.provenance='real' AND m.status IN ('draft','active') AND m.created_by_user_id=?"

# Which staff roles receive each figure. A super-admin receives all of them; a figure that is not the
# caller's is left out of the answer, so one team never reads another team's numbers.
METRIC_ROLES = {
    'personal_today': {'support', 'sales'}, 'org_waiting': {'support', 'sales'}, 'quotes_submitted': {'support'},
    'tickets_waiting': {'support'}, 'returns_open': {'support'}, 'careers_new': {'support'},
    'missing_images': {'catalog', 'uploader', 'approver', 'content', 'designer'}, 'suppliers_inactive': {'catalog'},
    'my_products_returned': {'uploader'}, 'seller_products_new': {'catalog', 'approver'}, 'shops_new': {'catalog'},
    'my_products_waiting': {'uploader'}, 'my_products_live': {'uploader'}, 'my_media_waiting': {'uploader', 'designer'},
    'publish_ready': {'catalog', 'approver', 'uploader'}, 'publish_blocked': {'catalog', 'approver', 'uploader'},
    'products_live': {'catalog', 'approver'}, 'proposals_pending': {'catalog', 'approver'},
    'media_waiting': {'catalog', 'approver', 'content', 'designer'},
    'settlements_pending': {'finance', 'accountant'}, 'refunds_pending': {'finance', 'accountant'}, 'payouts_pending': {'finance', 'accountant'}, 'withdrawals_pending': {'finance', 'accountant'},
    'orders_today': {'finance', 'accountant', 'tax', 'support', 'logistics'}, 'moadian_open': {'finance', 'tax'}, 'moadian_rejected': {'finance', 'tax'},
    'bulk_new': {'sales'}, 'leads_new': {'sales'}, 'b2b_new': {'sales'}, 'reviews_pending': {'support', 'content'},
    'sync_failed': {'technical'}, 'exceptions_open': {'technical'}, 'connectors_error': {'technical'}, 'imports_failed': {'technical'},
    'ship_unassigned': {'logistics'}, 'ship_preparing': {'logistics'}, 'ship_moving': {'logistics'}, 'ship_failed': {'logistics'},
    'pages_draft': {'content', 'designer'}, 'pages_live': {'content', 'designer'}, 'packs_draft': {'marketing', 'catalog'}, 'packs_live': {'marketing', 'catalog'},
    'org_orders_new': {'sales'},
}
AMOUNT_ROLES = {k: {'finance', 'accountant'} for k in ('settlements_pending', 'refunds_pending', 'payouts_pending', 'withdrawals_pending')}
ATTENTION_ROLES = {'customer_request': {'support', 'sales'}, 'ticket': {'support'}, 'catalog_image': {'catalog', 'uploader', 'approver', 'content'},
                   'publish': {'catalog', 'approver'}, 'supplier': {'catalog'}, 'refund': {'finance', 'accountant'}, 'settlement': {'finance', 'accountant'}, 'withdrawal': {'finance', 'accountant'},
                   'shipment': {'logistics'}, 'seller_product': {'catalog', 'approver'}, 'shop': {'catalog'}, 'org_order': {'sales'}, 'bulk_order': {'sales'}, 'exception': {'technical'}}
MINE_ONLY = {k for k in METRIC_ROLES if k.startswith('my_')}


def snapshot(conn, actor_id, zone='UTC', now=None, roles=None):
    # roles=None: super-admin. The observer reads every team's figures, but owns no products.
    allowed = lambda who: roles is None or bool(who & set(roles)) or 'observer' in roles
    now = now or datetime.now(timezone.utc)
    start, end = day_bounds(zone, now)
    count = lambda sql, args=(): int(conn.execute(sql, args).fetchone()[0])
    real_pr = 'FROM purchase_requests p JOIN organizations o ON o.id=p.organization_id WHERE o.provenance=\'real\''
    day = (start.isoformat(), end.isoformat())
    n = lambda sql, args=(): (lambda: count(sql, args))
    review = {}
    def shelf(key):
        if not review:
            from app.services.catalog_structure_service import review_queue
            rows = review_queue(conn)
            hidden = [r for r in rows if not r['visible']]
            review.update(live=len(rows)-len(hidden), ready=[r for r in hidden if r['publishable']],
                          blocked=sum(1 for r in hidden if not r['publishable']))
        return review[key]
    figures = {
        'personal_today': n('SELECT COUNT(*) FROM customer_requests WHERE organization_id IS NULL AND datetime(created_at)>=datetime(?) AND datetime(created_at)<datetime(?)', day),
        'org_waiting': n('SELECT COUNT(*) '+real_pr+" AND p.status IN ('submitted','under_review')"),
        'quotes_submitted': n("SELECT COUNT(*) FROM supplier_quotes q JOIN rfqs r ON r.id=q.rfq_id JOIN organizations o ON o.id=r.organization_id JOIN suppliers s ON s.id=q.supplier_id WHERE o.provenance='real' AND s.provenance='real' AND q.status='submitted'"),
        'tickets_waiting': n("SELECT COUNT(*) FROM support_tickets WHERE status IN ('open','waiting_support')"),
        'returns_open': n("SELECT COUNT(*) FROM order_return_requests WHERE status IN ('requested','approved','received')"),
        'careers_new': n("SELECT COUNT(*) FROM careers_applications WHERE status='new'"),
        'missing_images': n("SELECT COUNT(*) FROM master_products WHERE provenance='real' AND status='active' AND "+NO_IMAGE),
        'suppliers_inactive': n("SELECT COUNT(*) FROM suppliers WHERE provenance='real' AND status!='active'"),
        'my_products_waiting': n('SELECT COUNT(*) '+MINE+' AND NOT '+LIVE, (actor_id,)),
        'my_products_returned': n('SELECT COUNT(*) '+MINE+' AND EXISTS (SELECT 1 FROM catalog_work_returns w WHERE w.master_product_id=m.id AND w.fixed_at IS NULL)', (actor_id,)),
        'seller_products_new': n("SELECT COUNT(*) FROM seller_product_submissions WHERE status='submitted'"),
        'shops_new': n("SELECT COUNT(*) FROM suppliers WHERE seller_kind<>'supplier' AND onboarding_stage='submitted'"),
        'my_products_live': n('SELECT COUNT(*) '+MINE+' AND '+LIVE, (actor_id,)),
        'my_media_waiting': n("SELECT COUNT(*) FROM media_assets WHERE status='private' AND created_by=?", (actor_id,)),
        'publish_ready': lambda: len(shelf('ready')),
        'publish_blocked': lambda: shelf('blocked'),
        'products_live': lambda: shelf('live'),
        'proposals_pending': n("SELECT COUNT(*) FROM product_attribute_proposals WHERE status='pending'"),
        'media_waiting': n("SELECT COUNT(*) FROM media_assets WHERE status='private'"),
        'settlements_pending': n("SELECT COUNT(*) FROM settlement_batches b JOIN suppliers s ON s.id=b.supplier_id WHERE s.provenance='real' AND b.status='pending'"),
        'refunds_pending': n("SELECT COUNT(*) FROM order_refunds WHERE status='pending_finance'"),
        'payouts_pending': n("SELECT COUNT(*) FROM affiliate_payouts WHERE status='pending'"),
        'orders_today': n("SELECT COUNT(*) FROM orders WHERE organization_id IS NULL AND status!='cancelled' AND datetime(placed_at)>=datetime(?) AND datetime(placed_at)<datetime(?)", day),
        'moadian_open': n("SELECT COUNT(*) FROM moadian_documents WHERE status IN ('built','rejected')"),
        'ship_unassigned': n("SELECT COUNT(*) FROM fulfillment_orders WHERE status='pending_assignment'"),
        'ship_preparing': n("SELECT COUNT(*) FROM fulfillment_orders WHERE status IN ('assigned','accepted','preparing','ready')"),
        'ship_moving': n("SELECT COUNT(*) FROM fulfillment_orders WHERE status='dispatched'"),
        'ship_failed': n("SELECT COUNT(*) FROM fulfillment_orders WHERE status IN ('rejected','failed')"),
        'pages_draft': n('SELECT COUNT(*) FROM cms_pages WHERE published_revision_id IS NULL OR draft_revision_id!=published_revision_id'),
        'pages_live': n('SELECT COUNT(*) FROM cms_pages WHERE published_revision_id IS NOT NULL'),
        'packs_draft': n("SELECT COUNT(*) FROM packs WHERE provenance='real' AND status='draft'"),
        'packs_live': n("SELECT COUNT(*) FROM packs WHERE provenance='real' AND status='published'"),
        'withdrawals_pending': n("SELECT COUNT(*) FROM wallet_withdrawal_requests WHERE status='pending_finance'"),
        'moadian_rejected': n("SELECT COUNT(*) FROM moadian_documents WHERE status='rejected'"),
        'bulk_new': n("SELECT COUNT(*) FROM bulk_orders WHERE status IN ('submitted','reviewing')"),
        'leads_new': n("SELECT COUNT(*) FROM event_leads WHERE status='new'"),
        'b2b_new': n("SELECT COUNT(*) FROM b2b_applications WHERE status='new'"),
        'reviews_pending': n("SELECT COUNT(*) FROM product_reviews WHERE status='pending'"),
        'sync_failed': n("SELECT COUNT(*) FROM sync_runs WHERE status='failed' AND datetime(started_at)>=datetime(?)", ((now-timedelta(days=7)).isoformat(),)),
        'exceptions_open': n("SELECT COUNT(*) FROM exceptions WHERE status IN ('open','assigned','retrying')"),
        'connectors_error': n("SELECT COUNT(*) FROM connector_accounts WHERE status='error'"),
        'imports_failed': n("SELECT COUNT(*) FROM import_jobs WHERE status='failed'"),
        'org_orders_new': n("SELECT COUNT(*) FROM buying_orders WHERE status='new'"),
    }
    stats = {k: figures[k]() for k, who in METRIC_ROLES.items()
             if (allowed(who) if k not in MINE_ONLY else roles is None or who & set(roles))}
    sums = {
        'settlements_pending': "SELECT COALESCE(SUM(b.net_minor),0) FROM settlement_batches b JOIN suppliers s ON s.id=b.supplier_id WHERE s.provenance='real' AND b.status='pending'",
        'refunds_pending': "SELECT COALESCE(SUM(amount_minor),0) FROM order_refunds WHERE status='pending_finance'",
        'withdrawals_pending': "SELECT COALESCE(SUM(amount_minor),0) FROM wallet_withdrawal_requests WHERE status='pending_finance'",
        'payouts_pending': "SELECT COALESCE(SUM(amount_minor),0) FROM affiliate_payouts WHERE status='pending'",
    }
    amounts = {k: str(count(sums[k])) for k, who in AMOUNT_ROLES.items() if allowed(who)}
    queries = [
        ('org_order', '/admin/org-orders', "SELECT id,organization_name AS title,status,created_at FROM buying_orders WHERE status='new' ORDER BY id LIMIT 8"),
        ('shop', '/admin/shops', "SELECT id,shop_title AS title,onboarding_stage AS status,created_at FROM suppliers WHERE seller_kind<>'supplier' AND onboarding_stage='submitted' ORDER BY id LIMIT 8"),
        ('seller_product', '/admin/seller-products', "SELECT id,title_fa AS title,status,created_at FROM seller_product_submissions WHERE status='submitted' ORDER BY id LIMIT 8"),
        ('customer_request', '/admin/inquiries', "SELECT id,subject AS title,status,created_at FROM customer_requests WHERE organization_id IS NULL AND status IN ('open','reviewing') ORDER BY created_at,id LIMIT 8"),
        ('ticket', '/admin/support', "SELECT id,subject AS title,status,created_at FROM support_tickets WHERE status IN ('open','waiting_support') ORDER BY last_message_at,id LIMIT 8"),
        ('refund', '/admin/refunds', "SELECT f.id,o.order_number AS title,f.status,f.created_at FROM order_refunds f JOIN orders o ON o.id=f.order_id WHERE f.status='pending_finance' ORDER BY f.id LIMIT 8"),
        ('withdrawal', '/admin/refunds', "SELECT id,reference AS title,status,created_at FROM wallet_withdrawal_requests WHERE status='pending_finance' ORDER BY id LIMIT 8"),
        ('bulk_order', '/admin/bulk', "SELECT id,tracking_code AS title,status,created_at FROM bulk_orders WHERE status IN ('submitted','reviewing') ORDER BY id LIMIT 8"),
        ('exception', '/admin/technical', "SELECT id,title,status,created_at FROM exceptions WHERE status IN ('open','assigned','retrying') ORDER BY id LIMIT 8"),
        ('settlement', '/admin/settlements', "SELECT b.id,s.display_name AS title,b.status,b.created_at FROM settlement_batches b JOIN suppliers s ON s.id=b.supplier_id WHERE s.provenance='real' AND b.status='pending' ORDER BY b.id LIMIT 8"),
        ('shipment', '/admin/logistics', "SELECT f.id,o.order_number AS title,f.status,f.created_at FROM fulfillment_orders f JOIN orders o ON o.id=f.order_id WHERE f.status IN ('pending_assignment','rejected','failed') ORDER BY f.id LIMIT 8"),
        ('catalog_image', '/admin/catalog-review', "SELECT id,canonical_name_fa AS title,status,updated_at AS created_at FROM master_products WHERE provenance='real' AND status='active' AND "+NO_IMAGE+" ORDER BY id LIMIT 8"),
        ('supplier', '/admin/suppliers', "SELECT id,display_name AS title,status,updated_at AS created_at FROM suppliers WHERE provenance='real' AND status!='active' ORDER BY id LIMIT 8"),
    ]
    queue=[]
    if allowed(ATTENTION_ROLES['publish']):
        queue += [{'id':x['master_product_id'],'title':x['title_fa'],'status':'ready','kind':'publish','href':'/admin/catalog-review'} for x in shelf('ready')[:8]]
    for kind, href, sql in queries:
        if not allowed(ATTENTION_ROLES[kind]): continue
        queue.extend({**dict(r), 'kind':kind, 'href':href} for r in conn.execute(sql))
    scoped = ops.queue(conn, actor_id)
    return {'as_of':now.isoformat(), 'timezone':zone, 'range_start':start.isoformat(), 'range_end':end.isoformat(),
            'metrics':stats, 'amounts':amounts, 'roles':None if roles is None else sorted(roles), 'attention':queue, 'attention_is_sample':True,
            'operations':{'scope_count':len(scoped['scopes']), 'items':scoped['items'][:8], 'has_more':len(scoped['items'])>8},
            'integrations':{'sepidar':'not_connected'}}

@bp.get('/dashboard')
@require_auth('admin')
def dashboard():
    with get_db().read_transaction() as conn:
        uid=current_user()['id']
        super_admin=(getattr(g,'admin_access',None) or {}).get('via')!='staff'
        data=snapshot(conn,uid,request.args.get('timezone','UTC'),roles=None if super_admin else active_staff_roles(conn,uid))
    data['environment']=get_settings().app_env
    return jsonify(data)


# One search box for the whole panel: (group, label, roles, SQL). Every SQL takes the LIKE pattern twice.
SEARCH = (
    ('products', 'کالاها', {'catalog', 'uploader', 'approver'}, '/admin/catalog/{id}/edit',
     "SELECT id,canonical_name_fa AS title,brand AS note FROM master_products WHERE provenance='real' AND status!='merged' AND (canonical_name_fa LIKE ? OR COALESCE(brand,'') LIKE ?) ORDER BY id DESC LIMIT 6"),
    ('orders', 'سفارش‌ها', {'support', 'logistics', 'finance', 'accountant', 'tax'}, '/admin/orders/{id}',
     "SELECT o.id,o.order_number AS title,u.full_name AS note FROM orders o JOIN users u ON u.id=o.user_id WHERE o.organization_id IS NULL AND (o.order_number LIKE ? OR u.full_name LIKE ?) ORDER BY o.id DESC LIMIT 6"),
    ('customers', 'مشتریان', {'support'}, '/admin/customers',
     "SELECT id,full_name AS title,email AS note FROM users WHERE role='customer' AND (full_name LIKE ? OR email LIKE ?) ORDER BY id DESC LIMIT 6"),
    ('suppliers', 'تأمین‌کنندگان', {'catalog'}, '/admin/suppliers/{id}',
     "SELECT id,display_name AS title,legal_name AS note FROM suppliers WHERE provenance='real' AND (display_name LIKE ? OR legal_name LIKE ?) ORDER BY id DESC LIMIT 6"),
    ('organizations', 'سازمان‌ها', set(), '/admin/organizations/{id}',
     "SELECT id,display_name AS title,legal_name AS note FROM organizations WHERE provenance='real' AND (display_name LIKE ? OR legal_name LIKE ?) ORDER BY id DESC LIMIT 6"),
    ('tickets', 'تیکت‌ها', {'support'}, '/admin/support',
     "SELECT id,subject AS title,status AS note FROM support_tickets WHERE subject LIKE ? OR CAST(id AS TEXT) LIKE ? ORDER BY id DESC LIMIT 6"),
)


@bp.get('/search')
@require_auth('admin')
def search():
    q = ' '.join(request.args.get('q', '').split())[:100]
    if len(q) < 2:
        raise ValidationError('دست‌کم دو حرف بنویسید')
    like = '%' + q.replace(' ', '%') + '%'
    with get_db().read_transaction() as conn:
        staff = (getattr(g, 'admin_access', None) or {}).get('via') == 'staff'
        roles = set(active_staff_roles(conn, current_user()['id'])) if staff else None
        groups = []
        for key, label, who, href, sql in SEARCH:
            if roles is not None and 'observer' not in roles and not who & roles:
                continue
            rows = conn.execute(sql, (like, like)).fetchall()
            if rows:
                groups.append({'key': key, 'label': label, 'items': [
                    {'id': r['id'], 'title': r['title'], 'note': None if key == 'tickets' else r['note'], 'href': href.format(id=r['id'])} for r in rows]})
    return jsonify({'q': q, 'groups': groups})
