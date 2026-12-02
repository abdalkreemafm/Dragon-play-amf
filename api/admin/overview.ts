import { handleAdminOverview } from '../../server/adminVercelHandlers.ts';
import type { AdminServerlessRequest, AdminServerlessResponse } from '../../server/adminVercelHandlers.ts';

export default async function handler(req: AdminServerlessRequest, res: AdminServerlessResponse): Promise<void> {
  await handleAdminOverview(req, res);
}
