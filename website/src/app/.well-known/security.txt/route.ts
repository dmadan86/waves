import { securityTxtResponse } from '@/lib/security-txt';

export const dynamic = 'force-static';

export function GET(): Response {
  return securityTxtResponse();
}
