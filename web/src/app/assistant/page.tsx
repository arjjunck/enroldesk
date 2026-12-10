import { AssistantChat } from '@/components/assistant-chat';

export const metadata = {
  title: 'Assistant · EnrolDesk',
};

export default function AssistantPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Staff assistant</h1>
        <p className="text-sm text-slate-500">
          Ask about applications and compliance findings. Read-only — it never
          changes an application.
        </p>
      </div>
      <AssistantChat />
    </div>
  );
}
