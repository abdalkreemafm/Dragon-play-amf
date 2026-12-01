export type TelegramProfileBindingDecision = 'create' | 'update' | 'conflict';

export function decideTelegramProfileBinding(
  existingAuthUserId: string | null,
  authenticatedUserId: string
): TelegramProfileBindingDecision {
  if (!existingAuthUserId) return 'create';
  return existingAuthUserId === authenticatedUserId ? 'update' : 'conflict';
}
