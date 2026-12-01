import 'server-only';
import type { ContactRequest } from './contact';

// The server integration must validate and rate-limit submissions before queuing a message.
// Report receipt only after the configured service has accepted it.
export interface ContactService {
  submit(request: ContactRequest): Promise<{ status: 'received'; reference: string } | { status: 'unavailable' | 'rejected' }>;
}
