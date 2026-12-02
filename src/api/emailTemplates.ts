import { apiClient } from './client';

export interface EmailTemplate {
  key: 'registration_otp' | 'password_reset_otp' | 'contact_reply';
  label: string;
  description: string;
  subject: string;
  body: string;
  placeholders: string[];
  updatedAt: string;
}

export function listEmailTemplates() {
  return apiClient.get<{ items: EmailTemplate[] }>('/api/admin/email-templates');
}

export function saveEmailTemplate(key: EmailTemplate['key'], input: { subject: string; body: string }) {
  return apiClient.put<EmailTemplate>(`/api/admin/email-templates/${key}`, input);
}
