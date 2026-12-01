import { handleTelegramVerify } from '../../server/telegramServerlessHandlers.ts';
import type { ServerlessRequest, ServerlessResponse } from '../../server/telegramServerlessHandlers.ts';

export default function handler(req: ServerlessRequest, res: ServerlessResponse): void {
  handleTelegramVerify(req, res);
}
