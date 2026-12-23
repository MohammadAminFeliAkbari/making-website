export type UserRole = 'ADMIN' | 'USER';
export type User = { id: string; email: string; role: UserRole; createdAt: string; updatedAt?: string };
export type Project = { id: string; name: string; folderName: string; status: 'CREATING'|'READY'|'FAILED'|'GENERATING'; buildStatus: 'PENDING'|'INSTALLING'|'BUILDING'|'SUCCESS'|'FAILED'; runtimeStatus: 'STOPPED'|'STARTING'|'RUNNING'|'CRASHED'|'FAILED'; previewPort: number|null; previewUrl: string|null; buildStartedAt: string|null; buildCompletedAt: string|null; runtimeStartedAt: string|null; lastBuildError: string|null; createdAt: string; updatedAt: string; balance?: number };
export type ProjectTemplate = { id: string; name: string };
export type Generation = { id: string; projectId: string; prompt: string; status: 'QUEUED'|'RUNNING'|'COMPLETED'|'FAILED'; stdout: string|null; stderr: string|null; exitCode: number|null; createdAt: string; completedAt: string|null };
export type Wallet = { balance: number; purchasedCredits?: number; consumedCredits?: number; freeCredits?: number };
export type CreditTransaction = { id: string; generationId: string|null; amount: number; type: 'SIGNUP_BONUS'|'GENERATION_USAGE'|'ADMIN_ADJUSTMENT'|'PACKAGE_PURCHASE'; description: string; createdAt: string };
export type CreditTransactionPage = { transactions: CreditTransaction[]; page: number; pageSize: number; total: number; totalPages: number };
export type CreditPackage = { id: string; name: string; description: string; creditAmount: number; price: string | number; currency: string; isActive: boolean; createdAt: string; updatedAt: string };
export type PaymentStatus = 'PENDING'|'PROCESSING'|'PAID'|'FAILED'|'CANCELLED'|'REFUNDED'|'EXPIRED';
export type Payment = { id: string; userId: string; packageId: string|null; packageName: string; amount: string|number; currency: string; creditAmount: number; status: PaymentStatus; provider: string; providerReference: string|null; trackingCode: string|null; paidAt: string|null; createdAt: string };

const tokenKey = 'forma.accessToken';
export const tokenStore = {
  get: () => typeof window === 'undefined' ? null : sessionStorage.getItem(tokenKey),
  set: (token: string) => sessionStorage.setItem(tokenKey, token),
  clear: () => sessionStorage.removeItem(tokenKey),
};

export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  const token = tokenStore.get();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(path, { ...init, headers, cache: 'no-store' });
  if (response.status === 401) { tokenStore.clear(); if (typeof window !== 'undefined' && !location.pathname.startsWith('/auth')) location.assign('/auth/login'); }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(Array.isArray(body?.message) ? body.message.join('، ') : body?.message || 'مشکلی پیش آمد. لطفاً دوباره تلاش کنید.', response.status);
  }
  return response.status === 204 ? undefined as T : response.json();
}

async function downloadBlob(path: string): Promise<Blob> {
  const headers = new Headers({ Accept: 'application/zip' });
  const token = tokenStore.get();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(path, { headers, cache: 'no-store' });
  if (response.status === 401) {
    tokenStore.clear();
    if (typeof window !== 'undefined' && !location.pathname.startsWith('/auth')) location.assign('/auth/login');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(Array.isArray(body?.message) ? body.message.join('، ') : body?.message || 'دانلود این پروژه ممکن نیست. لطفاً دوباره تلاش کنید.', response.status);
  }
  const blob = await response.blob();
  if (blob.size === 0) throw new ApiError('فایل فشرده پروژه خالی است.', response.status);
  return blob;
}

