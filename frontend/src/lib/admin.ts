// Mudrik admin dashboard (/admin): the Mudrik team accepts or rejects companies that applied, corrects
// each company's AI context, and adds other Mudrik admins. Every call needs a mudrik_admin account.
import {call, type CatalogRow, type CompanyReview, type PastProject, type Sector, type StudioContext} from './studio';

export type CompanyStatus = 'pending' | 'approved' | 'rejected';
export interface Application {
  admin_name: string; admin_email: string; phone: string; website: string; commercial_registration: string; description: string;
}
export interface CompanyRow {
  id: string; slug: string; name: string; sector: Sector; status: CompanyStatus; created_at: string;
  review: CompanyReview | null; application: Application | null; catalog_count: number; has_context: boolean;
}
export interface PlatformUser { id: string; email: string; name: string; role: string; company_id: string | null; created_at: string }
export interface CompanyDetail extends Omit<CompanyRow, 'catalog_count' | 'has_context'> {
  context: StudioContext; context_text: string; catalog_source: string; catalog: CatalogRow[];
  past_projects: PastProject[]; users: PlatformUser[];
  rates: {role: string; hourly_rate_sar: number}[];
}
export interface Overview { companies: Record<CompanyStatus, number>; clients: number; projects: number; submissions: number }

const post = (body: unknown): RequestInit => ({method: 'POST', body: JSON.stringify(body)});

export const getOverview = () => call<Overview>('/admin/overview');
export const listCompanies = (status?: CompanyStatus) => call<CompanyRow[]>(`/admin/companies${status ? `?status=${status}` : ''}`);
export const getCompany = (id: string) => call<CompanyDetail>(`/admin/companies/${encodeURIComponent(id)}`);
export const decideCompany = (id: string, decision: 'approve' | 'reject', reason = '') =>
  call<{id: string; status: CompanyStatus; review: CompanyReview}>(`/admin/companies/${encodeURIComponent(id)}/decision`, post({decision, reason}));
export const saveCompanyContext = (id: string, body: StudioContext) =>
  call<StudioContext>(`/admin/companies/${encodeURIComponent(id)}/context`, post(body));
export const listAdmins = () => call<PlatformUser[]>('/admin/admins');
export const addAdmin = (body: {email: string; name: string; password: string}) => call<PlatformUser>('/admin/admins', post(body));
