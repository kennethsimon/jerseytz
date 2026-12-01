import { redirect } from 'next/navigation';
import { requireAdminPreview } from '../lib/access';

export default function AdminRoot() {
  requireAdminPreview('dashboard:read');
  redirect('/admin');
}