export const authApi = {
  login: (email: string, password: string) => api<{ accessToken: string; user: User }>('/backend/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  register: (email: string, password: string) => api<{ accessToken: string; user: User }>('/backend/auth/register', { method: 'POST', body: JSON.stringify({ email, password }) }),
  me: () => api<User>('/backend/auth/me'),
};
export const usersApi = {
  list: () => api<User[]>('/backend/users/admin'),
  changeRole: (userId: string, role: UserRole) => api<User>(`/backend/users/${encodeURIComponent(userId)}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }),
  lookupByEmail: (email: string) => api<Pick<User, 'id'|'email'>>(`/backend/users/admin/lookup?email=${encodeURIComponent(email)}`),
};
export const projectsApi = {
  list: () => api<Project[]>('/backend/projects'),
  templates: () => api<ProjectTemplate[]>('/backend/projects/templates'),
  create: (name: string, templateId?: string) => api<Project>('/backend/projects', { method: 'POST', body: JSON.stringify({ name, ...(templateId ? { templateId } : {}) }) }),
  get: (id: string) => api<Project>(`/backend/projects/${id}`),
  generate: (id: string, prompt: string) => api<{ generationId: string; status: string }>(`/backend/projects/${id}/generations`, { method: 'POST', body: JSON.stringify({ prompt }) }),
  build: (id: string) => api(`/backend/projects/${id}/build`, { method: 'POST' }),
  start: (id: string) => api(`/backend/projects/${id}/start`, { method: 'POST' }),
  stop: (id: string) => api(`/backend/projects/${id}/stop`, { method: 'POST' }),
  restart: (id: string) => api(`/backend/projects/${id}/restart`, { method: 'POST' }),
  download: (id: string) => downloadBlob(`/backend/projects/${id}/download`),
  preview: (id: string) => api<Project>(`/backend/projects/${id}/preview`),
  logs: (id: string) => api<{ buildStdout:string|null; buildStderr:string|null; installStdout:string|null; installStderr:string|null; runtimeStdout:string; runtimeStderr:string; lastBuildError:string|null }>(`/backend/projects/${id}/logs`),
};
export const generationsApi = {
  get: (id: string) => api<Generation>(`/backend/generations/${id}`),
  list: (projectId?: string) => api<Generation[]>(`/backend/generations${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ''}`),
};
export const walletApi = {
  me: () => api<Wallet>('/backend/billing/wallet/me'),
  summary: () => api<Wallet>('/backend/billing/wallet/me/summary'),
  transactions: (page = 1, pageSize = 20) => api<CreditTransactionPage>(`/backend/billing/wallet/me/transactions?page=${page}&pageSize=${pageSize}`),
  adjust: (userId: string, amount: number, reason: string) => api<{ wallet: { id: string; userId: string; balance: number }; transaction: CreditTransaction }>('/backend/billing/wallet/admin/adjust', { method: 'POST', body: JSON.stringify({ userId, amount, reason }) }),
};
export const packagesApi = {
  active: () => api<CreditPackage[]>('/backend/billing/packages'),
  purchase: (packageId: string, idempotencyKey: string) => api<PackagePurchaseResult>(`/backend/billing/packages/${encodeURIComponent(packageId)}/purchase`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey } }),
  list: () => api<CreditPackage[]>('/backend/billing/packages/admin'),
  get: (id: string) => api<CreditPackage>(`/backend/billing/packages/${encodeURIComponent(id)}`),
  create: (input: Omit<CreditPackage, 'id'|'createdAt'|'updatedAt'>) => api<CreditPackage>('/backend/billing/packages', { method: 'POST', body: JSON.stringify(input) }),
  update: (id: string, input: Partial<Omit<CreditPackage, 'id'|'createdAt'|'updatedAt'>>) => api<CreditPackage>(`/backend/billing/packages/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) }),
  status: (id: string, isActive: boolean) => api<CreditPackage>(`/backend/billing/packages/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
  deactivate: (id: string) => api<CreditPackage>(`/backend/billing/packages/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
export type PackagePurchaseResult = { success: boolean; type: 'FREE'|'PAID'; status: string; creditedAmount?: number; newWalletBalance?: number; paymentId?: string; redirectUrl?: string; purchase?: { paymentId: string; packageId: string|null; packageName: string; price: string|number; currency: string; purchasedAt: string|null } };
export type PaymentRecord = Payment & { authority?: string|null; idempotencyKey?: string };
export const paymentsApi = {
  mine: (paymentId: string) => api<PaymentRecord>(`/backend/billing/payments/me/${encodeURIComponent(paymentId)}`),
  adminList: (filters: { search?: string; status?: PaymentStatus; provider?: string; from?: string; to?: string } = {}) => {
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => Boolean(value)) as [string, string][]);
    return api<Payment[]>(`/backend/billing/payments/admin${query.size ? `?${query}` : ''}`);
  },
};
