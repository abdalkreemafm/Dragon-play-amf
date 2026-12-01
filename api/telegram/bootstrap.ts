import { handleTelegramBootstrap } from '../../server/telegramServerlessHandlers.ts';
import type { ServerlessRequest, ServerlessResponse } from '../../server/telegramServerlessHandlers.ts';

export default async function handler(req: ServerlessRequest, res: ServerlessResponse): Promise<void> {
  await handleTelegramBootstrap(req, res);
}
