import { registrationPasswordRules } from '@se104/library-shared/lib/registrationPassword';

export function PasswordRequirements({ password }: { password: string }) {
  return (
    <ul className="grid grid-cols-2 gap-1 text-xs" aria-label="Yêu cầu mật khẩu" aria-live="polite">
      {registrationPasswordRules.map(({ label, test }) => {
        const met = test(password);
        return (
          <li key={label} className={met ? 'text-emerald-700' : 'text-slate-600'}>
            {met ? '✓' : '○'} {label}
          </li>
        );
      })}
    </ul>
  );
}
